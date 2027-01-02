import { strict as assert } from "node:assert"
import { test } from "node:test"
import { readFileSync, statSync } from "node:fs"
import { createCanvas, loadImage } from "@napi-rs/canvas"
import * as T from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import "./test-typescript.mjs"
const { examples } = await import("../src/samples.ts")
const { campuses, campusFor } = await import("../src/campuses.ts")
const { scan } = await import("../src/walk/scan.ts")
const { guide } = await import("../src/walk/route.ts")
const { visit, nearby } = await import("../src/walk/campus.ts")
const { step, idle } = await import("../src/walk/motion.ts")
const { Parts } = await import("../src/walk/pieces.ts")
const { destination, bookmark } = await import("../src/viewer/links.ts")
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
