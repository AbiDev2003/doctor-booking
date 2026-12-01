import { tmpdir } from 'node:os'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { apiURL, credentials, type Role } from './fixtures'

const WCAG_TAGS = ['wcag2a', 'wcag2aa']
const STATE_DIR = process.env.E2E_OUTPUT_DIR ?? join(tmpdir(), 'doctor-booking-e2e-results')
const statePath = (role: Role): string => join(STATE_DIR, `a11y-session-${role}.json`)
const ROLES: readonly Role[] = ['patient', 'staff', 'doctor', 'admin']

// One API login per role, reused by every scan. Repeated browser logins exhaust
// the app's fixed 100/min auth burst guard and create false failures.
test.describe.configure({ mode: 'serial' })

test('prepare role sessions @a11y', async ({ browser }) => {
  for (const role of ROLES) {
    const context = await browser.newContext()
    const response = await context.request.post(`${apiURL}/auth/login`, { data: credentials(role) })
    expect(response.ok(), `${role} session login failed (${response.status()})`).toBeTruthy()
    await context.storageState({ path: statePath(role) })
    await context.close()
  }
})

async function scanPage(page: Page, path: string, label: string): Promise<void> {
  await page.goto(path)
  await page.waitForLoadState('domcontentloaded')
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  )
  const summary = blocking
    .map((violation) => `${violation.id} (${violation.nodes.length} node(s))`)
    .join(', ')
  expect(blocking, `${label} serious/critical violations: ${summary}`).toEqual([])
}

async function scanWithRole(browser: Browser, role: Role | undefined, path: string, label: string) {
  const context = await browser.newContext(
    role === undefined ? {} : { storageState: statePath(role) },
  )
  try {
    await scanPage(await context.newPage(), path, label)
  } finally {
    await context.close()
  }
}

test('login page has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, undefined, '/login', 'login')
})

test('register page has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, undefined, '/register', 'register')
})

test('doctor list has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, undefined, '/doctors', 'doctor list')
})

test('doctor booking page has no serious a11y violations @a11y', async ({ browser, request }) => {
  const response = await request.get(`${apiURL}/public/doctors`)
  expect(response.ok()).toBeTruthy()
  const body = (await response.json()) as { doctors: Array<{ id: string }> }
  expect(body.doctors.length).toBeGreaterThan(0)
  await scanWithRole(browser, undefined, `/doctors/${body.doctors[0]?.id ?? ''}`, 'booking')
})

test('patient dashboard has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'patient', '/patient', 'patient dashboard')
})

test('staff dashboard has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'staff', '/staff', 'staff dashboard')
})

test('doctor dashboard has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'doctor', '/doctor', 'doctor dashboard')
})

test('admin dashboard has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'admin', '/admin', 'admin dashboard')
})

test('admin schedule requests has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'admin', '/admin/schedule-requests', 'admin schedule requests')
})

test('admin doctor approval has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'admin', '/admin/doctors', 'admin doctor approval')
})

test('staff appointment history has no serious a11y violations @a11y', async ({ browser }) => {
  await scanWithRole(browser, 'staff', '/staff/history', 'staff appointment history')
})
