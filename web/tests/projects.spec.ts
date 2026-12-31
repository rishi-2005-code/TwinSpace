import { expect, test } from "@playwright/test"
import { randomUUID } from "node:crypto"
import { button, download, fixture, pick, ready } from "./helpers"

test("single photo, calibration, connected sensor, exports, guest transfer and removal", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(200_000)
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto("/")
  await ready(page)
  const chooser = page.waitForEvent("filechooser")
  await button(page, "Upload photos").click()
  await (await chooser).setFiles(fixture(1))
  const form = page.getByRole("dialog")
  await form.getByLabel("Twin name").fill("Tank hall")
  await form.getByLabel("Space type").selectOption("Industrial")
  await expect(form.getByText(/A single photo estimates/)).toBeVisible()
  await button(page, "Build twin").click()
  await expect(page.getByText("Building your twin")).toBeVisible()
  await expect(page.getByText(/Estimated visible surface/)).toBeVisible({ timeout: 100_000 })
  await ready(page)
  const path = page.url()
  const id = new URL(path).hash.slice(1)
  expect(id.length).toBeGreaterThan(12)
  await button(page, "Twin details").click()
  await expect(page.getByText("Depth estimate", { exact: true })).toBeVisible()
  await button(page, "Set model scale").click()
  await pick(page, 0.43, 0.53)
  await expect(page.getByText(/Pick the second point/)).toBeVisible()
  await pick(page, 0.57, 0.53)
  await form.getByLabel("Known length in metres").fill("8")
  await button(page, "Set scale").click()
  await expect(page.locator(".lengthChip")).toHaveText("8.00 m")

  await page.keyboard.press("p")
  await pick(page, 0.46, 0.42)
  await form.getByLabel("Pin name").fill("Supply air")
  await form.getByLabel("Type").selectOption("sensor")
  await form.getByLabel("Unit").fill("°C")
  await form.getByLabel("High threshold").fill("25")
  await button(page, "Save pin").click()
  await form.getByLabel("New reading").fill("22")
  await button(page, "Record").click()
  await expect(form.getByText("22 °C")).toBeVisible()
  await button(page, "Create write key").click()
  const command = await form.locator(".keyBlock code").innerText()
  const endpoint = command.match(/POST "([^"]+)"/)?.[1]
  const token = command.match(/Bearer ([^"]+)/)?.[1]
  expect(endpoint).toContain("/api/ingest/" + id)
  expect(token).toBeTruthy()
  const device = await browser.newContext({ baseURL })
  await expect
    .poll(
      async () => {
        const response = await device.request.post(endpoint!, {
          headers: { Authorization: "Bearer " + token },
          data: { value: 26 },
        })
        return response.status()
      },
      { intervals: [1000, 1200] },
    )
    .toBe(201)
  await expect(form.getByText(/Outside the range/)).toBeVisible()
  await form.locator("footer .secondary").click()
  await expect(page.getByRole("button", { name: "Supply air" })).toHaveClass(/warn/)

  const json = JSON.parse((await download(page, "JSON")).toString())
  expect(json.studio.marks).toHaveLength(2)
  expect(json.units).toBe("metres")
  expect(JSON.stringify(json)).not.toContain(token!)
  const glb = await download(page, "GLB")
  expect(glb.toString("ascii", 0, 4)).toBe("glTF")
  expect(glb.readUInt32LE(8)).toBe(glb.length)
  const node = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12))).nodes[0]
  expect(node.scale).toEqual(Array(3).fill(json.metresPerModelUnit))
  expect(node.extras.twinspace.studio.marks[1].label).toBe("Supply air")
  const ply = await download(page, "PLY")
  const header = ply.indexOf("end_header\n") + 11
  expect(header).toBeGreaterThan(11)
  expect(ply.length - header).toBe(json.result.points * 15)
  const original = await (
    await page.request.get("/api/projects/" + id + "/files/output/cloud.ply")
  ).body()
  expect(ply.readFloatLE(header)).toBeCloseTo(original.readFloatLE(header) * json.metresPerModelUnit, 4)
  const png = await download(page, "PNG")
  expect(png.toString("ascii", 1, 4)).toBe("PNG")
  expect(png.length).toBeGreaterThan(30_000)

  const username = "tester-" + randomUUID().slice(0, 10)
  const password = randomUUID()
  await page.getByRole("button", { name: /Guest workspace/ }).click()
  await form.getByLabel("Username").fill(username)
  await form.getByLabel("Password").fill(password)
  await form.locator("form").getByRole("button", { name: "Create account" }).click()
  await expect(page.getByText(username)).toBeVisible()
  const tablet = await device.newPage()
  await tablet.goto("/")
  await ready(tablet)
  await expect(tablet.getByText("Tank hall")).toHaveCount(0)
  expect((await device.request.get("/api/projects/" + id)).status()).toBe(404)
  await tablet.getByRole("button", { name: /Guest workspace/ }).click()
  await button(tablet, "Sign in").click()
  await tablet.getByLabel("Username").fill(username)
  await tablet.getByLabel("Password").fill(password)
  await tablet.locator("dialog form").getByRole("button", { name: "Sign in" }).click()
  await expect(tablet.locator(".headerProject")).toHaveText("Tank hall")
  await ready(tablet)
  await expect(tablet.locator(".lengthChip")).toHaveText("8.00 m")
  await expect(button(tablet, "Supply air")).toHaveClass(/warn/)
  await tablet.getByRole("button", { name: new RegExp(username) }).click()
  await button(tablet, "Sign out").click()
  await expect(tablet.getByText("Tank hall")).toHaveCount(0)
  await device.close()

  await button(page, "Options for Tank hall").click()
  await button(page, "Edit project").click()
  await form.getByLabel("Twin name").fill("Bay 7")
  await button(page, "Save changes").click()
  await expect(page.locator(".headerProject")).toHaveText("Bay 7")
  await button(page, "Options for Bay 7").click()
  await button(page, "Delete twin").click()
  await form.getByRole("button", { name: "Delete twin" }).click()
  await expect(button(page, "Options for Bay 7")).not.toBeVisible()
  expect((await page.request.get("/api/projects/" + id)).status()).toBe(404)
  expect(errors).toEqual([])
})
