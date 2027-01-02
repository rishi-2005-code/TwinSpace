import "fake-indexeddb/auto"
import { strict as assert } from "node:assert"
import { test } from "node:test"
import { readFileSync, statSync } from "node:fs"
import { createCanvas, loadImage } from "@napi-rs/canvas"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import "./test-typescript.mjs"
// Tests exercise export code, not a cross-tab session.
globalThis.BroadcastChannel = undefined
const { glbExport, plyExport, metadata } = await import("../src/exports.ts")
const { ifc } = await import("../src/operations/ifc.ts")
const { dxf, report } = await import("../src/operations/reports.ts")
const { caption, stamp } = await import("../src/viewer/snapshot.ts")
const { PLYLoader } = await import("three/addons/loaders/PLYLoader.js")
const { examples } = await import("../src/samples.ts")
const { campuses, campusFor, campusNote } = await import("../src/campuses.ts")
const { scan } = await import("../src/walk/scan.ts")
const { guide } = await import("../src/walk/route.ts")
const { visit, nearby } = await import("../src/walk/campus.ts")
const { step, idle } = await import("../src/walk/motion.ts")
const { Parts } = await import("../src/walk/pieces.ts")
const { destination, bookmark, campusLink } = await import("../src/viewer/links.ts")
const { WalkScene } = await import("../src/walk/scene.ts")
const { floorPlan } = await import("../src/walk/plan.ts")
const { validateRooms } = await import("../src/walk/rooms.ts")

// Decode the actual bundled GLBs and texture data in Node, including the
// collision mesh and its triangle order. Do not substitute proxy buildings.
globalThis.self = globalThis
globalThis.createImageBitmap = async (blob) => loadImage(new Uint8Array(await blob.arrayBuffer()))

