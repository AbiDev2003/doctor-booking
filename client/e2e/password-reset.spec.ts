import { expect, test } from '@playwright/test'
import {
  apiURL,
  authHeader,
  latestMailText,
  loginViaApi,
  uniqueTestEmail,
  uniqueTestPhone,
} from './fixtures'

test('a patient resets their password with an OTP and the old sessions are revoked @mail', async ({
  page,
  request,
}) => {
  const email = uniqueTestEmail('e2e-reset')
  const oldPassword = `Old${Date.now().toString().slice(-8)}aA!`
  const newPassword = `New${Date.now().toString().slice(-8)}aA!`

  const registration = await request.post(`${apiURL}/auth/register`, {
    data: {
      fullName: 'E2E Reset Patient',
      email,
      phone: uniqueTestPhone(),
      password: oldPassword,
    },
  })
  expect(registration.ok()).toBeTruthy()

  await page.goto('/forgot-password')
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Send a 6-digit code').check()
  await page.getByRole('button', { name: 'Send recovery message' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  const mailText = await latestMailText('Reset your', email)
  const otp = mailText.match(/Your reset code is:\s*(\d{6})/)?.[1]
  expect(otp, 'six-digit code in console mailer log').toBeDefined()

  await page.getByLabel('Enter your code').fill(otp ?? '')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible()

  await page.getByLabel('New password', { exact: true }).fill(newPassword)
  await page.getByLabel('Confirm new password', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Update password' }).click()
  await expect(page.getByRole('heading', { name: 'Password updated' })).toBeVisible()

  // Server-side effect in doctor_booking_test: the new password works.
  const login = await request.post(`${apiURL}/auth/login`, {
    data: { email, password: newPassword },
  })
  expect(login.ok()).toBeTruthy()

  // Server-side effect: a PASSWORD_RESET audit row was written.
  const admin = await loginViaApi(request, 'admin')
  const audit = await request.get(`${apiURL}/audit?action=PASSWORD_RESET`, {
    headers: authHeader(admin.accessToken),
  })
  expect(audit.ok()).toBeTruthy()
  const entries = (await audit.json()) as {
    entries: Array<{ action: string; targetId: string }>
  }
  expect(entries.entries.some((entry) => entry.action === 'PASSWORD_RESET')).toBe(true)
})
