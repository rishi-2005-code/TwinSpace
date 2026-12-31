import { test, expect } from "@playwright/test"
import { button, ready } from "./helpers"

// This test exercises the same HTTP, CPU reconstruction and 3D rendering path
// as a real user. It deliberately does not stub progress or model output.
test("build a complete orbit of the factory, revisit a camera and rebuild a copy", async ({ page }) => {
  test.setTimeout(600_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto("/")
  await ready(page)
  const screenshot = async (name: string) => {
    if (process.env.TWINSPACE_CAPTURE_DIR) {
      await page.mouse.move(5, 5)
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({
        path: process.env.TWINSPACE_CAPTURE_DIR + "/" + name + ".png",
        animations: "disabled",
      })
    }
  }
  await screenshot("workspace")
  await button(page, "Studio guide").click()
  await page.getByRole("button", { name: /Try a practice build/ }).click()
  await expect(page.locator(".uploadThumb")).toHaveCount(24)
  await screenshot("input")
  await button(page, "Build twin").click()
  await expect(page.getByText("Building your twin")).toBeVisible()
  await page.locator(".project").filter({ hasText: "Solstice House" }).click()
  await ready(page)
  await page.locator(".project").filter({ hasText: "Northline scan" }).click()
  await expect(
    page.locator(".photoStatus").or(page.locator(".buildCard h2").filter({ hasText: "Build failed" })),
  ).toBeVisible({ timeout: 490_000 })
  await expect(page.locator(".photoStatus")).toContainText(/24 photos.*2[0-4] aligned/)
  await ready(page)
  await expect(page.locator(".toast")).toHaveCount(0)
  await screenshot("reconstruction")
  await button(page, "Twin details").click()
  await expect(page.getByText("Multi-view")).toBeVisible()
  await expect(page.getByText("Reprojection error")).toBeVisible()
  await button(page, "Close panel").click()
  await page.locator(".photoStatus").click()
  await expect(page.locator(".photoGrid img")).toHaveCount(24)
  await page.locator(".photoGrid button").first().click()
  await button(page, "Next photo").click()
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Photo 2 of 24")
  await button(page, "View from here").click()
  await button(page, "Fit model (F)").click()
  await button(page, "Layers").click()
  await page.getByRole("switch", { name: "Camera positions" }).click()
  await button(page, "Close panel").click()
  const wait = page.waitForResponse((r) => r.url().endsWith("/cloud.ply"))
  await button(page, "Point Cloud").click()
  expect((await wait).ok()).toBeTruthy()
  await ready(page)
  await button(page, "Options for Northline scan").click()
  await button(page, "Add photos & rebuild").click()
  await expect(page.locator(".uploadThumb")).toHaveCount(24)
  await button(page, "Remove photo 24").click()
  await button(page, "Build twin").click()
  await button(page, "Cancel build").click()
  await expect(page.getByText("Build cancelled", { exact: true })).toBeVisible()
  await button(page, "Retry").click()
  await button(page, "Cancel build").click()
  await button(page, "Delete project").click()
  await page.getByRole("dialog").getByRole("button", { name: "Delete twin" }).click()
  await ready(page)
  await expect(page.locator(".headerProject")).toHaveText("Northline scan")
  await expect(page.locator(".photoStatus")).toContainText("24 photos")
  expect(errors).toEqual([])
})
