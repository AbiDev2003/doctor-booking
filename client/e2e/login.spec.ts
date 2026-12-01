import { expect, test } from '@playwright/test'
import { apiURL, authHeader, credentials, loginViaApi, signIn, uniqueTestEmail } from './fixtures'

test('patient can sign in and a server session is created', async ({ page, request }) => {
  await signIn(page, 'patient')
  await expect(page).toHaveURL(/\/patient(\/|$)/)

  const session = await loginViaApi(request, 'patient')
  const me = await request.get(`${apiURL}/auth/me`, { headers: authHeader(session.accessToken) })
  expect(me.ok()).toBeTruthy()
  const body = (await me.json()) as { user: { email: string } }
  expect(body.user.email).toBe(credentials('patient').email)
})

test('invalid credentials show the server error', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill(uniqueTestEmail('e2e-no-such-user'))
  await page.getByLabel('Password', { exact: true }).fill('definitely-not-the-password')
  const invalidLogin = page.waitForResponse(
    (response) => response.url().includes('/auth/login') && response.request().method() === 'POST',
  )
  await page.getByRole('button', { name: 'Sign in' }).click()
  expect((await invalidLogin).status()).toBe(401)
  await expect(page.getByText('Invalid email or password')).toBeVisible()
})