for (const c of campuses) {
  const twin = examples.find((t) => t.id === c.id)
  const asset = (name) => new URL("../public/samples/" + c.id + "/" + name, import.meta.url)
  test(c.name + " only links to public landmarks and supported interiors", () => {
    assert.equal(destination("#" + c.id + "/walk").visit.stop, c.stops[0])
    const origin = "https://name:password@twin.example/studio/?secret=test#old"
    for (const stop of c.stops) {
      for (const inside of [false, true]) {
        if (inside && !stop.room) {
          assert.throws(() => campusLink(origin, c, stop, true))
          assert(!destination("#" + c.id + "/room/" + stop.key).visit)
          continue
        }
        const href = campusLink(origin, c, stop, inside)
        assert(href.startsWith("https://twin.example/studio/#" + c.id + "/"))
        assert.deepEqual(destination(new URL(href).hash), {
          project: c.id,
          view: "",
          visit: { stop, inside },
        })
      }
    }
    for (const bad of [
      "#foundry/walk",
      "#" + c.id + "/room",
      "#" + c.id + "/room/unlisted",
      "#" + c.id + "/walk/../elsewhere",
      "#" + c.id + "/walk/hostel?data=1",
    ])
      assert.equal(destination(bad).visit, undefined)
  })
  test(c.name + " has working bookmarks, reference links and estimated dimensions", async () => {
    assert.equal(campusFor(twin), c)
    assert.equal(campusFor({ ...twin, sample: false }), undefined)
    assert.match(twin.result.note, /estimated/)
    assert.equal(twin.result.cameras.length, 0)
    assert.equal(twin.photos.length, 0)
    assert.equal(twin.result.mode, "example")
    validateRooms(twin.studio.rooms, 0)
    assert.equal(twin.studio.rooms.length, c.stops.filter((s) => s.room).length)
    assert.equal(twin.studio.views.length, c.stops.length)
    assert.equal(new Set(c.stops.map((s) => s.key)).size, c.stops.length)
    assert.ok(c.references.length >= 3)
    for (const [, url] of c.references) assert.match(url, /^https:\/\/(www\.)?rgipt\.ac\.in\//)
    for (const room of twin.studio.rooms) {
      if (!["Auditorium", "Classroom"].includes(room.use))
        assert.ok(statSync(asset("window-" + room.id + ".webp")).size > 1024)
    }
    for (const v of twin.studio.views) {
      const url = new URL(bookmark("https://example.test/", c.id, v.id))
      assert.deepEqual(destination(url.hash), { project: c.id, view: v.id })
      assert.ok(v.camera.position.every(Number.isFinite))
    }
    for (const name of ["cover.webp", "mini.webp", "plan.webp", "cloud.ply"])
      assert.ok(statSync(asset(name)).size > 1024)
  })
  test(c.name + " makes the estimated geometry and references explicit in exports", async () => {
    const file = (name) => Uint8Array.from(readFileSync(asset(name))).buffer
    const twinData = metadata(twin)
    assert.equal(twinData.accuracy, campusNote)
    assert.equal(twinData.publicReferences.length, c.references.length)
    assert(dxf(twin).includes(campusNote))
    const html = report(twin, {})
    assert(html.includes(campusNote))
    assert(!html.includes("Photographic geometry"))
    const geometry = file("model.glb")
    const bim = await (await ifc(twin, geometry)).text()
    assert(bim.includes(campusNote))
    assert(!bim.includes("Captured surface"))
    const exportBytes = await glbExport(geometry, twin).arrayBuffer()
    const document = await new GLTFLoader().parseAsync(exportBytes, "")
    const node = document.parser.json.nodes[0]
    assert.equal(node.extras.twinspace.accuracy, campusNote)
    assert.deepEqual(node.extras.twinspace.publicReferences, twinData.publicReferences)
    assert.deepEqual(node.scale, Array(3).fill(twin.studio.scale))
    const box = new T.Box3().setFromObject(document.scene)
    assert(Math.abs(box.max.x - twin.result.bounds[1][0] * twin.studio.scale) < 0.0001)
    const ply = await plyExport(file("cloud.ply"), twin).arrayBuffer()
    assert(new TextDecoder().decode(ply.slice(0, 512)).includes("comment " + campusNote))
    const cloud = new PLYLoader().parse(ply)
    assert.equal(cloud.getAttribute("position").count, twin.result.points)
    cloud.computeBoundingBox()
    assert(Math.abs(cloud.boundingBox.max.x - box.max.x) < 0.1)
    cloud.dispose()
    for (const room of [false, true]) {
      const label = caption(twin, room)
      assert(label.includes(c.name))
      assert(label.includes(room ? "Estimated interior" : "Estimated layout"))
      for (const w of [320, 1344]) {
        const canvas = createCanvas(w, 720),
          ctx = canvas.getContext("2d")
        stamp(ctx, label)
        assert(ctx.getImageData(0, 640, w, 80).data.some((v) => v > 0))
        assert(!ctx.getImageData(0, 0, w, 640).data.some((v) => v > 0))
      }
    }
    assert.equal(caption({ ...twin, sample: false }, false), null)
  })
  test(c.name + " routes to each landmark from every other landmark and enters every room", async () => {
    const bytes = readFileSync(asset("model.glb"))
    const gltf = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      "",
    )
    assert.match(gltf.parser.json.nodes[0].extras.accuracy, /Estimated/)
    assert.equal(bytes.byteLength, twin.result.size)
    const parts = new Parts()
    parts.canvas = createCanvas
    const level = scan(parts, new T.Group(), gltf.scene, twin)
    const move = level.move(false)
    for (const start of c.stops)
      for (const stop of c.stops) {
        if (start === stop) continue
        const name = start.key + " to " + stop.key
        const body = visit(twin, start, true)
        const { path, destination } = level.route(body, stop)
        assert.ok(path.length, name)
        const act = guide(path, destination.yaw, destination.pitch)
        let complete = false
        for (let i = 0; i < 2400; i++) {
          const nav = act(body, 0.05, true)
          assert.equal(nav.blocked, false, name)
          if (nav.done) {
            complete = true
            break
          }
          step(body, nav.input, 0.05, move)
        }
        assert(complete, name)
        assert(Math.hypot(body.x - destination.x, body.z - destination.z) < 0.27, name)
        if (stop.room) assert.equal(nearby(twin, body)?.key, stop.key, name)
      }
    level.dispose()
    parts.dispose()
    const p = new Parts()
    p.canvas = createCanvas
    const session = new WalkScene(
      twin,
      floorPlan(twin.studio.rooms),
      () => gltf.scene,
      () => {},
      p,
    )
    session.resize(900, 600)
    const frame = (realm) =>
      session.advance(
        { realm, camera: "third", uniform: "studio", free: false, steady: true, jog: false },
        idle(),
        0.016,
        false,
      )
    const start = frame("scan")
    assert(Math.abs(start.z - c.stops[0].from[1]) < 0.01)
    for (const stop of c.stops) {
      if (!stop.room) continue
      session.jump({ stop, approach: true })
      const entry = frame("scan")
      assert.equal(nearby(twin, entry)?.key, stop.key)
      session.jump({ room: stop.key })
      assert.equal(frame("rooms").id, stop.key)
      const back = frame("scan")
      assert.equal(back.x, entry.x)
      assert.equal(back.z, entry.z)
    }
    session.dispose()
    gltf.scene.traverse((mesh) => {
      if (mesh.isMesh) {
        mesh.geometry.dispose()
        mesh.material.map?.dispose()
        mesh.material.dispose()
      }
    })
  })
}
