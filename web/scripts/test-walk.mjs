import { strict as assert } from "node:assert"
import { test } from "node:test"
import "./test-typescript.mjs"
const { suggestedRooms, newRoom, revise, validateRooms } = await import("../src/walk/rooms.ts")

test("room edits preserve identity, respect capture boundaries and leave saved layouts intact", () => {
  const rooms = suggestedRooms({ category: "Industrial" })
  const home = suggestedRooms({ category: "Residential" })
  for (const example of [rooms, home]) validateRooms(example, 0)
  const office = { ...rooms[0], name: "  Accounts  ", use: "Office", source: 1 }
  const changed = revise(rooms, office, 2)
  assert.equal(changed[0].name, "Accounts")
  assert.equal(changed[0].id, rooms[0].id)
  assert.notEqual(rooms[0].name, "Accounts")
  assert.equal(revise(rooms, newRoom("Bedroom"), 0).length, rooms.length + 1)
  for (const bad of [
    { name: "" },
    { width: 0 },
    { depth: Infinity },
    { source: 2 },
    { source: -1 },
    { use: "Unknown" },
    { jpeg: "https://invalid" },
    { source: null, panorama: true },
  ])
    assert.throws(() => revise(rooms, { ...office, ...bad }, 2))
  assert.throws(() => validateRooms([...rooms, rooms[0]], 0))
  assert.throws(() =>
    validateRooms(
      Array.from({ length: 25 }, () => newRoom()),
      0,
    ),
  )
})
const { floorPlan, arrival, currentRoom, inside, local, start } = await import("../src/walk/plan.ts")
test("asymmetric floor plans keep every doorway connected to the same lobby", () => {
  const rooms = Array.from({ length: 23 }, (_, i) => ({
    ...newRoom(),
    width: 5 + (i % 7),
    depth: 5 + (i % 10),
  }))
  const plan = floorPlan(rooms)
  assert.equal(currentRoom(plan, start), null)
  for (const s of plan.suites) {
    assert.equal(currentRoom(plan, arrival(s))?.room.id, s.room.id)
    const door = local(s, 0, s.room.depth / 2)
    assert(Math.hypot(door.x - s.door.x, door.z - s.door.z) < 1e-8)
    for (let i = 0; i <= 20; i++) {
      const p = { x: ((s.door.x - s.sign) * i) / 20, z: s.z }
      assert(!plan.walls.some((w) => inside(w, p, 0.3)))
    }
  }
})
const { spawn, step, slide, boom, idle } = await import("../src/walk/motion.ts")
test("controlled walking reaches both sides, slides at corners and cannot run through a partition", () => {
  const plan = floorPlan(suggestedRooms({ category: "Industrial" }))
  for (const room of plan.suites) {
    const body = spawn({ x: 0, z: room.z, yaw: arrival(room).yaw })
    const tick = (input, n) => {
      for (let i = 0; i < n; i++)
        step(body, { ...idle(), ...input }, 1 / 30, (p, d) => slide(p, d, plan.walls))
    }
    tick({ forward: 1 }, 50)
    assert.equal(currentRoom(plan, body), room)
    tick({ forward: 1, jog: true }, 180)
    assert(inside(room, body, -0.3))
    tick({ forward: 1, side: 1, jog: true }, 120)
    assert(inside(room, body, -0.3))
  }
  const wall = [{ x: 0, z: 1, w: 3, d: 0.2 }]
  assert(Math.abs(boom({ x: 0, z: 0 }, { x: 0, z: 1 }, 3, wall) - 0.8) < 1e-8)
  assert.equal(boom({ x: 0, z: 0 }, { x: 1, z: 0 }, 3, wall), 3)
})
test("locomotion stays independent of frame rate and caps a suspended tab's time step", () => {
  const simulate = (fps, side = 0) => {
    const b = spawn(start)
    for (let i = 0; i < fps * 2; i++)
      step(b, { ...idle(), forward: 1, side }, 1 / fps, (p, d) => slide(p, d, []))
    return Math.hypot(b.x - start.x, b.z - start.z)
  }
  assert(Math.abs(simulate(144) - simulate(15)) < 0.02)
  assert(Math.abs(simulate(60) - simulate(60, 1)) < 1e-5)
  const b = spawn(start)
  step(b, { ...idle(), forward: 1, jog: true }, 60, (p, d) => slide(p, d, []))
  assert(Math.abs(b.z - start.z) < 0.41)
})
test("repeated geometry shares allocations and releases its WebGL resources exactly once", async () => {
  const { Parts } = await import("../src/walk/pieces.ts")
  const { Group } = await import("three")
  const group = new Group(),
    parts = new Parts()
  const block = () => parts.box(group, 0, 1, 0, 1, 0.75, 1, "#725641", 0.03)
  const a = block(),
    b = block()
  assert.equal(a.geometry, b.geometry)
  assert.equal(a.material, b.material)
  let disposed = 0
  a.material.addEventListener("dispose", () => disposed++)
  a.geometry.addEventListener("dispose", () => disposed++)
  parts.dispose()
  parts.dispose()
  assert.equal(disposed, 2)
})

