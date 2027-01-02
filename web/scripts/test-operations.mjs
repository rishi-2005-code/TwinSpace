import { strict as assert } from "node:assert"
import { test } from "node:test"
import "./test-typescript.mjs"
const { polygon, dimensions } = await import("../src/operations/geometry.ts")
const { newAsset, newOrder, orderChange, isoDay, addDays, validateAsset, summary, condition } =
  await import("../src/operations/records.ts")
const { coverage, photoConcern } = await import("../src/operations/coverage.ts")
const { report, csv, dxf, tables } = await import("../src/operations/reports.ts")
const { projectData, histories } = await import("../src/backup/schema.ts")
const pump = {
  id: "hvac",
  kind: "pin",
  a: [1, 2, 3],
  label: "Fan 4",
  body: "Inspect near roof",
  unit: "°C",
  state: "sensor",
  low: 5,
  high: 22,
  staleMinutes: 10,
  asset: { ...newAsset(), tag: "AHU-1", owner: "Facilities" },
}
const area = {
  id: "zone",
  kind: "area",
  label: "Loading dock",
  a: [0, 0, 0],
  points: [
    [2, 0, 0],
    [2, 0, 3],
    [0, 0, 3],
  ],
}
const line = { id: "length", kind: "distance", label: "Span", a: [1, 2, 3], b: [4, 5, 6] }
const model = {
  name: "Plant 1",
  category: "Industrial",
  revision: 2,
  studio: { marks: [pump, line, area], scale: 0.5, unit: "m" },
  photos: Array.from({ length: 5 }, (_, id) => ({ id, width: 640, height: 480 })),
  result: {
    mode: "multi",
    bounds: [
      [-5, -2, -4],
      [5, 2, 4],
    ],
    faces: 450,
    points: 400,
    registered: 4,
    tracks: 351,
    error: 0.38,
    seconds: 12,
    size: 104000,
    note: null,
    cameras: [
      [10, 0, 0],
      [0, 0, -10],
      [-10, 0, 0],
      [0, 0, 10],
    ].map((position, id) => ({
      id,
      position,
      direction: [0, 0, -1],
      up: [0, 1, 0],
      fov: 70,
      aspect: 4 / 3,
    })),
  },
}
test("polygon measurements use the tilted 3D plane and reject invalid outlines", () => {
  const xy = [
    [0, 0, 0],
    [4, 0, 0],
    [4, 3, 0],
    [0, 3, 0],
  ]
  const m = polygon(xy)
  assert.equal(m.area, 12)
  assert.equal(m.perimeter, 14)
  assert.equal(m.error, "")
  assert.equal(polygon([...xy].reverse()).area, 12)
  assert.equal(
    polygon([
      [0, 0, 0],
      [1, 0, 0],
      [1, 3, 4],
      [0, 3, 4],
    ]).area,
    5,
  )
  assert.equal(
    polygon([
      [0, 0, 0],
      [4, 0, 0],
      [4, 3, 0],
      [2, 1, 0],
      [0, 3, 0],
    ]).area,
    8,
  )
  assert(
    polygon([
      [0, 0, 0],
      [4, 0, 0],
      [4, 3, 2],
      [0, 3, 0],
    ]).uneven,
  )
  assert.match(
    polygon([
      [0, 0, 0],
      [3, 0, 2],
      [0, 0, 2],
      [1, 0, 0],
    ]).error,
    /crosses/,
  )
  assert(polygon(xy.slice(0, 2)).error)
  assert(polygon([...xy, xy[0]]).error)
  assert.equal(dimensions(m.area, model.studio, 2), "3.00 m²")
  assert.equal(dimensions(m.area, { scale: 0.3048, unit: "ft" }, 2), "12.00 ft²")
  assert.equal(dimensions(m.area, { scale: null, unit: "ft" }, 2), "12.00 units²")
})
test("maintenance scheduling follows calendar days and preserves closed records", () => {
  const s = model.studio
  assert.throws(() => validateAsset({ ...pump.asset, tag: "ahu-1" }, s, "other"), /already used/)
  assert.throws(() => validateAsset({ ...pump.asset, tag: "=SUM()" }, s, "other"), /tag/)
  const next = {
    ...newOrder(pump),
    created: 10,
    title: " Replace belt ",
    due: "2001-01-01",
    interval: 30,
  }
  const created = orderChange(s, pump.id, next)
  assert.equal(s.marks[0].asset.orders.length, 0)
  assert.equal(summary({ ...model, studio: created }, {}).overdue.length, 1)
  const active = orderChange(created, pump.id, { ...next, status: "active" })
  assert.throws(() => orderChange(active, pump.id, next), /progress/)
  const done = {
    ...next,
    status: "closed",
    finished: new Date("2028-02-27T12:00:00").getTime(),
    result: "repaired",
    resolution: "New belt fitted",
  }
  assert.throws(() => orderChange(active, pump.id, { ...done, resolution: " " }), /completion note/)
  const closed = orderChange(active, pump.id, done)
  const [first, again] = closed.marks[0].asset.orders
  assert.equal(first.status, "closed")
  assert.equal(first.title, "Replace belt")
  assert.equal(again.due, "2028-03-28")
  assert.notEqual(first.id, again.id)
  assert.equal(again.assignee, "Facilities")
  assert.equal(again.finished, null)
  assert.throws(() => orderChange(closed, pump.id, done), /already closed/)
  assert.throws(() => orderChange(s, pump.id, { ...next, due: "2027-02-29" }), /valid due/)
  assert.equal(isoDay(new Date("2028-02-29T12:00:00")), "2028-02-29")
  assert.equal(addDays("2026-12-31", 1), "2027-01-01")
})
test("reading limits are inclusive, stale values and missing entries are distinct", () => {
  assert.equal(condition(pump, {}).label, "No reading")
  const recent = (value) => ({ hvac: { connected: true, history: [{ value, time: 1000 }] } })
  assert.equal(condition(pump, recent(22), 601000).label, "In range")
  assert.equal(condition(pump, recent(5), 601001).label, "Stale")
  assert.equal(condition(pump, recent(4), 602000).label, "Stale · Out of range")
  assert.equal(summary(model, recent(42)).alerts.length, 1)
  assert.deepEqual(histories(recent(7), model.studio).hvac, {
    connected: false,
    history: [{ time: 1000, value: 7 }],
  })
})
test("capture checks warn about dim, washed out and low-contrast photos and missing views", () => {
  const gray = (v) => photoConcern(new Uint8ClampedArray(4 * 16 * 16).fill(v), 16, 16)
  assert.equal(gray(5), "Very dark")
  assert.equal(gray(255), "Very bright")
  assert.equal(gray(100), "Low contrast")
  const pixels = new Uint8ClampedArray(4 * 16 * 16)
  for (let i = 0; i < pixels.length; i++) pixels[i] = ((i >> 2) % 16) * 16
  assert.equal(photoConcern(pixels, 16, 16), "Soft detail")
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i >> 2) % 2 ? 210 : 40
  assert.equal(photoConcern(pixels, 16, 16), "")
  assert.equal(coverage(model).gap, 90)
  assert.deepEqual(coverage(model).missing, [5])
  assert.equal(coverage({ ...model, result: { ...model.result, mode: "depth" } }).gap, null)
})
test("CSV and printable inspection reports safely encode user text", () => {
  const c = csv({
    labels: ["Name", "Value"],
    rows: [
      ['=WEBSERVICE("x")', -8],
      ["  @SUM(9)", 2],
      ['a,"b"\nx', null],
    ],
  })
  assert(c.includes(`"'=WEBSERVICE(""x"")",-8`))
  assert(c.includes(`"'  @SUM(9)",2`))
  assert(c.includes('"a,""b""\nx"'))
  const content = report({ ...model, name: "<script>alert(1)</script>" }, {})
  assert(content.includes("Content-Security-Policy"))
  assert(content.includes("&lt;script&gt;alert(1)&lt;/script&gt;"))
  assert(!content.includes("<script>"))
  assert.equal(tables(model, {}).measurements.rows[1][2], "1.50 m²")
})
test("DXF exports actual local CAD coordinates and closed area outlines", () => {
  const text = dxf(model)
  assert(text.includes("$INSUNITS\r\n70\r\n6\r\n"))
  assert(
    text.includes(
      "TS_DISTANCE\r\n10\r\n0.5\r\n20\r\n-1.5\r\n30\r\n1\r\n11\r\n2\r\n21\r\n-3\r\n31\r\n2.5",
    ),
  )
  assert.equal(text.match(/\r\nVERTEX\r\n/g).length, 4)
  assert(
    !dxf({
      ...model,
      studio: { ...model.studio, marks: [{ ...pump, label: "Trap\n0\nLINE\n8" }] },
    }).includes("\n0\nLINE\n"),
  )
})
test("portable metadata strips permissions, rejects collisions and unsafe values", () => {
  const clean = projectData({ ...model, role: "owner", sample: true, token: "never" })
  assert(!("role" in clean || "sample" in clean || "token" in clean))
  for (const bad of [
    { ...pump, id: "__proto__" },
    { ...pump, high: NaN },
    { ...pump, a: [0, 10, Infinity] },
    { ...pump, state: "secret" },
  ]) {
    assert.throws(() => projectData({ ...model, studio: { ...model.studio, marks: [bad] } }))
  }
  assert.throws(() =>
    projectData({ ...model, studio: { ...model.studio, marks: [pump, { ...pump, id: "id2" }] } }),
  )
})
test("IFC4 reference uses stable unique GUIDs, located assets, linked tasks and encoded text", async () => {
  const { ifc } = await import("../src/operations/ifc.ts")
  const { readFile } = await import("node:fs/promises")
  const file = await readFile(new URL("../public/samples/foundry/model.glb", import.meta.url))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.length)
  const order = {
    ...newOrder(pump),
    title: "Check fan's mounting",
    checks: [{ id: "housing", label: "Panel ID", state: "passed", note: "Owner's tag matches" }],
  }
  const sample = {
    ...model,
    id: "test",
    name: "工厂 owner's site",
    studio: orderChange(model.studio, pump.id, order),
  }
  const a = await (await ifc(sample, bytes, new Date(0))).text()
  const b = await (await ifc(sample, bytes, new Date(0))).text()
  assert(a === b)
  const ids = Array.from(a.matchAll(/=IFC[A-Z0-9]+\('([0-3][a-zA-Z0-9_$]{21})',/g), (m) => m[1])
  assert(ids.length > 10)
  assert.equal(ids.length, new Set(ids).size)
  assert(a.includes("FILE_SCHEMA(('IFC4'));"))
  assert(a.includes("IFCTRIANGULATEDFACESET("))
  assert(a.includes("IFCRELASSIGNSTOPROCESS("))
  assert(a.includes("IFCTASK("))
  assert(a.includes("'Check01Finding',$,IFCTEXT('passed')"))
  assert(a.includes("Owner''s tag matches"))
  assert(a.includes("Check fan''s mounting"))
  assert(a.includes("\\X2\\5DE55382\\X0\\ owner''s site"))
  assert(a.includes("IFCCARTESIANPOINT((0.5,-1.5,1.))"))
  assert(a.includes("IFCAREAMEASURE(1.5)"))
  await assert.rejects(ifc({ ...sample, studio: { ...sample.studio, scale: null } }, bytes), /Calibrate/)
})
test("scale checks compare known distances and fit a single metric scale", async () => {
  const { scaleCheck, referenceLength, comparison } = await import("../src/operations/scale.ts")
  const marks = [
    { ...line, id: "A", a: [0, 0, 0], b: [3, 0, 0], referenceMetres: 6.5 },
    { ...line, id: "B", a: [0, 0, 0], b: [0, 4, 0], referenceMetres: 7.5 },
  ]
  const result = scaleCheck({ ...model.studio, scale: 2, marks })
  assert.equal(result.fit, (3 * 6.5 + 4 * 7.5) / (9 + 16))
  assert.equal(result.rmse, 0.5)
  assert(result.fitRmse < result.rmse)
  assert.equal(referenceLength("10", "ft"), 3.048)
  assert.throws(() => referenceLength("0", "m"), /positive/)
  assert.equal(comparison(marks[1], 2).difference, 0.5)
  assert.equal(scaleCheck(model.studio).fit, null)
})

