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
