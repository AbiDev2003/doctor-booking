// Step 4 workload script for load-stress-testing.md.
//
// Rules encoded here:
//   - K6_BASE_URL is env-driven and already includes /api/v1; no production host is hardcoded.
//   - No POST /auth/login or /auth/refresh in the measured loop. Auth routes have
//     lockout/IP limits that would distort a capacity number.
//   - Authenticated reads use a pre-issued token pool supplied only via K6_TOKENS.
//   - One journey per iteration, then 1–3 s think time per simulated user.
//   - Tokens are never logged or written to disk by this script.
//
// Example token pool (set as a shell env var; do not commit it):
//   K6_TOKENS='{"patient":["<access-token>"],"staff":["<access-token>"],"admin":["<access-token>"]}'
//   K6_REQUIRE_AUTH=1 for measured runs so a missing role fails before load starts.

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.K6_BASE_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
const TARGET = Number(__ENV.K6_TARGET || 50);
const RAMP = __ENV.K6_RAMP || '2m';
const HOLD = __ENV.K6_HOLD || '5m';
const RAMP_DOWN = __ENV.K6_RAMP_DOWN || '1m';
const ERROR_RATE = __ENV.K6_ERROR_RATE || '0.01';
const READ_P95_MS = __ENV.K6_READ_P95_MS || '500';
const CHECK_RATE = __ENV.K6_CHECK_RATE || '0.99';
// The visit-history route normalises to E.164 and rejects non-digit input, so
// the seeded phone must be numeric. K6_VISIT_PHONE maps to the staging patient
// whose phone was set to +919000000001 for this journey.
const VISIT_PHONE = __ENV.K6_VISIT_PHONE || '9000000001';
const REQUIRE_AUTH = __ENV.K6_REQUIRE_AUTH === '1';

export const options = {
  stages: [
    { duration: RAMP, target: TARGET },
    { duration: HOLD, target: TARGET },
    { duration: RAMP_DOWN, target: 0 },
  ],
  // Include p(99) so the Step 6/7 result tables can record it directly.
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  thresholds: {
    'http_req_failed{kind:read}': [`rate<${ERROR_RATE}`],
    'http_req_duration{kind:read}': [`p(95)<${READ_P95_MS}`],
    checks: [`rate>${CHECK_RATE}`],
  },
};

// Shares sum to 100. Authenticated entries are skipped only when no token for
// that role was supplied; measured runs set K6_REQUIRE_AUTH=1 so this cannot
// silently turn the capacity mix into public-only traffic.
const JOURNEYS = [
  { name: 'doctor_list', weight: 20, role: 'public', kind: 'read' },
  { name: 'clinic_info', weight: 10, role: 'public', kind: 'read' },
  { name: 'doctor_detail', weight: 10, role: 'public', kind: 'read' },
  { name: 'doctor_availability', weight: 30, role: 'public', kind: 'read' },
  { name: 'auth_me', weight: 5, role: 'patient', kind: 'read' },
  { name: 'patient_appointments', weight: 5, role: 'patient', kind: 'read' },
  { name: 'patient_payments', weight: 5, role: 'patient', kind: 'read' },
  { name: 'staff_desk', weight: 3, role: 'staff', kind: 'read' },
  { name: 'staff_history', weight: 3, role: 'staff', kind: 'read' },
  { name: 'staff_outstanding', weight: 2, role: 'staff', kind: 'read' },
  { name: 'staff_visit_history', weight: 2, role: 'staff', kind: 'read' },
  { name: 'admin_overview', weight: 2, role: 'admin', kind: 'read' },
  { name: 'admin_appointments', weight: 2, role: 'admin', kind: 'read' },
  { name: 'admin_audit', weight: 1, role: 'admin', kind: 'read' },
];

const ROLES = ['patient', 'staff', 'admin'];

function emptyTokenPool() {
  return { patient: [], staff: [], admin: [] };
}

function loadTokenPool() {
  const pool = emptyTokenPool();
  const raw = __ENV.K6_TOKENS;
  if (!raw) return pool;

  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (typeof item === 'string') {
        pool.patient.push(item);
      } else if (item && ROLES.includes(item.role) && typeof item.token === 'string') {
        pool[item.role].push(item.token);
      }
    }
    return pool;
  }

  for (const role of ROLES) {
    const value = parsed[role];
    if (Array.isArray(value)) {
      pool[role] = value.filter(token => typeof token === 'string');
    } else if (typeof value === 'string') {
      pool[role] = [value];
    }
  }
  return pool;
}

