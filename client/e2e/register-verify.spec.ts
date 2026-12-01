import { expect, test } from '@playwright/test'
import { apiURL, authHeader, latestMailText, loginViaApi, uniqueTestEmail, uniqueTestPhone } from './fixtures'

test('a new patient registers and verifies their email @mail', async ({ page, request }) => {
  const email = uniqueTestEmail('e2e-register')
  const password = `Reg${Date.now().toString().slice(-8)}aA!`

  await page.goto('/register')
  await page.getByLabel('Full name').fill('E2E Registration Patient')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Phone').fill(uniqueTestPhone())
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  const mailText = await latestMailText('Verify your email address for', email)
  const link = mailText.match(/https?:\/\/\S+/)?.[0]
  expect(link, 'verification link in console mailer log').toBeDefined()
  const token = new URL(link ?? '').searchParams.get('token')
  expect(token, 'verification token in link').toBeTruthy()

  await page.goto(`/verify-email?token=${encodeURIComponent(token ?? '')}`)
  await expect(page.getByRole('heading', { name: 'Email verified' })).toBeVisible()

  // Server-side effect: the newly created account can log in and is verified.
  const login = await request.post(`${apiURL}/auth/login`, { data: { email, password } })
  expect(login.ok()).toBeTruthy()
  const session = (await login.json()) as { emailVerified: boolean }
  expect(session.emailVerified).toBe(true)

  // Server-side effect: a queued verification notification exists in doctor_booking_test.
  const admin = await loginViaApi(request, 'admin')
  const notifications = await request.get(`${apiURL}/admin/notifications`, {
    headers: authHeader(admin.accessToken),
  })
  expect(notifications.ok()).toBeTruthy()
  const body = (await notifications.json()) as {
    notifications: Array<{ type: string; recipient: string }>
  }
  expect(
    body.notifications.some(
      (entry) => entry.type === 'ACCOUNT_EMAIL_VERIFICATION' && entry.recipient === email,
    ),
  ).toBe(true)
})
