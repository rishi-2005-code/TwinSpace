// Run the bundled worker in Node 24 without a server or public network.
// Native canvas and worker_threads supply the image and Worker APIs. The
// reconstruction code, ONNX weights, COLMAP and matcher are production files.
import { createCanvas, loadImage } from "@napi-rs/canvas"
import { readFileSync } from "node:fs"
import { readFile, readdir } from "node:fs/promises"
import { registerHooks } from "node:module"
import { resolve, join } from "node:path"
import { pathToFileURL } from "node:url"
import { parentPort, workerData, Worker as Thread } from "node:worker_threads"

export const base = resolve(import.meta.dirname, "../site-dist")
const origin = "https://twinspace.test"
const workerName = (await readdir(join(base, "assets"))).find((name) => /^worker-.*\.js$/.test(name))
if (!workerName) throw new Error("Build the on-device edition with npm run build:browser first.")
const entry = origin + "/assets/" + workerName

registerHooks({
  resolve(id, context, next) {
    if (id === entry) return { url: entry, shortCircuit: true }
    if (id.startsWith("/engine/")) return { url: pathToFileURL(base + id).href, shortCircuit: true }
    return next(id, context)
  },
  load(url, context, next) {
    if (url === entry)
      return {
        format: "module",
        source: readFileSync(join(base, "assets", workerName)),
        shortCircuit: true,
      }
    return next(url, context)
  },
})

globalThis.self = globalThis
globalThis.location = new URL(entry)
globalThis.OffscreenCanvas = class {
  constructor(width, height) {
    const canvas = createCanvas(width, height)
    canvas.convertToBlob = async ({ type, quality }) => {
      const data = await canvas.encode("jpeg", Math.round(quality * 100))
      return new Blob([data], { type })
    }
    return canvas
  }
}
globalThis.createImageBitmap = async (blob) => {
  const image = await loadImage(Buffer.from(await blob.arrayBuffer()))
  image.close = () => {}
  return image
}
const nativeFetch = globalThis.fetch
globalThis.fetch = async (resource) => {
  const url = new URL(resource, entry)
  if (url.protocol === "blob:") return nativeFetch(resource)
  const file = url.protocol === "file:" ? url : new URL(pathToFileURL(base + url.pathname))
  if (
    !file.href.startsWith(pathToFileURL(base + "/").href) ||
    !(url.protocol === "file:" || url.origin === origin)
  )
    throw new Error("Unrecognized resource " + url.href)
  const data = await readFile(file)
  return new Response(data, {
    headers: {
      "Content-Type": url.pathname.endsWith(".wasm") ? "application/wasm" : "application/octet-stream",
    },
  })
}
globalThis.Worker = class {
  constructor(url) {
    this.thread = new Thread(new URL(import.meta.url), {
      workerData: { url: url.pathname.endsWith("/worker.ts") ? entry : url.href },
    })
    this.thread.on("message", (data) => this.onmessage({ data }))
    this.thread.on("error", (err) => this.onerror(err))
  }
  postMessage(...args) {
    this.thread.postMessage(...args)
  }
  terminate() {
    return this.thread.terminate()
  }
}
if (parentPort) {
  self.postMessage = (message, transfer) => parentPort.postMessage(message, transfer)
  await import(workerData.url)
  parentPort.on("message", (data) => self.onmessage({ data }))
}
