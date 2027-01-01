// Integration tests for the static studio. Use a virtual IndexedDB in memory
// and drive uploads through the same API adapter used by the React interface.
import "fake-indexeddb/auto"
import { base } from "./engine-test-runtime.mjs"
import { registerHooks, stripTypeScriptTypes } from "node:module"
import { readFileSync } from "node:fs"
import { readFile } from "node:fs/promises"
import { join, extname } from "node:path"
import { resolve as resolvePath } from "node:path"
import { pathToFileURL } from "node:url"
import { strict as assert } from "node:assert"
import { setTimeout as delay } from "node:timers/promises"
import { test } from "node:test"
const src = pathToFileURL(resolvePath(import.meta.dirname, "../src") + "/").href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(src) && id.startsWith(".") && !extname(id)) id += ".ts"
    return next(id, context)
  },
  load(url, context, next) {
    if (!url.startsWith(src) || !url.endsWith(".ts")) return next(url, context)
    const source = readFileSync(new URL(url), "utf8").replaceAll("import.meta.env.MODE", '"browser"')
    return {
      format: "module",
      source: stripTypeScriptTypes(source, { mode: "transform" }),
      shortCircuit: true,
    }
  },
})
const NativeChannel = globalThis.BroadcastChannel
globalThis.BroadcastChannel = class extends NativeChannel {
  constructor(name) {
    super(name)
    this.unref()
  }
}
const { api, upload } = await import("../src/api.ts")
const { asset, picture } = await import("../src/types.ts")
const { glbExport, plyExport } = await import("../src/exports.ts")
const prepare = async (n) => {
  const form = new FormData()
  form.set("name", "Test factory")
  form.set("category", "Industrial")
  for (let i = 0; i < n; i++) {
    const name = String(i + 1).padStart(2, "0") + ".jpg"
    const bytes = await readFile(join(base, "samples/foundry/practice", name))
    form.append("photos", new File([bytes], name, { type: "image/jpeg" }))
  }
  return form
}
const start = (form) => upload(form, () => {}, new AbortController().signal)
async function ready(id) {
  const deadline = performance.now() + 600000
  let current = await api.get(id)
  while (["queued", "processing"].includes(current.status) && performance.now() < deadline) {
    await delay(150)
    current = await api.get(id)
  }
  assert.equal(current.status, "ready", current.error ?? current.stage)
  return current
}
async function inspect(twin) {
  const { result } = twin
  assert(result.points > 2000 && result.faces > 2000)
  assert(result.bounds.flat().every(Number.isFinite))
  assert(Math.abs(Math.max(...result.bounds[1]) - 5) < 1e-4)
  const cloud = await (await fetch(asset(twin, "cloud.ply"))).arrayBuffer()
  const glb = await (await fetch(asset(twin, "model.glb"))).arrayBuffer()
  assert.equal(glb.byteLength, result.size)
  assert.equal(new DataView(glb).getUint32(8, true), glb.byteLength)
  const header = new TextDecoder().decode(cloud.slice(0, 250))
  assert(header.includes("element vertex " + result.points + "\n"))
  assert.equal(cloud.byteLength, header.indexOf("end_header\n") + 11 + 15 * result.points)
  const copy = { ...twin, studio: { ...twin.studio, scale: 2.125 } }
  const bytes = await glbExport(glb, copy).arrayBuffer()
  const view = new DataView(bytes)
  assert.equal(view.getUint32(0, true), 0x46546c67)
  assert.equal(view.getUint32(8, true), bytes.byteLength)
  const doc = JSON.parse(new TextDecoder().decode(bytes.slice(20, 20 + view.getUint32(12, true))))
  assert.deepEqual(doc.nodes[0].scale, [2.125, 2.125, 2.125])
  assert.equal(doc.nodes[0].extras.twinspace.name, twin.name)
  assert(doc.images.length >= (result.mode === "multi" ? 2 : 1))
  assert.equal(
    doc.meshes[0].primitives.reduce((n, p) => n + doc.accessors[p.indices].count, 0),
    result.faces * 3,
  )
  assert.equal(plyExport(cloud, copy).size, cloud.byteLength)
  console.log(
    result.mode,
    result.registered,
    "registered,",
    result.faces,
    "faces,",
    result.seconds,
    "seconds",
  )
}
test("a guest can build, reopen, calibrate, record a reading, export, rebuild and delete", async () => {
  assert.equal((await api.workspace()).projects.length, 0)
  const form = await prepare(1)
  form.append("photos", form.get("photos"))
  const initial = await start(form)
  assert.equal(initial.photos.length, 1)
  assert((await fetch(picture(initial, 0, true))).ok)
  const twin = await ready(initial.id)
  assert.equal(twin.result.mode, "depth")
  assert.equal(twin.result.registered, 0)
  assert.match(twin.result.note, /visible surface/)
  const pin = {
    kind: "pin",
    a: [1, 2, 3],
    id: "pump",
    label: "Pump",
    body: "",
    state: "sensor",
    unit: "°C",
    low: null,
    high: null,
  }
  const edited = await api.edit(twin, {
    name: "Factory wing",
    studio: { ...twin.studio, marks: [pin], scale: 2.125 },
  })
  await assert.rejects(api.edit(twin, { name: "Outdated" }), (e) => e.status === 409)
  await api.record(twin.id, pin.id, 17)
  assert.equal((await api.sensors(twin.id)).pump.history[0].value, 17)
  assert.equal((await api.workspace()).projects[0].name, edited.name)
  await inspect(edited)
  const rebuild = await prepare(0)
  rebuild.set("source", twin.id)
  rebuild.set("retain", "[0]")
  const copy = await start(rebuild)
  assert.notEqual(twin.id, copy.id)
  assert.equal((await api.job(copy.id, "cancel")).status, "cancelled")
  assert.equal((await api.job(copy.id, "retry")).status, "queued")
  await api.remove(copy.id)
  await api.remove(twin.id)
  await assert.rejects(api.get(twin.id), (e) => e.status === 404)
  assert.equal((await api.workspace()).projects.length, 0)
})
test("invalid and aborted uploads leave no project", async () => {
  const invalid = await prepare(0)
  invalid.append("photos", new File(["bad"], "invalid.png", { type: "image/png" }))
  await assert.rejects(start(invalid), /could not read/)
  await assert.rejects(
    upload(await prepare(1), () => {}, AbortSignal.abort()),
    /Cancelled/,
  )
  assert.equal((await api.workspace()).projects.length, 0)
})
test(
  "the complete 24-photo orbit produces a textured multi-view model",
  { skip: !process.argv.includes("--full") },
  async () => {
    const twin = await ready((await start(await prepare(24))).id)
    assert.equal(twin.result.mode, "multi")
    assert(twin.result.registered >= 20)
    assert(twin.result.tracks > 200 && twin.result.error < 3)
    await inspect(twin)
    await api.remove(twin.id)
  },
)
