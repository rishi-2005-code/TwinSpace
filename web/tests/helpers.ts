import { expect, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

export const fixture = (n: number) =>
  resolve(
    import.meta.dirname,
    "../public/samples/foundry/practice/" + String(n).padStart(2, "0") + ".jpg",
  )
export const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
export async function ready(page: Page) {
  await expect(button(page, "Save snapshot")).toBeEnabled({ timeout: 35_000 })
  await expect(page.locator(".loadingModel")).toHaveCount(0)
}
export async function pick(page: Page, x: number, y: number) {
  const rect = await page.locator("canvas.world").boundingBox()
  if (!rect) throw new Error("Viewer is missing")
  await page.mouse.click(rect.x + x * rect.width, rect.y + y * rect.height)
}
export async function download(page: Page, format: "GLB" | "PLY" | "JSON" | "PNG") {
  await button(page, "Export").click()
  const dialog = page.getByRole("dialog")
  await dialog.locator(".optionLine").filter({ hasText: format }).click()
  const wait = page.waitForEvent("download")
  await button(page, "Download " + format).click()
  const file = await wait
  expect(file.suggestedFilename().endsWith("." + format.toLowerCase())).toBeTruthy()
  const bytes = await readFile(await file.path())
  await expect(dialog).not.toBeVisible()
  return bytes
}
