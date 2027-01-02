// Integration tests for the static studio. Use a virtual IndexedDB in memory
// and drive uploads through the same API adapter used by the React interface.
import "fake-indexeddb/auto"
import { base } from "./engine-test-runtime.mjs"
import "./test-typescript.mjs"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { strict as assert } from "node:assert"
import { setTimeout as delay } from "node:timers/promises"
import { test } from "node:test"
const NativeChannel = globalThis.BroadcastChannel
globalThis.BroadcastChannel = class extends NativeChannel {
  constructor(name) {
    super(name)
    this.unref()
  }
}
// Start from a populated version-1 workspace. The ledger upgrade must leave every
// project and its existing files and readings in place.
const { openDB } = await import("idb")
const old = await openDB("twinspace-studio", 1, {
  upgrade(db) {
    db.createObjectStore("projects", { keyPath: "id" })
    db.createObjectStore("files")
    db.createObjectStore("readings")
  },
})
await old.add("projects", { id: "legacy", name: "Existing works", status: "cancelled" })
await old.add("files", { images: [] }, "legacy")
await old.add("readings", { old: { connected: false, history: [{ time: 1, value: 3 }] } }, "legacy")
old.close()
const { api, upload } = await import("../src/api.ts")
const { asset, picture } = await import("../src/types.ts")
const { glbExport, plyExport } = await import("../src/exports.ts")

