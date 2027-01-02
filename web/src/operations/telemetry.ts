import type { Twin, Pin, Reading, Sensors } from "../types"
import { parseSheet, unprefix } from "./csv"
import { isAlarm } from "./records"

type Observation = Pick<Reading, "time" | "value">
export type Series = { pin: string; unit: string; previous: number | null; samples: Observation[] }
export type ReadingBatch = { revision: number; retire: number; series: Series[] }
export type ImportResult = { imported: number; retired: number; received: number }
export type ReadingPlan = {
  batch: ReadingBatch
  issues: { line: number; message: string }[]
  skipped: number
  added: number
  alarms: number
}

const stamp =
  /^(\d{4})-(\d\d)-(\d\d)[T ]([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d{1,3})?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/i

export function observationTime(text: string) {
  const match = stamp.exec(text)
  if (!match) return NaN
  // Date.parse normalizes e.g. February 30. Reject it before applying an offset.
  const [, year, month, day] = match
  if (+month < 1 || +month > 12 || +day < 1 || +day > new Date(Date.UTC(+year, +month, 0)).getUTCDate())
    return NaN
  return Date.parse(text.replace(" ", "T").toUpperCase())
}

export function sensorsFor(twin: Twin) {
  return twin.studio.marks.filter((p): p is Pin => p.kind === "pin" && p.state === "sensor")
}

export function telemetryTemplate(twin: Twin) {
  return {
    heading: "Sensor readings",
    labels: ["Sensor ID", "Tag", "Sensor", "Observation UTC", "Value", "Unit"],
    rows: sensorsFor(twin).map((p) => [p.id, p.asset?.tag ?? "", p.label, "", "", p.unit]),
  }
}

const required = ["observation utc", "value", "unit"]
const identifiers = ["sensor id", "tag", "sensor"]
const optional = ["source", "received utc", "delay (s)"]
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/

export function reviewReadings(
  twin: Twin,
  stored: Sensors,
  text: string,
  now = Date.now(),
): ReadingPlan {
  const [head, ...rows] = parseSheet(text, "readings")
  const columns = head.fields.map((h) => h.trim().toLowerCase())
  if (
    new Set(columns).size !== columns.length ||
    columns.some((c) => ![...identifiers, ...required, ...optional].includes(c))
  ) {
    throw new Error("Use the template headers. Each column must have a unique name.")
  }
  if (!identifiers.some((h) => columns.includes(h)) || required.some((h) => !columns.includes(h)))
    throw new Error("Include Sensor ID, Tag or Sensor alongside Observation UTC, Value and Unit.")
  const pins = sensorsFor(twin)
  const issues: ReadingPlan["issues"] = []
  let added = 0,
    skipped = 0,
    alarms = 0,
    retire = 0
  const merged = new Map<string, { series: Series; seen: Map<number, number> }>()
  for (const { line, fields } of rows) {
    const problem = (message: string) => issues.push({ line, message })
    if (fields.length !== columns.length) {
      problem("The number of columns differs from the header.")
      continue
    }
    const get = (column: string) => unprefix(fields[columns.indexOf(column)] ?? "").trim()
    const id = get("sensor id"),
      tag = get("tag").toUpperCase(),
      label = get("sensor")
    const matching = pins.filter(
      (p) =>
        (!id || p.id === id) &&
        (!tag || p.asset?.tag.toUpperCase() === tag) &&
        (!label || p.label === label),
    )
    if (!(id || tag || label) || matching.length !== 1) {
      problem(
        matching.length > 1
          ? "Duplicate name. Specify a unique tag or sensor ID."
          : "No matching sensor. Check the ID, tag and name.",
      )
      continue
    }
    const p = matching[0]
    if (p.unit !== get("unit")) {
      problem("Expected " + (p.unit || "a blank unit") + " for " + p.label + ".")
      continue
    }
    const value = get("value")
    const v = Number(value)
    if (!decimal.test(value) || !Number.isFinite(v) || Math.abs(v) > 1e12) {
      problem("Use a number between −10¹² and 10¹².")
      continue
    }
    const time = observationTime(get("observation utc"))
    if (!Number.isSafeInteger(time) || time <= 0 || time > now) {
      problem("Use a past ISO timestamp with Z or a UTC offset.")
      continue
    }
    let group = merged.get(p.id)
    if (!group) {
      const history = stored[p.id]?.history ?? []
      group = {
        series: { pin: p.id, unit: p.unit, previous: history.at(-1)?.time ?? null, samples: [] },
        seen: new Map(history.map((r) => [r.time, r.value])),
      }
      merged.set(p.id, group)
    }
    if (group.seen.has(time)) {
      if (group.seen.get(time) === v) skipped++
      else problem("Another value has this sensor and timestamp. Resolve the conflict.")
      continue
    }
    if (time <= (group.series.previous ?? 0)) {
      problem("Older than the latest retained reading. Only newer observations can be appended.")
      continue
    }
    group.seen.set(time, v)
    group.series.samples.push({ time, value: v })
    added++
    if (isAlarm(p, v)) alarms++
  }
  const series: Series[] = []
  for (const { series: group } of merged.values()) {
    if (!group.samples.length) continue
    group.samples.sort((a, b) => a.time - b.time)
    retire += Math.max(0, (stored[group.pin]?.history.length ?? 0) + group.samples.length - 1000)
    series.push(group)
  }
  return { batch: { revision: twin.revision, series, retire }, added, skipped, issues, alarms }
}

// Run again inside a read/write transaction. A second tab can add an
// observation between the operator's preview and the commit.
export function applyReadings(twin: Twin, stored: Sensors, batch: ReadingBatch, received = Date.now()) {
  if (
    twin.sample ||
    twin.role === "viewer" ||
    twin.status !== "ready" ||
    batch.revision !== twin.revision
  )
    throw new Error("This twin changed or is read-only. Reopen it before importing.")
  const sensors = sensorsFor(twin)
  const next = { ...stored }
  const seen = new Set<string>()
  let imported = 0,
    retired = 0
  for (const group of batch.series) {
    const pin = sensors.find((s) => s.id === group.pin)
    if (!pin || group.unit !== pin.unit || seen.has(group.pin) || !group.samples.length)
      throw new Error("Check the sensor and unit on each row.")
    seen.add(group.pin)
    const history = stored[group.pin]?.history ?? []
    let last = history.at(-1)?.time ?? null
    if (last !== group.previous) throw new Error("New readings arrived. Review the file again.")
    const additions = group.samples.map(({ time, value }): Reading => {
      if (
        !Number.isSafeInteger(time) ||
        time <= (last ?? 0) ||
        time > received ||
        !Number.isFinite(value) ||
        Math.abs(value) > 1e12
      )
        throw new Error("Check values and observation times before importing.")
      last = time
      return { time, value, received, source: "import" }
    })
    imported += additions.length
    retired += Math.max(0, history.length + additions.length - 1000)
    next[pin.id] = {
      connected: stored[pin.id]?.connected ?? false,
      history: [...history, ...additions].slice(-1000),
    }
  }
  if (!imported || imported > 1000 || retired !== batch.retire)
    throw new Error("Observation counts changed. Review the file again.")
  return { next, result: { imported, retired, received } }
}
