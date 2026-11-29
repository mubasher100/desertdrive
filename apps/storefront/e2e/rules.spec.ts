import { expect, test } from "@playwright/test"
import { expectAccessible, expectNoSidewaysScroll, qatarSlot, resultsUrl } from "./helpers"

/** The owner's rules, as a customer meets them (R1…, docs/user-journeys.md). */

test("R1 · a standard car can be booked for a pickup an hour from now", async ({ page }) => {
  await page.goto(resultsUrl({ hours: 1 }))
  const cards = page.getByRole("radio")
  await expect(cards.first()).toBeVisible()
  await expect(cards.first()).toBeEnabled()
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeEnabled()
})

test("R2 · luxury cars need 36 hours: greyed with the reason inside it, bookable beyond", async ({ page }) => {
  await page.goto(resultsUrl({ hours: 30 }))
  await expect(page.getByText("Luxury vehicles must be booked at least 36 hours in advance.").first()).toBeVisible()

  await page.goto(resultsUrl({ hours: 40 }))
  await expect(page.getByText(/Luxury vehicles must be booked/)).toHaveCount(0)
})

test("R3 · a time already past is refused in the widget, with words that say so", async ({ page }) => {
  await page.goto("/en-qa")
  const widget = page.locator("#book")
  await widget.getByRole("combobox", { name: "Where to?" }).pressSequentially("West Bay", { delay: 30 })
  await page.getByRole("option").first().click()
  const past = qatarSlot(-2)
  await widget.locator('input[type="date"]').first().fill(past.date)
  await widget.locator('input[type="time"]').first().fill(past.time)
  await widget.getByRole("button", { name: /See prices/ }).click()
  await expect(page).not.toHaveURL(/\/results/)
  await expect(widget.getByRole("alert")).toBeVisible()
})

test("R4 · the destination list appears only once something is typed", async ({ page }) => {
  await page.goto("/en-qa")
  const box = page.getByRole("combobox", { name: "Where to?" })
  await box.click()
  await expect(box).toHaveAttribute("aria-expanded", "false")
  await box.pressSequentially("pea", { delay: 30 })
  await expect(box).toHaveAttribute("aria-expanded", "true")
  await expect(page.getByRole("option").first()).toBeVisible()
  // Each place once: a priced area and a preset area of the same name used to both show.
  const names = (await page.getByRole("option").allInnerTexts()).map((t) => t.split(String.fromCharCode(10))[0].trim())
  expect(names.filter((n) => n === "The Pearl")).toHaveLength(1)
})

test("R5 · a place nobody knows says so and offers three ways on, not a dead end", async ({ page }) => {
  await page.goto("/en-qa")
  await page.getByRole("combobox", { name: "Where to?" }).pressSequentially("zzqx no such place", { delay: 20 })
  const notice = page.getByTestId("destination-not-found")
  await expect(notice).toBeVisible()
  await expect(notice).toContainText("We couldn't find “zzqx no such place”")
  // Keep what was typed and mark it on the map · paste a Google Maps link · WhatsApp.
  await expect(notice.getByRole("button", { name: /Use “zzqx no such place” and mark it on the map/ })).toBeVisible()
  await expect(notice).toContainText("Google Maps link")
  await expect(notice.getByRole("link", { name: /WhatsApp/ })).toHaveAttribute("href", /wa\.me/)
  await expectNoSidewaysScroll(page)
  await expectAccessible(page)
})

test("R9 · 'use what I typed' keeps the name and asks for the place on the map", async ({ page }) => {
  await page.goto("/en-qa")
  const box = page.getByRole("combobox", { name: "Where to?" })
  await box.pressSequentially("zzqx guest villa", { delay: 20 })
  await page.getByRole("button", { name: /Use “zzqx guest villa” and mark it on the map/ }).click()
  // The name is not lost while the customer finds the spot.
  await expect(box).toHaveValue("zzqx guest villa")
  await expect(page.getByText("Now tap the map where “zzqx guest villa” is.")).toBeVisible()
  // A name alone cannot be priced: without a pin there is still no destination.
  await page.getByRole("button", { name: /See prices/ }).click()
  await expect(page).not.toHaveURL(/\/results/)
})

test("R10 · a pasted Google Maps link becomes the destination and is priced from its point", async ({ page }) => {
  await page.goto("/en-qa")
  const widget = page.locator("form").first()
  const box = widget.getByRole("combobox", { name: "Where to?" })
  // West Bay, written into the link itself — the backend follows nothing for this one.
  await box.fill("https://www.google.com/maps/place/Zzqx+Test+Tower/@25.3208,51.5312,17z/data=!8m2!3d25.3208!4d51.5312")
  await expect(box).toHaveValue("Zzqx Test Tower", { timeout: 15_000 })
  const slot = qatarSlot(48)
  await widget.locator('input[type="date"]').first().fill(slot.date)
  await widget.locator('input[type="time"]').first().fill(slot.time)
  await widget.getByRole("button", { name: /See prices/ }).click()
  await expect(page).toHaveURL(/\/results\?.*lat=25\.3208/)
  await expect(page.getByText(/Sedan/).first()).toBeVisible()
})

test("R11 · a map link outside Qatar is refused in words", async ({ page }) => {
  await page.goto("/en-qa")
  await page.getByRole("combobox", { name: "Where to?" }).fill("https://www.google.com/maps?q=48.8584,2.2945")
  await expect(page.getByText("That link points outside Qatar.")).toBeVisible({ timeout: 15_000 })
})

test("R12 · the 'paste Google Maps link here' box under the search sets the destination", async ({ page }) => {
  await page.goto("/en-qa")
  const widget = page.locator("form").first()
  // Visible from the start, with an "or" between it and the search field.
  const paste = widget.getByPlaceholder("Paste Google Maps link here")
  await expect(paste).toBeVisible()
  await expect(widget.getByText("or", { exact: true })).toBeVisible()
  // Something that is not a link is said to be so, not searched for.
  await paste.fill("the pearl")
  await expect(widget.getByText(/That is not a Google Maps link/)).toBeVisible()
  await paste.fill("https://www.google.com/maps/place/Zzqx+Paste+Tower/@25.3208,51.5312,17z/data=!8m2!3d25.3208!4d51.5312")
  await expect(widget.getByRole("combobox", { name: "Where to?" })).toHaveValue("Zzqx Paste Tower", { timeout: 15_000 })
  await expect(paste).toHaveValue("")
  await expectNoSidewaysScroll(page)
  await expectAccessible(page)
  const slot = qatarSlot(48)
  await widget.locator('input[type="date"]').first().fill(slot.date)
  await widget.locator('input[type="time"]').first().fill(slot.time)
  await widget.getByRole("button", { name: /See prices/ }).click()
  await expect(page).toHaveURL(/\/results\?.*lat=25\.3208/)
})

test("R6 · a tampered results URL with no trip goes back to the search, not a broken page", async ({ page }) => {
  await page.goto("/en-qa/results?direction=arrival")
  await expect(page).toHaveURL(/\/en-qa$/)
})