test("sensor transport latency survives a portable archive and history export", () => {
  const delayed = { time: 1700000000000, received: 1700000001000, value: 21, source: "device" }
  const sensors = histories({ hvac: { connected: true, history: [delayed] } }, model.studio)
  assert.deepEqual(sensors.hvac.history[0], delayed)
  assert.equal(tables(model, sensors).history.rows[0].at(-1), 1)
  assert.equal(sensors.hvac.connected, false)
})

test("trend analysis keeps gaps separate, counts violations and scales by elapsed time", async () => {
  const { analyze, chartScale } = await import("../src/operations/trends.ts")
  const readings = [4, 3, 5, 20, 24, 27, 30, 4].map((value, i) => ({
    value,
    time: 1000 * i + (i >= 6 ? 900000 : 0),
  }))
  const result = analyze(pump, [...readings].reverse())
  assert.deepEqual(
    result.episodes.map((e) => [e.direction, e.peak, e.count]),
    [
      ["low", 3, 2],
      ["high", 27, 2],
      ["high", 30, 1],
      ["low", 4, 1],
    ],
  )
  assert.equal(result.gaps, 1)
  assert.equal(result.alarms, 6)
  assert.equal(result.mean, 14.625)
  assert.equal(analyze(pump, readings, 60000, 910000).readings.length, 2)
  assert.equal(analyze(pump, []).min, null)
  assert.equal(chartScale(pump, []), null)
  assert.equal(chartScale(pump, readings).x(453500), 0.5)
  assert.equal(chartScale({ ...pump, high: null, low: null }, [readings[0]]).y(4), 0.5)
})

