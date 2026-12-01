// Step 9 write correctness micro-journey (load-stress-testing.md).
//
// Env-driven only: no credentials, tokens, PII, or production host in this file.
//   K6_BASE_URL  base URL including /api/v1 (staging only)
//   K6_TOKENS    JSON { staff: ["<access-token>"] }
//   K6_SLOTS     JSON array of >= (K6_WRITE_VUS*K6_WRITE_ITERS + 1) bookable slot ids
//   K6_WRITE_VUS / K6_WRITE_ITERS  concurrency and iterations per worker
//
// Phase 1 measures create+cancel write latency on distinct slots.
// Phase 2 fires 10 concurrent bookings at one slot (cap 6) and verifies no
// overbooking. Every successful booking is cancelled before the script exits.

'use strict';

const API_BASE = process.env.K6_BASE_URL;
const TOKENS = JSON.parse(process.env.K6_TOKENS || '{}');
const SLOTS = JSON.parse(process.env.K6_SLOTS || '[]');
const VUS = Number(process.env.K6_WRITE_VUS || 5);
const ITERS = Number(process.env.K6_WRITE_ITERS || 20);
const TIMEOUT_MS = 30_000;

const token = TOKENS.staff && TOKENS.staff[0];
if (!API_BASE || !token) throw new Error('K6_BASE_URL and a staff token are required');
const needed = VUS * ITERS + 1;
if (SLOTS.length < needed) throw new Error(`Need ${needed} slots, got ${SLOTS.length}`);

const nowIso = () => new Date().toISOString();

async function post(path, body) {
  const start = performance.now();
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* non-JSON error body */ }
    return { status: res.status, ms: performance.now() - start, body: parsed, error: res.ok ? null : text.slice(0, 200) };
  } catch (err) {
    return { status: 0, ms: performance.now() - start, body: null, error: (err && err.message ? err.message : String(err)).slice(0, 200) };
  }
}

async function book(slotId, phone) {
  const r = await post('/appointments/desk', {
    slotId,
    patient: { fullName: `Load Write ${phone}`, phone },
  });
  const id = r.status === 201 && r.body && r.body.appointment ? r.body.appointment.id : null;
  return { status: r.status, ms: r.ms, id, error: r.error };
}

async function cancel(id) {
  return post(`/appointments/${id}/cancel`, { reason: 'LOAD_TEST_CLEANUP' });
}

function pct(sorted, p) {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

function summarise(rows) {
  const ms = rows.map(r => r.ms).sort((a, b) => a - b);
  return {
    count: ms.length,
    p50: pct(ms, 50),
    p90: pct(ms, 90),
    p95: pct(ms, 95),
    p99: pct(ms, 99),
    max: ms.length ? Number(ms[ms.length - 1].toFixed(2)) : null,
    failures: rows.filter(r => r.status === 0 || r.status >= 400).length,
  };
}

async function worker(w) {
  const rows = [];
  const phone = `900010000${w}`;
  for (let i = 0; i < ITERS; i += 1) {
    const slotId = SLOTS[(w - 1) * ITERS + i];
    const created = await book(slotId, phone);
    rows.push({ op: 'create', ...created });
    if (created.id) {
      const cancelled = await cancel(created.id);
      rows.push({ op: 'cancel', status: cancelled.status, ms: cancelled.ms, error: cancelled.error });
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  return rows;
}

async function main() {
  const started = nowIso();
  const workers = await Promise.all(Array.from({ length: VUS }, (_, i) => worker(i + 1)));
  const rows = workers.flat();

  // Contention on one fresh slot: 10 concurrent bookings, cap 6.
  const contentionSlot = SLOTS[VUS * ITERS];
  const attempts = await Promise.all(
    Array.from({ length: 10 }, (_, i) => book(contentionSlot, `900029999${i}`)),
  );
  const created = attempts.filter(r => r.status === 201);
  const statuses = attempts.map(r => r.status);
  const contentionCancels = [];
  for (const row of created) {
    const cancelled = await cancel(row.id);
    contentionCancels.push(cancelled);
    rows.push({ op: 'contention_cancel', status: cancelled.status, ms: cancelled.ms, error: cancelled.error });
  }

  const result = {
    started,
    finished: nowIso(),
    write_p50_p90_p95_p99_max_ms: summarise(rows.filter(r => r.op === 'create' || r.op === 'cancel')),
    create: summarise(rows.filter(r => r.op === 'create')),
    cancel: summarise(rows.filter(r => r.op === 'cancel')),
    contention: {
      slot: contentionSlot,
      attempts: 10,
      statuses,
      created: created.length,
      cap: 6,
      no_overbooking: created.length <= 6,
      cancelled: contentionCancels.length,
      all_cancelled:
        created.length > 0 &&
        contentionCancels.length === created.length &&
        contentionCancels.every(c => c.status === 200),
    },
    total_write_requests: rows.length,
  };
  console.log(JSON.stringify(result, null, 2));
}

main().catch(err => {
  console.error(err && err.message ? err.message : String(err));
  process.exitCode = 1;
});
