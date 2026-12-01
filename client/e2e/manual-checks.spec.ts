import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { apiURL, credentials, type Role } from './fixtures'

// Step 7: the checks axe cannot make on its own. Tagged @a11y so they run with
// the accessibility job, not the E2E gate. Credentials come from env only and
// are used once to prepare short-lived session cookies (storage state).
test.describe.configure({ mode: 'serial' })

const STATE_DIR = process.env.E2E_OUTPUT_DIR ?? join(tmpdir(), 'doctor-booking-e2e-results')
const statePath = (role: Role): string => join(STATE_DIR, `a11y-session-${role}.json`)

type KeyPage = { readonly label: string; readonly path: string; readonly role?: Role }

const ROLES: readonly Role[] = ['patient', 'staff', 'doctor', 'admin']

test('prepare role sessions @a11y', async ({ browser }) => {
  for (const role of ROLES) {
    const context = await browser.newContext()
    const response = await context.request.post(`${apiURL}/auth/login`, { data: credentials(role) })
    expect(response.ok(), `${role} session login failed (${response.status()})`).toBeTruthy()
    await context.storageState({ path: statePath(role) })
    await context.close()
  }
})

async function keyPages(): Promise<readonly KeyPage[]> {
  return [
    { label: 'login', path: '/login' },
    { label: 'register', path: '/register' },
    { label: 'doctor list', path: '/doctors' },
    { label: 'booking', path: '/doctors' }, // a real doctor is chosen below via the API
    { label: 'patient dashboard', path: '/patient', role: 'patient' },
    { label: 'staff dashboard', path: '/staff', role: 'staff' },
    { label: 'doctor dashboard', path: '/doctor', role: 'doctor' },
    { label: 'admin dashboard', path: '/admin', role: 'admin' },
    { label: 'admin schedule requests', path: '/admin/schedule-requests', role: 'admin' },
    { label: 'admin doctor approval', path: '/admin/doctors', role: 'admin' },
    { label: 'staff appointment history', path: '/staff/history', role: 'staff' },
  ]
}

async function openKeyPage(
  browser: Browser,
  target: KeyPage,
  path: string,
  viewport?: { width: number; height: number },
) {
  const context = await browser.newContext({
    ...(target.role === undefined ? {} : { storageState: statePath(target.role) }),
    ...(viewport === undefined ? {} : { viewport }),
  })
  const page = await context.newPage()
  await page.goto(path)
  await page.waitForLoadState('domcontentloaded')
  return { context, page }
}

async function focusSnapshot(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null
    if (!el || el === document.body) return null
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    return {
      key: `${el.tagName}:${el.id}:${(el.textContent ?? '').trim().slice(0, 40)}`,
      indicator: style.outlineStyle !== 'none' || style.boxShadow !== 'none',
      visible: rect.width > 0 && rect.height > 0,
    }
  })
}

test('keyboard tab order is logical, focus is visible, and there is no trap @a11y', async ({ browser, request }) => {
  const doctors = await request.get(`${apiURL}/public/doctors`)
  expect(doctors.ok()).toBeTruthy()
  const body = (await doctors.json()) as { doctors: Array<{ id: string }> }
  expect(body.doctors.length).toBeGreaterThan(0)

  for (const target of await keyPages()) {
    const path = target.label === 'booking' ? `/doctors/${body.doctors[0]?.id ?? ''}` : target.path
    const { context, page } = await openKeyPage(browser, target, path)
    try {
      // Start from the skip link explicitly: session restoration on a fresh
      // dashboard can move the browser's sequential-navigation starting point,
      // making a plain Tab unreliable. Focusing the skip link also proves it is
      // focusable and becomes visible (sr-only -> focus:not-sr-only).
      const skipLink = page.locator('a[href="#main-content"]')
      await expect(skipLink, `${target.label}: skip link must exist`).toHaveCount(1)
      await skipLink.focus()
      await expect(skipLink, `${target.label}: focused skip link must become visible`).toBeVisible()

      const seen = new Set<string>()
      let withIndicator = 0
      for (let i = 0; i < 21; i += 1) {
        await page.keyboard.press('Tab')
        const snapshot = await focusSnapshot(page)
        if (snapshot === null) continue
        expect(snapshot.visible, `${target.label}: focused element must have a visible box`).toBeTruthy()
        seen.add(snapshot.key)
        if (snapshot.indicator) withIndicator += 1
      }
      expect(
        seen.size,
        `${target.label}: tabbing must move through distinct controls (saw: ${Array.from(seen).join(' | ')})`,
      ).toBeGreaterThanOrEqual(4)
      expect(withIndicator, `${target.label}: focus must be visibly indicated`).toBeGreaterThanOrEqual(3)
    } finally {
      await context.close()
    }
  }
})

