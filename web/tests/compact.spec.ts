import { test, expect } from "@playwright/test"
import { button, fixture, ready } from "./helpers"
import { existsSync } from "node:fs"

const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined)

test.use({
  viewport: { width: 375, height: 760 },
  isMobile: true,
  hasTouch: true,
  launchOptions: { executablePath, args: ["--disable-webgl"] },
})
test("capture, photo order, invalid input and navigation work without WebGL", async ({ page }) => {
  await page.goto("/")
  await ready(page)
  await expect(page.locator(".fallback")).toHaveText("CPU view")
  await button(page, "Upload photos").tap()
  const dialog = page.getByRole("dialog")
  await expect(dialog.getByText("Take photo", { exact: true })).toBeVisible()
  const input = page.getByLabel("Choose more photos")
  await input.setInputFiles({
    name: "photo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("no image"),
  })
  await expect(dialog.getByRole("alert")).toContainText("Choose still images")
  await input.setInputFiles([fixture(1), fixture(2), fixture(3)])
  await input.setInputFiles([fixture(1)])
  await expect(dialog.getByRole("alert")).toContainText("Duplicate")
  await expect(page.locator(".uploadThumb")).toHaveCount(3)
  const last = await page.locator(".uploadThumb img").last().getAttribute("src")
  await button(page, "Make photo 3 first").tap()
  await expect(page.locator(".uploadThumb img").first()).toHaveAttribute("src", last!)
  await button(page, "Remove photo 1").tap()
  await expect(dialog.getByText("Photos (2)")).toBeVisible()
  await button(page, "Clear all").tap()
  await expect(button(page, "Build twin")).toBeDisabled()
  await button(page, "Cancel").tap()
  await button(page, "Open projects").tap()
  await page.locator(".project").filter({ hasText: "Solstice House" }).tap()
  await ready(page)
  await expect(page.locator(".mobileProject")).toContainText("Solstice House")
  await button(page, "Point Cloud").tap()
  await ready(page)
  await button(page, "Twin details").tap()
  await expect(page.getByText("Designed example")).toBeVisible()
  await button(page, "Close panel").tap()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
