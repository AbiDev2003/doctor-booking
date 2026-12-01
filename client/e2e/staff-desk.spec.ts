import { expect, test } from '@playwright/test'
import { apiURL, authHeader, loginViaApi, signIn, uniqueTestPhone } from './fixtures'

interface DeskSlot {
  readonly slotId: string
  readonly startAt: string
  readonly endAt: string
  readonly bookedCount: number
  readonly maxPatients: number
  readonly appointments: Array<{
    readonly id: string
    readonly payment?: { readonly status: string }
    readonly status: string
  }>
}

test('staff records a pay-at-clinic payment from the day board', async ({ page, request }) => {
  const session = await loginViaApi(request, 'staff')
  await signIn(page, 'staff')
  await page.goto('/staff')
  await expect(page.getByRole('heading', { name: 'Today’s desk' })).toBeVisible()

  const date = await page.getByLabel('Clinic date').inputValue()
  const queueResponse = await request.get(`${apiURL}/appointments/desk?date=${encodeURIComponent(date)}`, {
    headers: authHeader(session.accessToken),
  })
  expect(queueResponse.ok()).toBeTruthy()
  const queue = (await queueResponse.json()) as { queue: { slots: DeskSlot[] } }
  const now = Date.now()
  const available = queue.queue.slots.filter(
    (slot) => slot.bookedCount < slot.maxPatients && new Date(slot.startAt).getTime() > now,
  )
  expect(available.length).toBeGreaterThan(0)
  const slot = available[0]
  expect(slot).toBeDefined()

  const patientName = `E2E Desk Patient ${Date.now().toString().slice(-6)}`
  const booking = await request.post(`${apiURL}/appointments/desk`, {
    headers: authHeader(session.accessToken),
    data: { slotId: slot?.slotId, patient: { fullName: patientName, phone: uniqueTestPhone() } },
  })
  const bookingBody = await booking.text()
  expect(booking.ok(), `desk booking failed (${booking.status()}): ${bookingBody}`).toBeTruthy()
  const created = JSON.parse(bookingBody) as { appointment: { id: string } }
  const appointmentId = created.appointment.id

  await page.reload()
  const row = page.locator('li, tr').filter({ hasText: patientName }).first()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: /^Collect / }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Record pay-at-clinic payment' })).toBeVisible()
  await dialog.getByLabel('Method').selectOption('CASH')
  await dialog.getByRole('button', { name: 'Record payment' }).click()
  await expect(dialog).toBeHidden()

  // Server-side effect in doctor_booking_test: the payment is PAID.
  const deskAfter = await request.get(`${apiURL}/appointments/desk?date=${encodeURIComponent(date)}`, {
    headers: authHeader(session.accessToken),
  })
  expect(deskAfter.ok()).toBeTruthy()
  const after = (await deskAfter.json()) as { queue: { slots: DeskSlot[] } }
  const updated = after.queue.slots
    .flatMap((entry) => entry.appointments)
    .find((appointment) => appointment.id === appointmentId)
  expect(updated).toBeDefined()
  expect(updated?.payment?.status).toBe('PAID')
})
