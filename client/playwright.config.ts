import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

// E2E configuration. Values come from environment variables only; no credentials are stored here.
// Required env var names: E2E_BASE_URL, E2E_API_URL,
// E2E_PATIENT_EMAIL, E2E_PATIENT_PASSWORD,
// E2E_STAFF_EMAIL, E2E_STAFF_PASSWORD,
// E2E_DOCTOR_EMAIL, E2E_DOCTOR_PASSWORD,
// E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD.
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:5173'
process.env.E2E_API_URL ??= 'http://localhost:3000/api/v1'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  // Keep failure artifacts outside the repo (additional-testing.md:13, :46).
  // Overridable so CI on Linux can upload them from its own temp directory.
  outputDir: process.env.E2E_OUTPUT_DIR ?? join(tmpdir(), 'doctor-booking-e2e-results'),
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
})