test("the articulated gait solves ankle contact with fixed-length limbs at walk and jog speeds", async () => {
  const { thigh, shin, ankle, hipHeight, gait, approachAngle } = await import("../src/walk/gait.ts")
  for (const pace of [0, 0.5, 1, 1.35]) {
    for (let i = 0; i < 90; i++) {
      const phase = (i * 2 * Math.PI) / 90
      const { hip, knee, foot, back, lift } = gait(phase, pace)
      const y = hipHeight(phase, pace) - Math.cos(hip) * thigh - Math.cos(hip + knee) * shin
      const z = -Math.sin(hip) * thigh - Math.sin(hip + knee) * shin
      assert(Math.abs(y - ankle - lift) < 0.002)
      assert(Math.abs(z - back) < 0.002)
      assert(knee <= 0 && Number.isFinite(foot))
      if (!lift) assert(Math.abs(hip + knee + foot) < 1e-8)
    }
  }
  assert(Math.abs(approachAngle(3.13, -3.13, 1 / 60) - 3.13) < 0.01)
})
test("each avatar fits the doorway and stays grounded through an entire stride", async () => {
  const { character, uniforms } = await import("../src/walk/character.ts")
  const { Parts } = await import("../src/walk/pieces.ts")
  const { Group, Box3 } = await import("three")
  const parts = new Parts()
  for (const uniform of Object.keys(uniforms)) {
    const actor = character(parts, new Group(), uniform)
    for (let i = 0; i < 32; i++) {
      actor.pose({ ...spawn(start), pace: 1, stride: (i * Math.PI) / 16, vz: -1 }, 1 / 30)
      const bounds = new Box3().setFromObject(actor.root, true)
      assert(bounds.min.y > -0.012 && bounds.min.y < 0.015)
      assert(bounds.max.y > 1.63 && bounds.max.y < 1.9)
      assert(bounds.max.x - bounds.min.x < 1.2)
    }
  }
  parts.dispose()
})

test("flooring, signage and glazing generate real, reusable texture maps offline", async () => {
  const { Parts } = await import("../src/walk/pieces.ts")
  const { sign, floor } = await import("../src/walk/surfaces.ts")
  const { glazing, skyline } = await import("../src/walk/daylight.ts")
  const { createCanvas } = await import("@napi-rs/canvas")
  const { Group } = await import("three")
  const parts = new Parts(),
    group = new Group()
  parts.canvas = createCanvas
  glazing(parts, group, 4, 2.3)
  const map = skyline(parts).map
  assert.equal(map.image.width, 1280)
  const sheet = floor(parts, group, 0, 0, 8, 8, "oak")
  assert.equal(sheet.material.map.image.width, 1024)
  assert.equal(sign(parts, "Lobby"), sign(parts, "Lobby"))
  assert.equal(parts.textures.size, 3)
  assert(group.children.length > 10)
  parts.dispose()
})