test("event log records the breached limits and UTC observations, including sample provenance", async () => {
  const { analyze, episodeTable } = await import("../src/operations/trends.ts")
  const times = [1000, 2000, 3000, 4000]
  const { episodes } = analyze(
    pump,
    [3, 2, 9, 30].map((value, i) => ({ time: times[i], value })),
  )
  const out = episodeTable(pump, episodes, true)
  assert.deepEqual(out.rows[0].slice(2), [
    "low",
    pump.low,
    2,
    pump.unit,
    new Date(1000).toISOString(),
    new Date(2000).toISOString(),
    2,
    "no",
    "illustrative",
  ])
  assert.equal(out.rows[1].at(-2), "yes")
  assert.equal(out.rows[1][3], pump.high)
})

test("Northline exercise includes two events, one unobserved interval and no connection", async () => {
  const { examples, exampleSensors } = await import("../src/samples.ts")
  const { analyze } = await import("../src/operations/trends.ts")
  const site = examples.find((t) => t.id === "foundry")
  const pin = site.studio.marks.find((p) => p.state === "sensor")
  const readings = exampleSensors()
  const demo = readings[pin.id]
  assert(!demo.connected)
  const result = analyze(pin, demo.history)
  assert.equal(result.gaps, 1)
  assert.equal(result.episodes.length, 2)
  assert(tables(site, readings).history.rows.every((row) => row.includes("illustrative")))
})

test("an inspection cannot close incomplete and a recurring task starts with a blank checklist", async () => {
  const { inspectOrder } = await import("../src/operations/records.ts")
  const a = { id: "fan", label: "Panel condition", state: "failed", note: "Loose" }
  const order = { ...newOrder(pump), title: "Inspect fan", checks: [a], interval: 30 }
  const done = {
    ...order,
    status: "closed",
    result: "attention",
    resolution: "Arrange follow-up",
    finished: order.created + 1000,
  }
  function submit(o) {
    return orderChange(model.studio, pump.id, { ...done, ...o })
  }
  assert.throws(() => submit({ result: "passed" }), /Follow-up/)
  assert.throws(() => submit({ checks: [a, a] }), /unique/)
  assert.throws(() => submit({ checks: [{ ...a, state: "pending" }] }), /Complete/)
  assert.throws(() => submit({ checks: [{ ...a, note: " " }] }), /finding/)
  const [completed, next] = submit({}).marks[0].asset.orders
  assert.deepEqual(inspectOrder(completed), { total: 1, answered: 1, failed: [a] })
  assert.equal(next.checks[0].label, a.label)
  assert.notEqual(next.checks[0].id, a.id)
  assert.equal(next.checks[0].state, "pending")
  assert.equal(next.checks[0].note, "")
})

test("portable projects retain inspection outcomes and reject invalid checklist fields", () => {
  const c = { id: "tag", label: "Verify tag", note: "matches", state: "passed" }
  const order = { ...newOrder(pump), title: "Record asset", checks: [c] }
  const studio = orderChange(model.studio, pump.id, order)
  const read = () => projectData({ ...model, studio }).studio.marks[0].asset.orders[0]
  assert.deepEqual(read().checks, [c])
  for (const bad of [
    [c, c],
    [{ ...c, id: "constructor" }],
    [{ ...c, label: "" }],
    [{ ...c, state: "ok" }],
    [{ ...c, note: "x".repeat(241) }],
    Array(13).fill(c),
  ]) {
    studio.marks[0].asset.orders[0].checks = bad
    assert.throws(read)
  }
  delete studio.marks[0].asset.orders[0].checks
  assert.equal(read().checks, undefined)
})
test("inspection templates cover every trade and create independent pending prompts", async () => {
  const { systems } = await import("../src/types.ts")
  const { inspectionTemplate } = await import("../src/operations/inspection.ts")
  const ids = new Set()
  for (const system of systems) {
    for (const item of [...inspectionTemplate(system), ...inspectionTemplate(system)]) {
      assert(!ids.has(item.id))
      assert(item.label.length <= 80 && item.label.trim())
      assert.equal(item.state, "pending")
      assert.equal(item.note, "")
      ids.add(item.id)
    }
  }
})