function clinicLocalDate() {
  // k6's JS runtime has no Intl. K6_DATE should be supplied from the operator's
  // shell in clinic-local form (Asia/Kolkata); the UTC fallback is still inside
  // the seeded 28-day horizon and is only a smoke convenience.
  return __ENV.K6_DATE || new Date().toISOString().slice(0, 10);
}

export function setup() {
  const discovery = http.get(`${BASE}/public/doctors`, {
    tags: { journey: 'setup_doctor_discovery', kind: 'setup' },
    timeout: '30s',
  });
  if (discovery.status !== 200) {
    throw new Error(`Doctor discovery failed before load: HTTP ${discovery.status}`);
  }

  const body = JSON.parse(discovery.body || '{}');
  const doctorIds = (body.doctors || []).map(doctor => doctor.id).filter(Boolean);
  if (doctorIds.length === 0) {
    throw new Error('Doctor discovery returned no doctor ids; seed the staging branch first');
  }

  const tokens = loadTokenPool();
  if (REQUIRE_AUTH) {
    const missing = ROLES.filter(role => tokens[role].length === 0);
    if (missing.length > 0) {
      throw new Error(`K6_REQUIRE_AUTH=1 but token role(s) missing: ${missing.join(', ')}`);
    }
  }

  return { doctorIds, tokens, date: clinicLocalDate(), visitPhone: VISIT_PHONE };
}

function availableJourneys(data) {
  return JOURNEYS.filter(journey => journey.role === 'public' || data.tokens[journey.role].length > 0);
}

function pickJourney(journeys) {
  const total = journeys.reduce((sum, journey) => sum + journey.weight, 0);
  let cursor = Math.random() * total;
  for (const journey of journeys) {
    cursor -= journey.weight;
    if (cursor < 0) return journey;
  }
  return journeys[journeys.length - 1];
}

function tokenFor(role, data) {
  const list = data.tokens[role];
  if (!list || list.length === 0) return null;
  return list[(__VU + __ITER) % list.length];
}

function requestFor(journey, data) {
  const doctorId = data.doctorIds[__VU % data.doctorIds.length];
  switch (journey.name) {
    case 'doctor_list':
      return { url: `${BASE}/public/doctors` };
    case 'clinic_info':
      return { url: `${BASE}/public/clinic` };
    case 'doctor_detail':
      return { url: `${BASE}/public/doctors/${doctorId}` };
    case 'doctor_availability':
      return { url: `${BASE}/public/doctors/${doctorId}/availability?date=${data.date}` };
    case 'auth_me':
      return { url: `${BASE}/auth/me` };
    case 'patient_appointments':
      return { url: `${BASE}/appointments` };
    case 'patient_payments':
      return { url: `${BASE}/payments/mine` };
    case 'staff_desk':
      return { url: `${BASE}/appointments/desk` };
    case 'staff_history':
      return { url: `${BASE}/appointments/history` };
    case 'staff_outstanding':
      return { url: `${BASE}/payments/outstanding` };
    case 'staff_visit_history':
      // GET /patients/visit-history requires ?phone= (validated 1–32 chars).
      return { url: `${BASE}/patients/visit-history?phone=${encodeURIComponent(data.visitPhone)}` };
    case 'admin_overview':
      return { url: `${BASE}/admin/overview` };
    case 'admin_appointments':
      return { url: `${BASE}/admin/appointments` };
    case 'admin_audit':
      return { url: `${BASE}/audit` };
    default:
      throw new Error(`Unknown journey: ${journey.name}`);
  }
}

export default function (data) {
  const journeys = availableJourneys(data);
  if (journeys.length === 0) {
    throw new Error('No journeys available: supply K6_TOKENS or allow public-only runs');
  }

  const journey = pickJourney(journeys);
  const { url } = requestFor(journey, data);
  const token = journey.role === 'public' ? null : tokenFor(journey.role, data);
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = http.get(url, {
    headers,
    tags: {
      journey: journey.name,
      kind: journey.kind,
      role: journey.role,
    },
    timeout: '30s',
  });

  check(response, { [`${journey.name}_200`]: res => res.status === 200 });

  // 1–3 s think time keeps one VU close to one real concurrent user rather
  // than a request-firing loop.
  sleep(1 + Math.random() * 2);
}