test("teaching rooms preserve wall and furniture clearance across size changes", async () => {
  const { furnishings } = await import("../src/walk/rooms.ts")
  const { furniture } = await import("../src/walk/furnish.ts")
  const academic = furnishings.slice(furnishings.indexOf("Classroom"), furnishings.indexOf("Empty"))
  for (const width of [5, 5.62, 5.63, 6.4, 7.2, 9.8, 10.5, 14])
    for (const depth of [5, 6.4, 6.62, 7.54, 8.9, 12.8, 13.2, 14]) {
      for (const s of floorPlan(academic.map((use) => ({ ...newRoom(use), width, depth }))).suites) {
        const items = furniture(s).map((i) => i.bounds)
        const where = [s.room.use, width, depth].join(" ")
        for (const [i, o] of items.entries()) {
          assert(Math.abs(s.z - o.z) + o.d / 2 < s.d / 2 - 0.08, where)
          assert(Math.abs(s.x - o.x) + o.w / 2 < s.w / 2 - 0.08, where)
          assert(Math.abs(s.z - o.z) - o.d / 2 > 0.29, where)
          for (const other of items.slice(0, i)) {
            assert(
              Math.abs(other.z - o.z) >= (other.d + o.d) / 2 ||
                Math.abs(other.x - o.x) >= (other.w + o.w) / 2,
              where,
            )
          }
        }
      }
    }
})

test("all furnished rooms have an unobstructed entrance and an unbroken route to the window", async () => {
  const { furnishings } = await import("../src/walk/rooms.ts")
  const { furniture } = await import("../src/walk/furnish.ts")
  for (const width of [5, 6.4, 14])
    for (const depth of [5, 7.2, 10.4, 14]) {
      const plan = floorPlan(
        furnishings.flatMap((use) => [1, -1].map(() => ({ ...newRoom(use), width, depth }))),
      )
      for (const s of plan.suites) {
        const obstacles = furniture(s).map((f) => f.bounds)
        for (const ob of obstacles) {
          assert(Math.abs(s.x - ob.x) + ob.w / 2 < s.w / 2 - 0.08)
          assert(Math.abs(s.z - ob.z) + ob.d / 2 < s.d / 2 - 0.08)
        }
        const body = spawn({ x: 0, z: s.z, yaw: arrival(s).yaw })
        const walls = [...plan.walls, ...obstacles]
        for (let i = 0; i < 90; i++)
          step(body, { ...idle(), forward: 1, jog: true }, 1 / 20, (p, d) => slide(p, d, walls))
        assert.equal(currentRoom(plan, body), s)
        assert(Math.abs(s.x - body.x) > s.w / 2 - 0.4, s.room.use + " has an obstruction")
        assert(Math.abs(body.z - s.z) < 1e-5, [s.room.use, width, depth].join(" "))
      }
    }
})

test("interior photo processing respects the byte limit and retains the panorama aspect ratio", async () => {
  const { prepareRoomPhoto, encodeRoomPhoto, canSurround, proportions, roomPhoto } =
    await import("../src/walk/images.ts")
  const { createCanvas } = await import("@napi-rs/canvas")
  const image = createCanvas(2600, 1300),
    ctx = image.getContext("2d")
  const data = ctx.createImageData(2600, 1300)
  let state = 72
  for (let i = 0; i < data.data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    data.data[i] = i % 4 === 3 ? 255 : state >>> 24
  }
  ctx.putImageData(data, 0, 0)
  const canvas = createCanvas(10, 10)
  const jpeg = encodeRoomPhoto(image, 2600, 1300, canvas)
  assert(jpeg.startsWith("/9j/") && jpeg.length <= 600000)
  const room = { ...newRoom(), jpeg, panorama: true }
  validateRooms([room], 0)
  assert(canSurround(proportions({}, room)))
  assert(roomPhoto({}, room).startsWith("data:image/jpeg;base64,/9j/"))
  assert(
    !canSurround(proportions({ photos: [{ width: 1200, height: 900 }] }, { ...newRoom(), source: 0 })),
  )
  assert.throws(() => encodeRoomPhoto(image, 50, 100, canvas))
  assert.throws(() => encodeRoomPhoto(image, 16384, 16384, canvas))
  await assert.rejects(() => prepareRoomPhoto({ type: "image/svg+xml", size: 500 }))
})