test("printable checklists and CSV escape findings and preserve their order references", () => {
  const c = { id: "item1", state: "failed", label: "Tag", note: "=bad()<img>" }
  const order = { ...newOrder(pump), title: "Air unit", checks: [c] }
  const site = { ...model, studio: orderChange(model.studio, pump.id, order) }
  const log = tables(site, {}).inspections
  assert.deepEqual(log.rows[0].slice(3), ["Tag", "Fail", c.note, order.id, "item1"])
  assert(csv(log).includes("'=bad()"))
  assert(report(site, {}).includes("=bad()&lt;img&gt;"))
})

test("each defect has one direct corrective action, retained through transfer and distinct from recurrence", async () => {
  const { correctiveDraft } = await import("../src/operations/records.ts")
  const parent = {
    ...newOrder(pump),
    title: "Identify issue",
    status: "closed",
    result: "attention",
    finished: Date.now() + 50,
    resolution: "Missing tag",
  }
  const first = orderChange(model.studio, pump.id, parent)
  const draft = correctiveDraft(first.marks[0], parent)
  const linked = orderChange(first, pump.id, draft)
  assert.throws(() => orderChange(linked, pump.id, correctiveDraft(first.marks[0], parent)), /unique/)
  assert.throws(() => orderChange(linked, pump.id, { ...draft, followUpOf: null }), /relinked/)
  assert.equal(
    projectData({ ...model, studio: linked }).studio.marks[0].asset.orders[1].followUpOf,
    parent.id,
  )
  const repeat = orderChange(linked, pump.id, {
    ...draft,
    status: "closed",
    result: "repaired",
    finished: draft.created + 1000,
    resolution: "Replaced",
    interval: 30,
  })
  assert.equal(repeat.marks[0].asset.orders[2].followUpOf, null)
  assert.equal(
    tables({ ...model, studio: linked }, {})
      .work.rows.find((r) => r.includes(draft.id))
      .at(-1),
    parent.id,
  )
  linked.marks[0].asset.orders.reverse()
  assert.throws(() => projectData({ ...model, studio: linked }), /earlier/)
})

test("calendar export folds by octet, carries local due dates and resists content injection", async () => {
  const { schedule, calendar } = await import("../src/operations/calendar.ts")
  const task = {
    ...newOrder(pump),
    title: "Fan, ;\n" + "扇".repeat(32),
    due: "2028-02-29",
    interval: 30,
  }
  const site = {
    ...model,
    id: "site",
    name: "West, north\r\nBEGIN:VEVENT",
    studio: orderChange(model.studio, pump.id, task),
  }
  const entries = schedule([site])
  const out = calendar(
    [...entries, { ...entries[0], order: { ...task, status: "closed" } }],
    new Date(0),
  )
  const lines = out.split("\r\n")
  assert(lines.every((l) => Buffer.byteLength(l) <= 75))
  assert.equal(lines.filter((l) => l === "BEGIN:VEVENT").length, 1)
  assert(lines.includes("DTSTART;VALUE=DATE:20280229"))
  assert(lines.includes("UID:site." + task.id + "@twinspace.local"))
  assert(lines.includes("DTSTAMP:19700101T000000Z"))
  assert(!out.includes("RRULE"))
  assert(out.replaceAll("\r\n ", "").includes("扇".repeat(32)))
  assert(out.endsWith("END:VCALENDAR\r\n"))
})
test("portfolio isolates sample records, orders month boundaries and surfaces unassigned follow-ups", async () => {
  const { portfolio } = await import("../src/operations/portfolio.ts")
  const base = { ...newOrder(pump), title: "Review" }
  const create = (id, due, priority = "normal") => ({ ...base, id, due, priority })
  const orders = [
    create("a", "2027-02-08"),
    create("b", "2027-02-07"),
    create("c", "2027-01-31"),
    create("d", "2027-01-30"),
    create("e", "2027-01-31", "critical"),
    { ...create("f", "2027-01-01"), result: "attention", status: "closed" },
  ]
  const site = {
    ...model,
    id: "live",
    status: "ready",
    studio: { ...model.studio, marks: [{ ...pump, asset: { ...pump.asset, orders } }] },
  }
  const result = portfolio(
    [site, { ...site, sample: true }, { ...site, status: "failed" }],
    false,
    "2027-01-31",
  )
  assert.deepEqual(
    result.jobs.map((x) => x.bucket),
    ["late", "today", "today", "week", "later"],
  )
  assert.equal(result.jobs[1].order.priority, "critical")
  assert.equal(result.equipment.length, 1)
  assert.equal(result.findings[0].order.id, "f")
  orders[1].followUpOf = "f"
  assert.equal(portfolio([site], false).findings.length, 0)
})
test("assignment filters distinguish unassigned work, count workloads by due date and scope by site", async () => {
  const { within, assignments } = await import("../src/operations/portfolio.ts")
  const testJob = (site, assignee, bucket) => ({
    twin: { id: site },
    order: { assignee, priority: "critical" },
    bucket,
  })
  const jobs = [
    testJob("1", "", "week"),
    testJob("1", "Sam", "late"),
    testJob("2", "Sam ", "today"),
    testJob("1", "Unassigned", "later"),
  ]
  assert.equal(jobs.filter((j) => within(j, { person: "" })).length, 1)
  assert.equal(
    jobs.filter((j) => within(j, { site: "1", person: "Sam", priority: "critical", when: "late" }))
      .length,
    1,
  )
  assert.equal(jobs.filter((j) => within(j, { when: "today", site: "1" })).length, 0)
  const stats = assignments(jobs)
  assert.deepEqual(stats[0], { name: "Sam", late: 1, today: 1, week: 0, later: 0, total: 2 })
  assert.equal(stats.length, 3)
})