test('form fields are labelled and validation errors are announced @a11y', async ({ browser }) => {
  const { context, page } = await openKeyPage(
    browser,
    { label: 'login', path: '/login' },
    '/login',
  )
  try {
    const unlabelled = await page.locator('input, select, textarea').evaluateAll((elements) =>
      elements
        .filter((element) => {
          const id = element.getAttribute('id')
          const labelledBy = element.getAttribute('aria-labelledby')
          const ariaLabel = element.getAttribute('aria-label')
          const explicit = id !== null && document.querySelector(`label[for="${CSS.escape(id)}"]`) !== null
          const wrapping = element.closest('label') !== null
          return labelledBy === null && ariaLabel === null && !explicit && !wrapping
        })
        .map((element) => (element as HTMLElement).outerHTML.slice(0, 120)),
    )
    expect(unlabelled, 'every login field needs an accessible label').toEqual([])

    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.locator('#email-error')).toHaveAttribute('role', 'alert')
    await expect(page.locator('#password-error')).toHaveAttribute('role', 'alert')
    await expect(page.locator('#email')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#email')).toHaveAttribute('aria-describedby', 'email-error')
    await expect(page.locator('#password')).toHaveAttribute('aria-describedby', 'password-error')
  } finally {
    await context.close()
  }
})

test('buttons, links and images have meaningful accessible names @a11y', async ({ browser, request }) => {
  const doctors = await request.get(`${apiURL}/public/doctors`)
  expect(doctors.ok()).toBeTruthy()
  const body = (await doctors.json()) as { doctors: Array<{ id: string }> }
  expect(body.doctors.length).toBeGreaterThan(0)

  for (const target of await keyPages()) {
    const path = target.label === 'booking' ? `/doctors/${body.doctors[0]?.id ?? ''}` : target.path
    const { context, page } = await openKeyPage(browser, target, path)
    try {
      const issues = await page.evaluate(() => ({
        unnamed: Array.from(document.querySelectorAll('a, button'))
          .filter((element) => {
            const text = (element.textContent ?? '').trim()
            return text === '' && !element.getAttribute('aria-label') && !element.getAttribute('title')
          })
          .map((element) => (element as HTMLElement).outerHTML.slice(0, 120)),
        altMissing: Array.from(document.querySelectorAll('img'))
          .filter((image) => !image.hasAttribute('alt'))
          .map((image) => (image as HTMLElement).outerHTML.slice(0, 120)),
      }))
      expect(issues.unnamed, `${target.label} has unnamed controls`).toEqual([])
      expect(issues.altMissing, `${target.label} has images without alt`).toEqual([])
    } finally {
      await context.close()
    }
  }
})

test('pages remain usable at 200% zoom @a11y', async ({ browser, request }) => {
  const doctors = await request.get(`${apiURL}/public/doctors`)
  expect(doctors.ok()).toBeTruthy()
  const body = (await doctors.json()) as { doctors: Array<{ id: string }> }
  expect(body.doctors.length).toBeGreaterThan(0)

  for (const target of await keyPages()) {
    const path = target.label === 'booking' ? `/doctors/${body.doctors[0]?.id ?? ''}` : target.path
    // Halving the CSS viewport while keeping DPR constant is the standard
    // Playwright approximation of 200% browser zoom.
    const { context, page } = await openKeyPage(browser, target, path, { width: 640, height: 360 })
    try {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${target.label} overflows horizontally at 200% zoom`).toBeLessThanOrEqual(2)
      await expect(page.locator('h1').first(), `${target.label} needs a visible heading`).toBeVisible()
    } finally {
      await context.close()
    }
  }
})