test("walkthrough builds only nearby interiors and opens the correct pocket doors", async () => {
  const { interiors } = await import("../src/walk/interiors.ts")
  const { Parts } = await import("../src/walk/pieces.ts")
  const { Group, Mesh } = await import("three")
  const { createCanvas } = await import("@napi-rs/canvas")
  const parts = new Parts(),
    root = new Group()
  parts.canvas = createCanvas
  const plan = floorPlan(suggestedRooms({ category: "Industrial" }))
  const level = interiors(parts, root, plan, { name: "Northline Works" }, () => {})
  level.update(start)
  const before = root.children.length
  const sides = root.children[1].children.filter((c) => c instanceof Group)
  const separation = () => Math.abs(sides[0].position.x - sides[1].position.x)
  assert(separation() < 1)
  level.update(plan.suites[0].door)
  assert(separation() > 2.45)
  assert(root.children.length > before)
  assert(root.children.length < before + plan.suites.length)
  for (const s of plan.suites) {
    level.update(arrival(s))
    assert(!level.obstacles.some((b) => inside(b, arrival(s), 0.27)))
  }
  assert.equal(root.children.length, before + plan.suites.length)
  level.update(start)
  let total = 0,
    visible = 0
  root.traverse((obj) => {
    if (obj instanceof Mesh) total++
  })
  root.traverseVisible((obj) => {
    if (obj instanceof Mesh) visible++
  })
  assert(visible < total * 0.6)
  assert(separation() < 1)
  level.dispose()
  parts.dispose()
})

test("instanced room fittings retain their world transformations and release instance buffers", async () => {
  const { Group, Box3, InstancedMesh } = await import("three")
  const { Parts } = await import("../src/walk/pieces.ts")
  const p = new Parts(),
    level = new Group(),
    g = p.group(level, -3.4, 0, -6.2)
  g.rotation.y = Math.PI / 2
  for (let i = 0; i < 20; i++) p.box(p.group(g, -i * 0.11, 0, 1.7), 0, 1.1, 0, 0.04, 2, 0.11, "#48775d")
  const before = new Box3().setFromObject(g)
  p.batch(g)
  const batch = g.children.find((c) => c instanceof InstancedMesh)
  assert.equal(batch.count, 20)
  const after = new Box3().setFromObject(g)
  assert(before.min.distanceTo(after.min) < 1e-5 && before.max.distanceTo(after.max) < 1e-5)
  let released = 0
  batch.addEventListener("dispose", () => {
    released++
  })
  p.dispose()
  p.dispose()
  assert.equal(released, 1)
})

test("metric scan contacts climb steps, block full walls and keep original mesh buffers intact", async () => {
  const { contact } = await import("../src/walk/contact.ts")
  const T = await import("three")
  const world = new T.Group()
  world.scale.setScalar(2)
  const wall = new T.Mesh(new T.BoxGeometry(3, 1.5, 0.1))
  wall.position.set(0, 0.75, -1.5)
  world.add(wall)
  const front = Array.from(wall.geometry.index.array)
  const stepSurface = new T.Mesh(new T.BoxGeometry(3, 0.1, 0.72).toNonIndexed())
  stepSurface.position.set(0, 0.05, -0.47)
  world.add(stepSurface)
  const tests = contact(world)
  const b = spawn({ x: 0, z: 1, yaw: 0 })
  let top = 0
  for (let i = 0; i < 180; i++) {
    step(b, { ...idle(), forward: 1, jog: true }, 1 / 30, tests.walk)
    top = Math.max(top, b.y)
  }
  assert(Math.abs(top - 0.2) < 1e-4)
  assert(b.z > -2.68 && b.z < -2.66)
  assert(Math.abs(b.y) < 1e-6)
  const hit = tests.hit(new T.Vector3(0, 1.62, 2), new T.Vector3(0, 0, -1), 10)
  assert(Math.abs(hit.distance - 4.9) < 1e-4)
  assert.deepEqual(Array.from(wall.geometry.index.array), front)
  tests.dispose()
  world.traverse((m) => {
    if (m instanceof T.Mesh) {
      m.geometry.dispose()
      m.material.dispose()
    }
  })
})