test("portfolio handoff includes all matching rows across list pages and scopes project IDs", async () => {
  const { assetExport, workExport, within } = await import("../src/operations/portfolio.ts")
  const rows = Array.from({ length: 102 }, (_, i) => ({
    twin: { ...model, sample: true, id: "p" + i, name: "@danger" },
    pin: pump,
    order: { ...newOrder(pump), assignee: i % 2 ? "West" : "East" },
  }))
  const selected = rows.filter((j) => within(j, { person: "East" }))
  const table = workExport(selected)
  assert.equal(table.rows.length, 51)
  assert.deepEqual(table.rows.at(-1).slice(0, 4), ["sample", "@danger", "p100", pump.asset.tag])
  assert(csv(table).includes("'@danger"))
  assert(!csv(table).includes('"West"'))
  assert.equal(assetExport(rows).rows.length, 102)
})
test("activity uses inclusive local days and exports UTC times without extra actor data", async () => {
  const { logSlice, logTable } = await import("../src/operations/activity.ts")
  const time = new Date(2027, 2, 14, 23, 59).getTime()
  const event = { time, actor: "Field", summary: "@test", action: "edit", id: 5, token: "never" }
  const rows = logSlice([event, { ...event, action: "share" }, { ...event, time: time + 120000 }], {
    start: "2027-03-14",
    end: "2027-03-14",
    action: "edit",
    query: "FIELD",
  })
  assert.equal(rows.length, 1)
  const out = csv(logTable(model, rows))
  assert(!out.includes("never"))
  assert(out.includes(new Date(time).toISOString()) && out.includes("'@test"))
})

test("CSV input tracks physical lines through quoted notes, rejects binary data and bounds work", async () => {
  const { parseSheet, readSheet, maxBytes } = await import("../src/operations/csv.ts")
  const rows = parseSheet('\uFEFFTag,Notes,\r\nA,"Door, ""west""\r\nbay",\r\n\r\nB,,x')
  assert.deepEqual(
    rows.map((r) => r.line),
    [1, 2, 5],
  )
  assert.equal(rows[1].fields[1], 'Door, "west"\nbay')
  assert.equal(rows[2].fields[1], "")
  for (const invalid of [
    "A\n",
    'A\n"x',
    'A\n"x"x',
    'A\na"b',
    "X\n\0",
    "X\n" + "a".repeat(4097),
    "X\n" + "a\n".repeat(251),
    "X\n" + ",".repeat(20),
  ])
    assert.throws(() => parseSheet(invalid))
  await assert.rejects(readSheet(new Blob([new Uint8Array([255])])), /UTF-8/)
  await assert.rejects(readSheet(new Blob(["a".repeat(maxBytes + 1)])), /2 MiB/)
})

test("register review validates tag identity, coordinates, permissions and preserves sensor precision", async () => {
  const { reviewRegister } = await import("../src/operations/register.ts")
  const site = { ...model, id: "live", status: "ready" }
  const sheet = csv(tables(site, {}).assets)
  const plan = reviewRegister(site, sheet)
  assert.equal(plan.errors.length, 0)
  assert.equal(plan.rows[0].action, "unchanged")
  assert.equal(plan.rows[0].at, pump.a)
  const update = reviewRegister(
    site,
    'Tag,Zone,Notes\nahu-1,Bay 2,"New, west"\nP-9,Storage,test\nAHU-1,,',
  )
  assert.deepEqual(
    update.errors.map((e) => e.line),
    [3, 4],
  )
  assert.deepEqual(update.rows[0].changes, ["Notes", "Zone"])
  assert.equal(update.rows[0].draft.low, pump.low)
  assert.equal(update.rows[0].draft.asset.orders, pump.asset.orders)
  assert.equal(update.rows[0].draft.asset.tag, pump.asset.tag)
  assert.throws(() => reviewRegister({ ...site, role: "viewer" }, sheet), /edit access/)
  assert.throws(() => reviewRegister(site, "Tag,TAG\nA,A"), /only once/)
  for (const xyz of ["9 / 4 / 2", "1/2/", "1/2/3/4", "/2/3", "1/Nan/3", "0x1/2/3"]) {
    const plan = reviewRegister(site, "Tag,Asset,Model XYZ\nNEW,Fan," + xyz)
    assert.equal(plan.errors.length, 1)
  }
  assert.equal(reviewRegister(site, "Asset,Tag,Model XYZ\nFan,new,1 / -2 / 3").rows[0].action, "create")
  assert.equal(reviewRegister(site, "Tag,Model XYZ\nAHU-1,1/2/0").errors.length, 1)
})

