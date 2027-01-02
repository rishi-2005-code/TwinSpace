import { strict as assert } from "node:assert"
import { test } from "node:test"
import "./test-typescript.mjs"
const { oee, noLosses, seal, acknowledge, shiftError, percentage, equipmentSnapshot } =
  await import("../src/operations/shifts.ts")
const { shiftHistory } = await import("../src/backup/schema.ts")
const { examples, exampleSensors } = await import("../src/samples.ts")
const { siteStations } = await import("../src/operations/site.ts")
const site = examples.find((t) => t.id === "foundry")
const time = Date.now()
const production = {
  planned: 400,
  losses: { ...noLosses, breakdown: 30, setup: 10 },
  cycle: 45,
  total: 400,
  rejected: 20,
}
const input = {
  id: "s1",
  revision: 0,
  line: "Packaging",
  fromTeam: "Alpha",
  toTeam: "Bravo",
  notes: "Review readings",
  start: time - 8 * 3600000,
  end: time,
  utcOffset: 330,
  production,
}

test("OEE uses productive seconds and planned minutes, with explicit missing denominators", () => {
  const result = oee([production])
  assert.equal(result.availability, 0.9)
  assert.equal(result.performance, 5 / 6)
  assert.equal(result.quality, 0.95)
  assert.equal(result.overall, 0.7125)
  assert.equal(result.good, 380)
  assert.equal(result.down, 40)
  assert.equal(percentage(oee([]).overall), "—")
  const stopped = { ...production, planned: 40, total: 0, rejected: 0 }
  assert.equal(shiftError({ ...input, production: stopped }), "")
  assert.equal(oee([stopped]).availability, 0)
  assert.equal(oee([stopped]).performance, null)
  assert.equal(oee([stopped]).quality, null)
  assert.equal(oee([stopped]).overall, 0)
  assert(shiftError({ ...input, production: { ...stopped, total: 1 } }))
})
test("a product mix weights yield by ideal seconds and never averages shift percentages", () => {
  const b = { planned: 60, losses: noLosses, cycle: 12, total: 220, rejected: 0 }
  const stats = oee([production, b])
  assert.equal(stats.minutes, 460)
  assert.equal(stats.stops.breakdown, 30)
  assert.equal(stats.overall, (380 * 45 + 220 * 12) / (460 * 60))
  assert(Math.abs(stats.overall - stats.availability * stats.performance * stats.quality) < 1e-12)
  assert.notEqual(stats.overall, (oee([production]).overall + oee([b]).overall) / 2)
})
test("impossible shift and line inputs are rejected prior to storage", () => {
  for (const bad of [
    { start: time },
    { end: time + 1 },
    { start: time - 86400001 },
    { fromTeam: " " },
    { notes: "" },
    { utcOffset: 980 },
  ])
    assert(shiftError({ ...input, ...bad }, time))
  for (const bad of [
    { planned: 0 },
    { planned: 481 },
    { total: 481 },
    { total: 1.1 },
    { cycle: 0 },
    { cycle: Infinity },
    { cycle: NaN },
    { rejected: 401 },
    { losses: { ...noLosses, other: -10 } },
    { losses: { ...noLosses, quality: 401 } },
  ])
    assert(shiftError({ ...input, production: { ...production, ...bad } }, time))
})
test("a saved receipt and snapshot survive changes to equipment, telemetry and form state", () => {
  const twin = structuredClone(site)
  const draft = structuredClone(input)
  const data = exampleSensors(time)
  const sealed = seal(twin, data, draft, 1, time)
  assert.equal(sealed.snapshot.stations, 6)
  assert.equal(sealed.snapshot.findings, 1)
  assert.equal(sealed.snapshot.alarms, 1)
  assert.equal(sealed.snapshot.gaps, 1)
  const receipt = acknowledge(sealed, "Lead", time + 10)
  twin.studio.marks = []
  draft.notes = ""
  data.foundry5.history.at(-1).value = -2
  assert.equal(receipt.input.notes, input.notes)
  assert.equal(receipt.snapshot.items[0].tag, "AHU-01")
  assert(receipt.snapshot.items[0].reading.value > 27)
  assert.equal(sealed.receipt, null)
  assert.equal(acknowledge(receipt, "Lead"), receipt)
  assert.throws(() => acknowledge(receipt, "Other"))
  assert.deepEqual(shiftHistory([receipt]), [receipt])
  assert.deepEqual(shiftHistory(undefined), [])
  for (const bad of [
    { sequence: 3 },
    { time: time - 1 },
    { snapshot: { ...receipt.snapshot, flagged: 0 } },
    { receipt: { ...receipt.receipt, time: time - 1 } },
    { input: { ...input, id: "__proto__" } },
  ])
    assert.throws(() => shiftHistory([{ ...receipt, ...bad }]))
  assert.throws(() =>
    shiftHistory([receipt, { ...receipt, sequence: 2, input: { ...input, id: "s2" } }]),
  )
})
test("large handovers disclose every flag count and carry 24 prioritized locations", () => {
  const twin = structuredClone(site)
  twin.studio.marks = Array.from({ length: 80 }, (_, n) => ({
    ...twin.studio.marks[2],
    state: "check",
    asset: null,
    id: "c" + n,
  }))
  const snap = equipmentSnapshot(siteStations(twin, {}))
  assert.equal(snap.items.length, 24)
  assert.equal(snap.flagged, 80)
  assert.equal(snap.stations, 80)
})