test("scan walking uses calibrated metres and aligns eye position with each recovered camera", async () => {
  const { metrics, scan } = await import("../src/walk/scan.ts")
  const T = await import("three")
  const { Parts } = await import("../src/walk/pieces.ts")
  const { createCanvas } = await import("@napi-rs/canvas")
  const twin = {
    category: "Industrial",
    studio: { scale: 2, marks: [] },
    result: {
      bounds: [
        [-1, -1, -1],
        [1, 1, 1],
      ],
    },
  }
  const m = metrics(twin)
  assert.deepEqual([...m.size], [4, 4, 4])
  const pos = m.location({ position: [0.5, 0, 0.5], direction: [-1, 0, 0] })
  assert(Math.abs(pos.y + 1.62 - 2) < 1e-6 && pos.yaw === Math.PI / 2)
  const parts = new Parts(),
    source = new T.Group()
  parts.canvas = createCanvas
  const cube = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.MeshBasicMaterial())
  cube.material.clippingPlanes = [new T.Plane()]
  let released = 0
  cube.geometry.addEventListener("dispose", () => released++)
  cube.material.addEventListener("dispose", () => released++)
  source.add(cube)
  const level = scan(parts, new T.Group(), source, twin)
  const hit = level.hit(new T.Vector3(0, 1.2, 6), new T.Vector3(0, 0, -1), 10)
  assert(Math.abs(hit.distance - 4) < 1e-5)
  const test = spawn({ x: 0, z: 4, yaw: 0 })
  for (let i = 0; i < 60; i++) step(test, { ...idle(), forward: 1 }, 0.05, level.move(false))
  assert(Math.abs(test.z - 2.235) < 0.001)
  for (let i = 0; i < 20; i++) step(test, { ...idle(), forward: 1, rise: 1 }, 0.05, level.move(true))
  assert(test.z < 1 && test.y > 1.8)
  level.dispose()
  parts.dispose()
  assert.equal(released, 0)
  assert.equal(cube.material.clippingPlanes.length, 1)
  cube.geometry.dispose()
  cube.material.dispose()
})

test("CPU interior rendering clips the floor at eye level and shows rotated canvas photos over solid walls", async () => {
  const { Raster } = await import("../src/walk/raster.ts")
  const T = await import("three")
  const { createCanvas } = await import("@napi-rs/canvas")
  const { Parts } = await import("../src/walk/pieces.ts")
  const { painted, panel } = await import("../src/walk/surfaces.ts")
  const p = new Parts(),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(72, 1, 0.05, 40)
  p.canvas = createCanvas
  const floor = panel(p, scene, 0, -1, 0, 20, 20, new T.MeshBasicMaterial({ color: 0x449900 }))
  floor.rotation.x = -Math.PI / 2
  p.box(scene, 0, 0, -6, 8, 3, 0.2, "#362313", 0.06)
  const mat = painted(p, "test", 8, 8, (c) => {
    c.fillStyle = "#ff0000"
    c.fillRect(0, 0, 8, 4)
    c.fillStyle = "#0000ff"
    c.fillRect(0, 4, 8, 4)
  })
  panel(p, scene, 0, 0, -2, 2, 1.8, mat)
  const canvas = createCanvas(100, 100)
  const raster = new Raster(canvas, createCanvas)
  raster.size(100, 100)
  raster.render(scene, camera)
  const color = (x, y) => Array.from(canvas.getContext("2d").getImageData(x, y, 1, 1).data)
  assert.deepEqual(color(51, 31), [255, 0, 0, 255])
  assert.deepEqual(color(51, 66), [0, 0, 255, 255])
  for (const x of [4, 23, 58, 93]) assert.deepEqual(color(x, 95), [68, 153, 0, 255])
  camera.position.z = -1.99
  camera.rotation.x = -1.48
  raster.render(scene, camera)
  assert.deepEqual(color(55, 61), [68, 153, 0, 255])
  floor.material.dispose()
  p.dispose()
  raster.dispose()
})