test("register changes commit atomically only to the exact reviewed revision", async () => {
  const { reviewRegister, applyRegister, totals } = await import("../src/operations/register.ts")
  const site = { ...model, id: "live", status: "ready" }
  const plan = reviewRegister(site, "Tag,Asset,Model XYZ\nAHU-1,Blower,\nV-9,Piping,0/0/0")
  assert.deepEqual(totals(plan), { create: 1, update: 1, unchanged: 0, missing: 0 })
  for (const changed of [
    { revision: 3 },
    { id: "other" },
    { studio: { ...model.studio } },
    { role: "viewer" },
  ])
    assert.throws(() => applyRegister({ ...site, ...changed }, plan))
  const edits = applyRegister(site, plan)
  assert.equal(edits.marks.length, 4)
  assert.equal(edits.marks[0].label, "Blower")
  assert.equal(edits.marks[0].id, pump.id)
  assert.equal(edits.marks[1], line)
  assert.equal(model.studio.marks[0].label, "Fan 4")
  assert.doesNotThrow(() => projectData({ ...site, studio: edits }))
  assert.throws(
    () => applyRegister(site, reviewRegister(site, "Tag,Asset\nAHU-1,Blower\nAHU-1,New")),
    /issue/,
  )
  assert.throws(() => applyRegister(site, reviewRegister(site, "Tag,Asset\nP-9,Vent")), /Locate/)
})
test("3D placement and undo only touch unsited creates and leave the original twin untouched", async () => {
  const { reviewRegister, placeNext, undoPosition, temporaryPins, applyRegister, totals } =
    await import("../src/operations/register.ts")
  const site = { ...model, id: "live", status: "ready" }
  const plan = reviewRegister(
    site,
    "Tag,Asset,Model XYZ\nAHU-1,Fan,\nL-1,Lamp,\nT-2,Tank,1/1/1\nL-3,Light,",
  )
  assert.equal(totals(plan).missing, 2)
  assert.equal(undoPosition(plan), plan)
  const first = placeNext(plan, [1, 2, 1]),
    second = placeNext(first, [-1, 2, -1])
  assert.equal(temporaryPins(second).length, 3)
  assert.deepEqual(temporaryPins(undoPosition(second)), temporaryPins(first))
  assert.equal(temporaryPins(undoPosition(first))[0].asset.tag, "T-2")
  assert.equal(placeNext(second, [0, 0, 0]), second)
  assert.throws(() => placeNext(plan, [NaN, 0, 0]))
  const updated = applyRegister(site, second)
  assert.equal(site.studio.marks.length, 3)
  assert.deepEqual(updated.marks.at(-1).a, [-1, 2, -1])
  assert.equal(updated.marks[0].a, pump.a)
})
test("spreadsheet-safe exports preserve leading apostrophes and multiline equipment notes", async () => {
  const { reviewRegister } = await import("../src/operations/register.ts")
  for (const body of ["=123", "'+92", "'''-9", "\twest", "@refer", "first\nsecond", '"left", right']) {
    const pin = { ...pump, body }
    const site = { ...model, id: "live", status: "ready", studio: { ...model.studio, marks: [pin] } }
    const plan = reviewRegister(site, csv(tables(site, {}).assets))
    assert.equal(plan.rows[0].draft.body, body)
    assert.equal(plan.rows[0].action, "unchanged")
  }
})
const dockView = {
  id: "dock",
  name: "Loading dock",
  mode: "model",
  section: { axis: "x", value: 0.41, flipped: true },
  layers: { grid: true, shadows: true, pins: true, cameras: false },
  camera: { position: [2, 3, 5], target: [0, 0, 0], up: [0, 1, 0], fov: 25, aspect: 1.7 },
}
test("backups preserve a bounded inspection route and reject unusable saved views", () => {
  const read = (views) => projectData({ ...model, studio: { ...model.studio, views } }).studio.views
  assert.deepEqual(read(), [])
  assert.deepEqual(read([dockView]), [dockView])
  for (const invalid of [
    [dockView, dockView],
    Array(25).fill(dockView),
    [{ ...dockView, id: "constructor" }],
    [{ ...dockView, section: { ...dockView.section, value: -1 } }],
    [{ ...dockView, layers: { ...dockView.layers, cameras: "yes" } }],
  ])
    assert.throws(() => read(invalid))
  for (const camera of [
    { position: [0, 0, 0] },
    { position: [0, 2, 0] },
    { up: [0, 0, 0] },
    { aspect: -1 },
    { fov: 180 },
  ])
    assert.throws(() => read([{ ...dockView, camera: { ...dockView.camera, ...camera } }]))
})
test("saved field of view fits a narrow phone and returns to the same desktop framing", async () => {
  const { fittedFov } = await import("../src/viewer/views.ts")
  const lens = dockView.camera
  const mobile = fittedFov(lens, 0.6)
  assert(mobile > lens.fov)
  assert(
    Math.abs(
      Math.tan((mobile * Math.PI) / 360) * 0.6 - Math.tan((lens.fov * Math.PI) / 360) * lens.aspect,
    ) < 1e-10,
  )
  assert(Math.abs(fittedFov(lens, 2) - lens.fov) < 1e-10)
  assert.equal(fittedFov({ fov: 178, aspect: 10 }, 0.1), 179)
})

test("inspection routes preserve marks and stable view identifiers across editing and ordering", async () => {
  const { changeViews } = await import("../src/viewer/views.ts")
  const first = changeViews(model.studio, { action: "create", view: dockView })
  const two = changeViews(first, { action: "create", view: { ...dockView, id: "fan", name: "Vent" } })
  const renamed = changeViews(two, { action: "rename", id: "fan", name: "  Fan  " })
  const moved = changeViews(renamed, { action: "move", id: "fan", delta: -1 })
  assert.deepEqual(
    moved.views.map((v) => v.name),
    ["Fan", "Loading dock"],
  )
  assert.equal(changeViews(moved, { action: "remove", id: "dock" }).views[0].id, "fan")
  assert.equal(moved.marks, model.studio.marks)
  assert.equal(first.views.length, 1)
  assert.throws(
    () => changeViews(first, { action: "create", view: { ...dockView, id: "other" } }),
    /another view name/,
  )
  assert.throws(() => changeViews(first, { action: "remove", id: "stale" }), /no longer/)
})

test("inspection links contain opaque identifiers and exclude credentials and query data", async () => {
  const { destination, bookmark } = await import("../src/viewer/links.ts")
  const href = bookmark(
    "https://a:secret@studio.example.com/work/?test=secret#old",
    "project-10",
    "north_2",
  )
  assert.equal(href, "https://studio.example.com/work/#project-10/view/north_2")
  assert.deepEqual(destination(new URL(href).hash), { project: "project-10", view: "north_2" })
  assert.equal(destination("#project-10").project, "project-10")
  for (const bad of ["#project/view/../../etc", "#project/view/foo%00", "#p/view/", "#p/view/foo?code"])
    assert.equal(destination(bad).project, "")
})

test("Northline inspection stops point at the equipment referenced by the sample", async () => {
  const { examples } = await import("../src/samples.ts")
  const { savedView } = await import("../src/backup/schema.ts")
  const north = examples.find((t) => t.id === "foundry")
  assert.equal(north.studio.views.length, 3)
  north.studio.views.forEach((v, i) =>
    assert.deepEqual(savedView(v).camera.target, north.studio.marks[i].a),
  )
})

test("print routes keep the ordered names and section cut while CSV carries actual camera data", () => {
  const site = { ...model, studio: { ...model.studio, views: [dockView] } }
  const route = tables(site, {}).views
  assert.deepEqual(route.rows[0].slice(0, 4), [1, dockView.name, "model", "X 41% flipped"])
  assert(csv(route).includes('"2.0000 / 3.0000 / 5.0000"'))
  const page = report(site, {})
  assert(page.includes("Inspection route") && page.includes(dockView.name))
  assert(!page.includes("Up vector"))
})

