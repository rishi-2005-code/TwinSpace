import { defineConfig } from "@playwright/test"
import { existsSync } from "node:fs"
import { resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const executable =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
  (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined)
const baseURL = process.env.TWINSPACE_TEST_URL || "http://127.0.0.1:8766"
const python = process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python"

export default defineConfig({
  testDir: "tests",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    launchOptions: { executablePath: executable, args: ["--enable-unsafe-swiftshader"] },
    viewport: { width: 1380, height: 860 },
    screenshot: "only-on-failure",
  },
  webServer: process.env.TWINSPACE_TEST_URL
    ? undefined
    : {
        command: python + " -m scripts.test_server",
        cwd: root,
        url: baseURL + "/api/health",
        timeout: 25_000,
        reuseExistingServer: false,
      },
})