test("follow camera retracts against walls, restores its distance smoothly and looks from eye level on demand", async () => {
  const { cameraRig } = await import("../src/walk/camera.ts")
  const { PerspectiveCamera, Vector3 } = await import("three")
  const camera = new PerspectiveCamera()
  const frame = cameraRig(camera),
    p = spawn({ x: 0, z: 0, yaw: 0, pitch: 0 })
  const behind = [{ x: 0, z: 1.4, w: 2, d: 0.18 }]
  assert(frame(p, "third", 1 / 30, true, [], null, true).showBody)
  assert(camera.position.z > 2.8)
  assert(!frame(p, "third", 1 / 30, false, behind, null, true).showBody)
  assert(camera.position.z < 1.1)
  assert(frame(p, "third", 1 / 30, false, [], null, true).moving)
  for (let i = 0; i < 60; i++) frame(p, "third", 1 / 30, false, [], null, true)
  assert(camera.position.z > 2.8)
  p.yaw = Math.PI / 2
  assert(!frame(p, "first", 1 / 30, true, [], null, false).showBody)
  assert(Math.abs(camera.position.y - 1.62) < 1e-6)
  assert(camera.getWorldDirection(new Vector3()).x < -0.99)
  for (const pitch of [-0.72, -1.35, 0.8, 1.32]) {
    p.pitch = pitch
    frame(p, "third", 1 / 30, true, [], null, false)
    assert(camera.position.y > 0.1 && camera.position.y < 2.5)
  }
})

test("guided routes reach every room continuously through doorways and around furnishings", async () => {
  const { pathTo, guide } = await import("../src/walk/route.ts")
  const { furniture } = await import("../src/walk/furnish.ts")
  for (const category of ["Residential", "Industrial"]) {
    const rooms = suggestedRooms({ category }),
      plan = floorPlan(rooms)
    const solids = [...plan.walls, ...plan.suites.flatMap((s) => furniture(s).map((f) => f.bounds))]
    const b = spawn(start)
    assert.deepEqual(pathTo(plan, solids, b, { x: 100, z: 100 }), [])
    for (const s of plan.suites) {
      const goal = arrival(s)
      const path = pathTo(plan, solids, b, goal)
      assert(path.length > 0)
      const next = guide(path, goal.yaw)
      let done = false
      for (let i = 0; i < 900; i++) {
        const dt = 0.067,
          frame = next(b, dt, true)
        assert(!frame.blocked)
        if (frame.done) {
          done = true
          break
        }
        step(b, frame.input, dt, (p, d) => slide(p, d, solids))
      }
      assert(done)
      assert.equal(currentRoom(plan, b), s)
      assert(Math.hypot(b.x - goal.x, b.z - goal.z) < 0.3)
      assert(Math.cos(b.yaw - goal.yaw) > 0.99)
    }
  }
})

