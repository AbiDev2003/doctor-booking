import { readFileSync } from 'node:fs'
import { expect, type APIRequestContext, type Page } from '@playwright/test'

export type Role = 'patient' | 'bookingPatient' | 'staff' | 'doctor' | 'admin'

type Credentials = { readonly email: string; readonly password: string }

const CREDENTIAL_ENV: Record<Role, { readonly email: string; readonly password: string }> = {
  patient: { email: 'E2E_PATIENT_EMAIL', password: 'E2E_PATIENT_PASSWORD' },
  bookingPatient: { email: 'E2E_BOOKING_EMAIL', password: 'E2E_BOOKING_PASSWORD' },
  staff: { email: 'E2E_STAFF_EMAIL', password: 'E2E_STAFF_PASSWORD' },
  doctor: { email: 'E2E_DOCTOR_EMAIL', password: 'E2E_DOCTOR_PASSWORD' },
  admin: { email: 'E2E_ADMIN_EMAIL', password: 'E2E_ADMIN_PASSWORD' },
}

export const apiURL = process.env.E2E_API_URL ?? 'http://localhost:3000/api/v1'

export function requireEnv(name: string): string {
  const value = process.env[name]
  if (value === undefined || value === '') {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

export function credentials(role: Role): Credentials {
  const names = CREDENTIAL_ENV[role]
  return { email: requireEnv(names.email), password: requireEnv(names.password) }
}

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` }
}

export async function loginViaApi(
  request: APIRequestContext,
  role: Role,
): Promise<{ accessToken: string; userId: string; role: string; emailVerified: boolean }> {
  const response = await request.post(`${apiURL}/auth/login`, { data: credentials(role) })
  const bodyText = await response.text()
  expect(
    response.ok(),
    `login via API failed for role ${role} (${response.status()}): ${bodyText}`,
  ).toBeTruthy()
  return JSON.parse(bodyText) as {
    accessToken: string
    userId: string
    role: string
    emailVerified: boolean
  }
}

export async function signIn(page: Page, role: Role): Promise<void> {
  const { email, password } = credentials(role)
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.waitForURL(/\/(patient|staff|doctor|admin)(\/|$)/)
}

interface MailEntry {
  readonly to?: string
  readonly subject?: string
  readonly text?: string
}

/** Read the newest console-mailer JSON line matching a subject prefix and recipient. */
export async function latestMailText(subjectPrefix: string, recipient: string): Promise<string> {
  const path = requireEnv('E2E_MAIL_LOG')
  const deadline = Date.now() + 20_000
  let lastMatch: string | undefined

  while (Date.now() < deadline) {
    const contents = readFileSync(path, 'utf8')
    for (const line of contents.split(/\r?\n/)) {
      if (line.trim() === '') continue
      try {
        const entry = JSON.parse(line) as MailEntry
        if (
          entry.subject?.startsWith(subjectPrefix) &&
          entry.to === recipient &&
          entry.text !== undefined
        ) {
          lastMatch = entry.text
        }
      } catch {
        // Ignore non-JSON log lines from other services.
      }
    }
    if (lastMatch !== undefined) return lastMatch
    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  throw new Error(`No console-mailer entry found for subject prefix ${subjectPrefix}`)
}

export function uniqueTestEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}@example.test`
}

export function uniqueTestPhone(): string {
  return `9${String(Date.now()).slice(-9)}`
}
