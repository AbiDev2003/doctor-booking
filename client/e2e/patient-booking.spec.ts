import { expect, test } from '@playwright/test'
import { apiURL, authHeader, loginViaApi, signIn } from './fixtures'

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

test('a patient books a slot and the appointment exists on the server', async ({ page, request }) => {
  const doctorsResponse = await request.get(`${apiURL}/public/doctors`)
  expect(doctorsResponse.ok()).toBeTruthy()
  const doctors = (await doctorsResponse.json()) as { doctors: Array<{ id: string }> }
  expect(doctors.doctors.length).toBeGreaterThan(0)

  await signIn(page, 'bookingPatient')
  await page.goto(`/doctors/${doctors.doctors[0]?.id ?? ''}`)
  const minAttribute = await page.getByLabel('Choose a date').getAttribute('min')
  const horizonStart =
    minAttribute !== null && minAttribute !== ''
      ? minAttribute
      : new Date().toISOString().slice(0, 10)

  // Pick a doctor/date that actually has availability in doctor_booking_test.
  let doctorId: string | undefined
  let bookableDate: string | undefined
  for (const doctor of doctors.doctors) {
    for (let day = 0; day < 14; day += 1) {
      const date = addDays(horizonStart, day)
      const availability = await request.get(
        `${apiURL}/public/doctors/${doctor.id}/availability?date=${date}`,
      )
      if (!availability.ok()) continue
      const body = (await availability.json()) as { availability: unknown[] }
      if (body.availability.length > 0) {
        doctorId = doctor.id
        bookableDate = date
        break
      }
    }
    if (doctorId !== undefined) break
  }
  expect(doctorId, 'a doctor with a bookable slot').toBeDefined()
  expect(bookableDate, 'a date with a bookable slot').toBeDefined()

  await page.goto(`/doctors/${doctorId ?? ''}`)
  await expect(page.getByRole('heading', { name: 'Book an appointment' })).toBeVisible()
  await page.getByLabel('Choose a date').fill(bookableDate ?? '')

  const bookButton = page.getByRole('button', { name: 'Book', exact: true }).first()
  await expect(bookButton).toBeVisible()
  const bookingResponse = page.waitForResponse(
    (response) => response.url().includes('/appointments') && response.request().method() === 'POST',
  )
  await bookButton.click()
  const response = await bookingResponse
  const bookingBody = await response.text()
  expect(response.ok(), `booking failed (${response.status()}): ${bookingBody}`).toBeTruthy()
  const booked = JSON.parse(bookingBody) as { appointment: { id: string; status: string } }
  expect(booked.appointment.status).toBe('CONFIRMED')

  await expect(page.getByText('Booking confirmed')).toBeVisible()
  await expect(page.getByText('Your appointment has been booked successfully.')).toBeVisible()

  // Server-side effect in doctor_booking_test: the appointment is listed for this patient.
  const session = await loginViaApi(request, 'bookingPatient')
  const list = await request.get(`${apiURL}/appointments?scope=upcoming`, {
    headers: authHeader(session.accessToken),
  })
  expect(list.ok()).toBeTruthy()
  const listed = (await list.json()) as { appointments: Array<{ id: string }> }
  expect(listed.appointments.some((item) => item.id === booked.appointment.id)).toBe(true)

  // Server-side effect: an APPOINTMENT_BOOKED audit row was written.
  const admin = await loginViaApi(request, 'admin')
  const audit = await request.get(`${apiURL}/audit?targetId=${booked.appointment.id}`, {
    headers: authHeader(admin.accessToken),
  })
  expect(audit.ok()).toBeTruthy()
  const entries = (await audit.json()) as { entries: Array<{ action: string }> }
  expect(entries.entries.some((entry) => entry.action === 'APPOINTMENT_BOOKED')).toBe(true)
})
