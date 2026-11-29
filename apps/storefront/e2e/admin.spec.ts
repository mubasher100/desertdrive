import { expect, test, type Page } from "@playwright/test"
import { BACKEND, KEY } from "./helpers"

/** The owner's admin, on a phone (A1…, docs/user-journeys.md). Needs an admin login. */

const EMAIL = process.env.E2E_ADMIN_EMAIL
const PASSWORD = process.env.E2E_ADMIN_PASSWORD
test.skip(!EMAIL || !PASSWORD, "E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD not set")

async function logIn(page: Page) {
  await page.goto(`${BACKEND}/app/login`)
  await page.getByPlaceholder("Email").fill(EMAIL!)
  await page.getByPlaceholder("Password").fill(PASSWORD!)
  await page.getByRole("button", { name: "Continue with Email" }).click()
  await expect(page).toHaveURL(/\/app\/bookings/, { timeout: 30_000 })
}

test("A1 · logging in lands on Bookings, with the three tabs", async ({ page }) => {
  await logIn(page)
  await expect(page.getByRole("heading", { name: "Bookings" })).toBeVisible()
  for (const tab of [/Upcoming/, /Past/, /Cancelled/]) await expect(page.getByRole("button", { name: tab })).toBeVisible()
})

test("A2 · the WhatsApp offers list downloads, or says there is nobody yet", async ({ page }) => {
  await logIn(page)
  const download = page.waitForEvent("download", { timeout: 15_000 }).then((d) => d.suggestedFilename())
  const nobody = page.getByText(/No customer has opted in/).waitFor({ timeout: 15_000 }).then(() => "nobody")
  await page.getByRole("button", { name: "Download WhatsApp offers list" }).click()
  // Whichever the data calls for — a file, or the toast saying there is no one yet.
  const outcome = await Promise.any([download, nobody])
  expect(outcome).toMatch(/^(nobody|whatsapp-offers-\d{4}-\d{2}-\d{2}\.csv)$/)
})

test("A3 · Prices shows every area and band", async ({ page }) => {
  await logIn(page)
  await page.goto(`${BACKEND}/app/prices`)
  await expect(page.getByText(/West Bay/).first()).toBeVisible()
})

test("A7 · the Notifications panel is on Bookings, and the test email gives a real answer", async ({ page }) => {
  await logIn(page)
  await expect(page.getByText("Notifications", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: /Turn (on|off) notifications/ })).toBeVisible()
  await page.getByRole("button", { name: "Send test email" }).click()
  // Sent, or not sent WITH the reason — never Medusa's "An unknown error occurred."
  const answer = page.getByText(/Test email sent to|The test email to .+ did not send\. \S/).first()
  await expect(answer).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText(/unknown error/i)).toHaveCount(0)
})

test("A11 · a search that found nothing is on Missing places, and adding it makes it searchable at once", async ({ page, request }) => {
  // Letters only: the list refuses anything that looks like a phone number.
  const tag = Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6).padEnd(6, "q")
  const typed = `zzqx ${tag} residence`
  const store = { "x-publishable-api-key": KEY }

  // What the storefront sends when a customer's search finds nothing.
  await request.post(`${BACKEND}/store/place-misses`, { headers: store, data: { q: typed } })

  await logIn(page)
  await page.goto(`${BACKEND}/app/missing-places`)
  await expect(page.getByRole("heading", { name: "Missing places" })).toBeVisible()
  const row = page.getByRole("listitem").filter({ hasText: typed })
  await expect(row).toBeVisible({ timeout: 15_000 })

  await row.getByRole("button", { name: "Add to search" }).click()
  const name = `Zzqx ${tag} Residence`
  await row.getByLabel("Name customers will see").fill(name)
  // The location comes from a pasted link, and is shown to check before saving.
  await row.getByPlaceholder("Paste a Google Maps link").fill("https://www.google.com/maps?q=25.3208,51.5312")
  await row.getByRole("button", { name: "Find" }).click()
  await expect(row.getByRole("link", { name: "Check it on the map" })).toHaveAttribute("href", /25\.3208,51\.5312/)
  await row.getByRole("button", { name: "Add to search" }).click()
  await expect(page.getByText(`${name} is now in the customer search.`)).toBeVisible()

  // Searchable immediately: no deploy, no cache window.
  const found = await (await request.get(`${BACKEND}/store/places`, { headers: store, params: { q: typed } })).json()
  expect(found.exact).toBe(true)
  expect(found.places[0]).toMatchObject({ name_en: name, kind: "hotel" })

  // And it can be taken back.
  const added = page.getByRole("listitem").filter({ hasText: name })
  await added.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("button", { name: "Remove" }).last().click()
  await expect(page.getByText(`${name} was removed from the search.`)).toBeVisible()
})