test("file comparison retains equally named different camera frames and flags exact bytes under another name", async () => {
  const { exactCopies } = await import("../src/capture/files.ts")
  const create = (id, text, name = "image.jpg") => ({
    id,
    file: new File([text], name, { lastModified: 100 }),
  })
  const a = create(1, "aaa"),
    b = create(2, "abc"),
    c = create(3, "aaa", "renamed.jpg")
  assert.deepEqual([...(await exactCopies([a, b, c]))], [[3, 1]])
  assert.deepEqual([...(await exactCopies([c, a, b]))], [[1, 3]])
  assert.equal((await exactCopies([a, c], AbortSignal.abort())).size, 0)
  assert.equal((await exactCopies([{ id: 0, file: "retained", retained: 0 }, a, b])).size, 0)
})

test("portable rooms retain their JPEG, reject unavailable references, and keep media out of model metadata", async () => {
  const { readFile } = await import("node:fs/promises")
  const { metadata } = await import("../src/metadata.ts")
  const jpeg = (
    await readFile(new URL("../public/samples/foundry/practice/01.jpg", import.meta.url))
  ).toString("base64")
  const room = {
    id: "hall",
    name: "Bay",
    width: 8,
    depth: 6,
    use: "Gallery",
    source: null,
    jpeg,
    panorama: false,
  }
  const site = { ...model, studio: { ...model.studio, rooms: [room] } }
  assert.equal(projectData(site).studio.rooms[0].jpeg, jpeg)
  assert(!JSON.stringify(metadata(site)).includes(jpeg.slice(0, 128)))
  for (const bad of [{ source: 20, jpeg: null }, { jpeg: "/9j/wxyz" }, { source: 1 }, { width: 0 }]) {
    assert.throws(() =>
      projectData({ ...site, studio: { ...site.studio, rooms: [{ ...room, ...bad }] } }),
    )
  }
})

const { reviewReadings, applyReadings, telemetryTemplate, observationTime } =
  await import("../src/operations/telemetry.ts")
const machine = { ...model, status: "ready" }
const logTime = Date.UTC(2026, 0, 10)
const columns = "Tag,Observation UTC,Value,Unit\n"
test("sensor import accepts zoned dates, sorts observations, skips identical duplicates and labels their source", () => {
  const input =
    columns +
    "ahu-1,2026-01-01T08:30:00+05:30,23,°C\nAHU-1,2026-01-01T01:00:00Z,-2.1,°C\nAHU-1,2026-01-01T03:00:00Z,23,°C"
  const plan = reviewReadings(machine, {}, input, logTime)
  assert.deepEqual(plan.issues, [])
  assert.equal(plan.added, 2)
  assert.equal(plan.skipped, 1)
  assert.equal(plan.alarms, 2)
  const { next } = applyReadings(machine, {}, plan.batch, logTime)
  assert.deepEqual(
    next.hvac.history.map((r) => [r.value, r.time, r.source]),
    [
      [-2.1, Date.UTC(2026, 0, 1, 1), "import"],
      [23, Date.UTC(2026, 0, 1, 3), "import"],
    ],
  )
  assert.deepEqual(histories(next, machine.studio), next)
  assert.equal(reviewReadings(machine, next, csv(tables(machine, next).history), logTime).skipped, 2)
  assert.throws(() => applyReadings(machine, next, plan.batch, logTime), /New readings/)
  assert.throws(
    () => applyReadings({ ...machine, role: "viewer" }, {}, plan.batch, logTime),
    /read-only/,
  )
  assert.throws(() => applyReadings({ ...machine, revision: 500 }, {}, plan.batch, logTime))
  assert.throws(() => applyReadings(machine, {}, plan.batch, 100))
  const template = telemetryTemplate(machine)
  assert.deepEqual(template.rows[0], [pump.id, pump.asset.tag, pump.label, "", "", pump.unit])
  assert.equal(observationTime("2024-02-29T01:05:00.024-05:00"), Date.UTC(2024, 1, 29, 6, 5, 0, 24))
})
test("reading sheets reject ambiguous names, units, values, conflict overwrites, DST ambiguity and overlong histories", () => {
  const stored = { hvac: { connected: true, history: [{ time: Date.UTC(2026, 0, 1), value: 21 }] } }
  const valid = "AHU-1,2026-01-04T01:00:00Z,20,°C"
  const rows = [
    valid.replace("AHU-1", "MISSING"),
    valid.replace("°C", "°F"),
    valid.replace("20,°C", "1e99,°C"),
    valid.replace("20,°C", "0xff,°C"),
    valid.replace("Z,20", "Z,=3*5"),
    valid.replace("Z,20", "Z,"),
    valid.replace("00Z", "00"),
    valid.replace("2026-01-04", "2025-02-29"),
    valid.replace("2026-01-04", "2026-03-04"),
    valid.replace("2026-01-04", "2025-12-04"),
    "AHU-1,2026-01-01T00:00:00Z,22,°C",
  ]
  const plan = reviewReadings(machine, stored, columns + rows.join("\n"), logTime)
  assert.equal(plan.issues.length, rows.length)
  assert.equal(plan.added, 0)
  const duplicated = {
    ...machine,
    studio: { ...machine.studio, marks: [pump, { ...pump, id: "twice", asset: null }] },
  }
  assert.equal(
    reviewReadings(
      duplicated,
      {},
      "Sensor,Value,Unit,Observation UTC\nFan 4,7,°C,2025-01-01T00:00:00Z",
      logTime,
    ).issues.length,
    1,
  )
  assert.throws(() => reviewReadings(machine, {}, "Value,Tag\n1,AHU-1", logTime))
  assert.throws(
    () => reviewReadings(machine, {}, columns + (valid + "\n").repeat(1001), logTime),
    /1,000/,
  )
  assert.throws(
    () => reviewReadings(machine, {}, columns.replace("Tag", "Unit") + valid, logTime),
    /unique/,
  )
})
test("retention review counts only displaced records and requires an exact match at commit", () => {
  const stored = {
    hvac: {
      connected: true,
      history: Array.from({ length: 1000 }, (_, n) => ({ time: n + 1, value: n })),
    },
  }
  const plan = reviewReadings(machine, stored, columns + "AHU-1,2025-12-05T06:00:00Z,20,°C", logTime)
  assert.equal(plan.batch.retire, 1)
  assert.throws(() => applyReadings(machine, stored, { ...plan.batch, retire: 0 }, logTime), /counts/)
  const { next, result } = applyReadings(machine, stored, plan.batch, logTime)
  assert.equal(result.retired, 1)
  assert.equal(stored.hvac.history[0].time, 1)
  assert.equal(next.hvac.history[0].time, 2)
  assert.equal(next.hvac.history.length, 1000)
  assert(next.hvac.connected)
})