const { createArchive, readArchive } = await import("../src/backup/format.ts")
const { verifyGLB } = await import("../src/backup/geometry.ts")
test("a version-1 workspace retains projects and readings when the shift store is introduced", async () => {
  assert.equal((await api.get("legacy")).name, "Existing works")
  assert.equal((await api.sensors("legacy")).old.history[0].value, 3)
  assert.deepEqual((await api.shifts("legacy")).items, [])
  await api.remove("legacy")
})
async function roundTrip(original) {
  const sensors = await api.sensors(original.id)
  const ledger = await api.shifts(original.id)
  const archive = await createArchive(original, sensors, ledger.items)
  const backup = new File([archive], "backup.twinspace")
  const copy = await api.restore(backup)
  assert.notEqual(copy.id, original.id)
  assert.equal(copy.status, "ready")
  assert.equal(copy.revision, 0)
  assert.equal(copy.role, undefined)
  assert.deepEqual(copy.studio, original.studio)
  assert.deepEqual(copy.result, original.result)
  assert.deepEqual(copy.photos, original.photos)
  assert.deepEqual(await api.sensors(copy.id), sensors)
  assert.deepEqual(await api.shifts(copy.id), ledger)
  const bytes = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer())
  for (const name of ["model.glb", "cloud.ply"]) {
    const data = await bytes(asset(copy, name))
    assert(data.equals(await bytes(asset(original, name))))
    if (name === "model.glb") {
      const old = data.readUInt32LE(12)
      const doc = JSON.parse(data.subarray(20, 20 + old))
      doc.images[0].uri = "https://invalid.example/unsafe.jpg"
      const payload = Buffer.from(JSON.stringify(doc))
      const size = Math.ceil(payload.length / 4) * 4
      const glb = Buffer.concat([
        data.subarray(0, 20),
        payload,
        Buffer.alloc(size - payload.length, 32),
        data.subarray(20 + old),
      ])
      glb.writeUInt32LE(size, 12)
      glb.writeUInt32LE(glb.length, 8)
      await assert.rejects(
        verifyGLB(new Blob([glb]), { ...copy.result, size: glb.length }),
        /self-contained/,
      )
    }
  }
  for (const photo of original.photos)
    assert(
      (await bytes(picture(copy, photo.id, true))).equals(
        await bytes(picture(original, photo.id, true)),
      ),
    )
  await api.remove(copy.id)
  const corrupt = new Uint8Array(await archive.arrayBuffer())
  corrupt[corrupt.length - 1] ^= 1
  await assert.rejects(api.restore(new File([corrupt], "bad.twinspace")), /integrity/)
  await assert.rejects(readArchive(archive.slice(0, -1)), /complete/)
  await assert.rejects(createArchive({ ...original, role: "viewer" }, sensors), /owner/)
  assert.equal((await api.workspace()).projects.length, 1)
}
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
    asset: {
      tag: "AHU-04",
      system: "HVAC",
      owner: "Mechanical team",
      zone: "Line B",
      criticality: "high",
      orders: [
        {
          id: "repair",
          title: "Replace belt",
          priority: "high",
          status: "closed",
          due: "2026-02-01",
          created: 1000,
          finished: 2000,
          result: "repaired",
          resolution: "Belt replaced",
          assignee: "Facilities",
          interval: 20,
        },
      ],
    },
    staleMinutes: 15,
    label: "Pump",
    body: "",
    state: "sensor",
    unit: "°C",
    low: null,
    high: null,
  }
  const edited = await api.edit(twin, {
    name: "Factory wing",
    studio: {
      ...twin.studio,
      marks: [pin],
      scale: 2.125,
      rooms: [
        {
          id: "floor",
          name: "Workshop",
          use: "Workshop",
          width: 7,
          depth: 6,
          source: 0,
          jpeg: null,
          panorama: false,
        },
      ],
    },
  })
  await assert.rejects(api.edit(twin, { name: "Outdated" }), (e) => e.status === 409)
  const { reviewReadings } = await import("../src/operations/telemetry.ts")
  const plan = reviewReadings(
    edited,
    {},
    "Tag,Observation UTC,Value,Unit\nAHU-04,2022-05-16T01:00:00Z,14,°C",
  )
  assert.equal(plan.added, 1)
  assert.equal((await api.importReadings(edited.id, plan.batch)).imported, 1)
  await assert.rejects(api.importReadings(edited.id, plan.batch), /New readings/)
  await assert.rejects(api.importReadings(edited.id, { ...plan.batch, revision: 0 }), /changed/)
  assert.equal((await api.sensors(edited.id)).pump.history[0].source, "import")
  await assert.rejects(
    api.edit(edited, { studio: { ...edited.studio, marks: [{ ...pin, unit: "°F" }] } }),
    /new sensor/,
  )
  await api.record(twin.id, pin.id, 17)
  assert.equal((await api.sensors(twin.id)).pump.history.at(-1).value, 17)
  const end = Date.now() - 300000
  const input = {
    id: "shift1",
    revision: edited.revision,
    line: "Bay 1",
    fromTeam: "Night",
    toTeam: "Day",
    notes: "Review HVAC",
    start: end - 28800000,
    end,
    utcOffset: 330,
    production: null,
  }
  const pair = await Promise.all([api.handover(twin.id, input), api.handover(twin.id, input)])
  assert.deepEqual(pair[0], pair[1])
  assert.equal(pair[0].snapshot.stations, 1)
  await assert.rejects(api.handover(twin.id, { ...input, id: "same", line: "  bAy   1" }), /overlap/)
  await assert.rejects(api.handover(twin.id, { ...input, id: "old", revision: 0 }), /changed/)
  const received = await api.receiveShift(twin.id, input.id, "Day lead")
  assert.equal(received.receipt.name, "Day lead")
  await assert.rejects(api.receiveShift(twin.id, input.id, "Another"), /already/)
  assert.deepEqual(await api.shifts(twin.id), { before: null, items: [received], total: 1, version: 2 })

  assert.equal((await api.workspace()).projects[0].name, edited.name)
  await inspect(edited)
  await roundTrip(edited)
  const rebuild = await prepare(0)
  rebuild.set("source", twin.id)
  rebuild.set("retain", "[0]")
  const copy = await start(rebuild)
  assert.notEqual(twin.id, copy.id)
  assert.equal((await api.job(copy.id, "cancel")).status, "cancelled")
  assert.equal((await api.job(copy.id, "retry")).status, "queued")
  await api.remove(copy.id)
  await api.remove(twin.id)
  await assert.rejects(api.shifts(twin.id), /no longer/)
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
    await roundTrip(twin)
    await api.remove(twin.id)
  },
)