test("the same walk session resumes independent scan and floor plan positions after multiple switches", async () => {
  const { WalkScene } = await import("../src/walk/scene.ts")
  const { Parts } = await import("../src/walk/pieces.ts")
  const { createCanvas } = await import("@napi-rs/canvas")
  const T = await import("three")
  const p = new Parts(),
    src = new T.Group()
  p.canvas = createCanvas
  const building = new T.Mesh(new T.BoxGeometry(2, 2, 2), new T.MeshBasicMaterial())
  src.add(building)
  const twin = {
    name: "Walk test",
    category: "Commercial",
    studio: { scale: 2, marks: [] },
    result: {
      bounds: [
        [-1, -1, -1],
        [1, 1, 1],
      ],
    },
  }
  const plan = floorPlan(suggestedRooms(twin))
  const session = new WalkScene(
    twin,
    plan,
    () => src,
    () => {},
    p,
  )
  const setup = {
    realm: "rooms",
    camera: "third",
    uniform: "studio",
    free: false,
    steady: false,
    jog: false,
  }
  session.resize(900, 600)
  const frame = (settings = {}, input = {}) =>
    session.advance({ ...setup, ...settings }, { ...idle(), ...input }, 1 / 30, false)
  const initial = frame()
  assert(!initial.eye && initial.z === start.z)
  assert(session.route(plan.suites[2].room.id))
  assert(frame().guided)
  assert(!frame({}, { forward: 1 }).guided)
  session.jump({ room: plan.suites[0].room.id })
  const indoor = frame()
  assert.equal(indoor.id, plan.suites[0].room.id)
  const model = frame({ realm: "scan", uniform: "field" })
  for (let i = 0; i < 40; i++) frame({ realm: "scan" }, { forward: 1 })
  const outside = frame({ realm: "scan" })
  assert(outside.z < model.z - 2)
  assert(Math.abs(frame().x - indoor.x) < 0.01)
  assert(Math.abs(frame({ realm: "scan" }).z - outside.z) < 0.1)
  session.jump({ outside: true })
  assert.equal(frame({ realm: "scan" }).z, model.z)
  session.jump({ pose: { position: [0, 0, 1.8], direction: [0, 0, -1] } })
  assert(frame({ realm: "scan", camera: "first", free: true }).eye)
  assert(Math.abs(session.camera.position.y - 2) < 1e-6)
  const measureFrame = (elapsed, count) => {
    session.jump({ outside: true })
    const motion = { ...idle(), forward: 1 }
    const s = { ...setup, realm: "scan", free: true }
    const initial = session.advance(s, idle(), 0, false).z
    let last = initial
    for (let i = 0; i < count; i++) last = session.advance(s, motion, elapsed, false).z
    return initial - last
  }
  const normal = measureFrame(0.05, 6)
  assert(normal > 0.4)
  assert(Math.abs(measureFrame(0.3, 1) - normal) < 1e-5)
  assert(Math.abs(measureFrame(5, 1) - normal) < 1e-5)
  session.dispose()
  building.geometry.dispose()
  building.material.dispose()
})

test("panoramas look into each compass quadrant, wrap the seam and retain both poles", async () => {
  const { surround, level } = await import("../src/walk/panorama.ts")
  const input = { width: 360, height: 180, data: new Uint8ClampedArray(360 * 180 * 4) }
  for (let i = 0; i < 360 * 180; i++) {
    input.data[4 * i] = Math.round((i % 360) / 2)
    input.data[4 * i + 1] = Math.floor(i / 360)
  }
  function center(yaw, pitch = 0) {
    const image = { width: 5, height: 3, data: new Uint8ClampedArray(5 * 3 * 4) }
    surround(input, image, { ...level(), yaw, pitch })
    return Array.from(image.data.slice(28, 30))
  }
  for (const turn of [-1, 0, 1, 2, 5]) {
    const angle = turn * 2 * Math.PI
    assert.deepEqual(center(angle), [90, 90])
    assert.deepEqual(center(angle + Math.PI / 2), [135, 90])
    assert.deepEqual(center(angle - Math.PI / 2), [45, 90])
    assert.deepEqual(center(angle + Math.PI), [90, 90])
  }
  assert.equal(center(0, Math.PI / 2)[1], 0)
  assert.equal(center(0, -Math.PI / 2)[1], 179)
})