const { siteStations, actionOf, filterStations, stationSheet, itinerary } =
  await import("../src/operations/site.ts")
const { examples: plants, exampleSensors: illustrations } = await import("../src/samples.ts")
const factory = plants.find((t) => t.id === "foundry")
test("an equipment round surfaces overdue, stale, failed and corrective work without duplicating a stop", () => {
  const sensors = illustrations()
  const stations = siteStations(factory, sensors)
  assert.equal(stations.length, 6)
  assert.equal(stations[0].tag, "AHU-01")
  assert.equal(stations[0].sensor.alarm, true)
  assert.equal(filterStations(stations, "", "flagged").length, 4)
  const hall = filterStations(stations, "", "flagged", "Loading hall")
  assert.deepEqual(hall.map((s) => s.tag).sort(), ["AHU-02", "DOCK-01", "PV-04"])
  const dock = hall.find((s) => s.tag === "DOCK-01")
  assert.equal(actionOf(dock).result, "attention")
  assert.equal(dock.late.length, 0)
  assert.equal(filterStations(stations, "inverter Stale", "review")[0].tag, "PV-04")
  const fan = filterStations(stations, "inspect fans")[0]
  assert.equal(fan.late.length, 1)
  const ids = hall.map((s) => s.pin.id)
  const route = itinerary(stations.toReversed(), { ids: [...ids, "removed", ids[0]], first: ids[1] })
  assert.deepEqual(
    route.map((s) => s.pin.id),
    [ids[1], ids[2], ids[0]],
  )
  const sheet = stationSheet(factory, route)
  assert.equal(sheet.rows.length, 3)
  assert(sheet.rows.every((row) => row.length === sheet.labels.length))
  assert.match(csv(sheet), /illustrative/)
  assert.match(csv(sheet), /Corrective work needed/)
  assert.match(csv(sheet), /Stale reading/)
  assert.equal(siteStations(factory, sensors, true).filter((s) => s.unavailable).length, 3)
  const revised = structuredClone(factory)
  const orders = revised.studio.marks.find((m) => m.id === dock.pin.id).asset.orders
  orders.push({
    ...newOrder(dock.pin),
    followUpOf: orders[0].id,
    checks: [{ state: "failed", label: "Seal", note: "Split", id: "seal" }],
  })
  const next = filterStations(siteStations(revised, sensors), "DOCK-01")[0]
  assert.equal(next.findings.length, 0)
  assert.equal(next.failed.length, 1)
  assert.equal(next.status, "attention")
  assert.equal(actionOf(next).id, orders[1].id)
})
test("missing data, stale readings and empty non-equipment pins cannot imply healthy equipment", () => {
  const rows = siteStations(model, {})
  assert.equal(rows.length, 1)
  assert.equal(rows[0].status, "review")
  assert.deepEqual(rows[0].concerns, ["No reading"])
  const stale = siteStations(model, { hvac: { history: [{ time: 1, value: 45 }] } }, false, 700000)
  assert.deepEqual(stale[0].concerns, ["Last value outside limits", "Stale reading"])
  const normal = siteStations(model, { hvac: { history: [{ time: 1, value: 14 }] } }, false, 200)
  assert.equal(normal[0].status, "clear")
  assert.equal(siteStations(plants[1], {}).length, 0)
})
test("model plan and scan positions share every factory target, with a clear first-person sightline", async () => {
  const { readFile } = await import("node:fs/promises")
  const { siteMap, drawSiteMap } = await import("../src/viewer/siteMap.ts")
  const { inspectionEye, metrics } = await import("../src/walk/scan.ts")
  const { contact } = await import("../src/walk/contact.ts")
  const T = await import("three")
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js")
  const { createCanvas, loadImage } = await import("@napi-rs/canvas")
  const originalBitmap = globalThis.createImageBitmap,
    originalSelf = globalThis.self
  globalThis.self = globalThis
  globalThis.createImageBitmap = async (b) => loadImage(new Uint8Array(await b.arrayBuffer()))
  try {
    const buffer = await readFile(new URL("../public/samples/foundry/model.glb", import.meta.url))
    const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(buffer).buffer, "")
    const view = siteMap(factory)
    assert.equal(view.name, "Top view")
    const canvas = createCanvas(1, 1)
    drawSiteMap(canvas, scene, view, createCanvas)
    const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data
    assert(pixels.filter((p, i) => i % 4 === 0 && p < 220).length > canvas.width * canvas.height * 0.35)
    const measure = metrics(factory)
    const src = scene.clone(true)
    src.scale.setScalar(measure.scale)
    src.position.y = -factory.result.bounds[0][1] * measure.scale
    const mesh = contact(src)
    for (const { pin, tag } of siteStations(factory, illustrations())) {
      const { left, top, inside } = view.project(pin.a)
      assert(inside && left > 5 && left < 95 && top > 5 && top < 95)
      const goal = measure.point(pin.a)
      const pos = inspectionEye(pin.a, measure, mesh.hit)
      const eye = new T.Vector3(pos.x, pos.y + 1.62, pos.z)
      const dir = new T.Vector3(0, 0, -1).applyEuler(new T.Euler(pos.pitch, pos.yaw, 0, "YXZ"))
      const ray = mesh.hit(eye, dir, 100)
      assert(ray && ray.point.distanceTo(goal) < 0.01, tag + " must be visible on the surface")
    }
    mesh.dispose()
    const depth = siteMap({ ...model, result: { ...model.result, mode: "depth" } })
    assert.equal(depth.name, "Front elevation")
    assert(depth.project([0, 1, 0]).top < depth.project([0, -1, 0]).top)
    const viewFrom = inspectionEye([0, 0, 0], metrics(model), () => null, true)
    assert(viewFrom.z > 0 && viewFrom.yaw === 0)
  } finally {
    globalThis.createImageBitmap = originalBitmap
    globalThis.self = originalSelf
  }
})
