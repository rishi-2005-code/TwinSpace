import type { Sensors, Twin } from "../types"
import { actionOf, needsReview, siteStations, type Station } from "./site"

export const lossNames = {
  breakdown: "Equipment failure",
  setup: "Setup & changeover",
  supply: "Material shortage",
  quality: "Quality hold",
  other: "Other stops",
}
export type Loss = keyof typeof lossNames
export const losses = Object.keys(lossNames) as Loss[]
export const noLosses: Record<Loss, number> = { breakdown: 0, setup: 0, supply: 0, quality: 0, other: 0 }
export type Production = {
  planned: number
  losses: Record<Loss, number>
  cycle: number
  total: number
  rejected: number
}
export type ShiftInput = {
  id: string
  revision: number
  line: string
  start: number
  end: number
  utcOffset: number
  fromTeam: string
  toTeam: string
  notes: string
  production: Production | null
}
export type Shift = {
  sequence: number
  actor: string
  time: number
  input: ShiftInput
  snapshot: ReturnType<typeof equipmentSnapshot>
  receipt: { name: string; time: number; actor: string } | null
}
export type ShiftPage = { total: number; version: number; before: number | null; items: Shift[] }

export const downtime = (p: Production) => losses.reduce((n, k) => n + p.losses[k], 0)
export const percentage = (r: number | null) => (r === null ? "—" : (100 * r).toFixed(1) + "%")
export function oee(jobs: Production[]) {
  let minutes = 0,
    run = 0,
    ideal = 0,
    goodTime = 0,
    total = 0,
    rejected = 0
  const stops = { ...noLosses }
  for (const p of jobs) {
    minutes += p.planned
    run += p.planned - downtime(p)
    ideal += p.cycle * p.total
    goodTime += p.cycle * (p.total - p.rejected)
    total += p.total
    rejected += p.rejected
    for (const k of losses) stops[k] += p.losses[k]
  }
  // Ideal seconds weight quality when products have different cycle times.
  // The overall result equals ideal seconds of good output / planned seconds.
  return {
    minutes,
    run,
    down: minutes - run,
    total,
    rejected,
    good: total - rejected,
    stops,
    availability: minutes ? run / minutes : null,
    performance: run ? Math.min(1, ideal / (60 * run)) : null,
    quality: ideal ? goodTime / ideal : null,
    overall: minutes ? Math.min(1, goodTime / (60 * minutes)) : null,
  }
}

export function shiftError(input: ShiftInput, now = Date.now()) {
  const { line, start, end, fromTeam, toTeam, notes, production: p, utcOffset } = input
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end - start < 60000 ||
    end - start > 86400000
  )
    return "Enter a completed shift between 1 minute and 24 hours long."
  if (end > now) return "The end of this shift is still in the future."
  if (!Number.isInteger(utcOffset) || utcOffset < -720 || utcOffset > 840) return "Check your time zone."
  if ([line, fromTeam, toTeam].some((v) => !v.trim() || v.length > 80))
    return "Enter the line, outgoing team and incoming team."
  if (!notes.trim() || notes.length > 1600) return "Include handover notes up to 1,600 characters."
  if (!p) return ""
  if (!Number.isInteger(p.planned) || p.planned <= 0 || p.planned * 60000 > end - start)
    return "Planned minutes must fit within the shift. Exclude planned breaks."
  if (losses.some((k) => !Number.isInteger(p.losses[k]) || p.losses[k] < 0))
    return "Use whole, non-negative minutes for each loss."
  const run = p.planned - downtime(p)
  if (run < 0) return "Stops exceed the planned minutes. Count each stopped minute once."
  if (!Number.isFinite(p.cycle) || p.cycle <= 0 || p.cycle > 86400)
    return "Enter an ideal cycle in seconds per unit, greater than zero and up to 86,400."
  if ([p.total, p.rejected].some((n) => !Number.isInteger(n) || n < 0 || n > 100000000))
    return "Use whole unit counts from 0 to 100,000,000."
  if (p.rejected > p.total) return "Rejected units cannot exceed total units."
  if ((!run && p.total) || p.total * p.cycle > 60 * run + 1e-8)
    return "Performance exceeds 100%. Check the ideal cycle, output and stops."
  return ""
}
export const lineKey = (line: string) => line.trim().replace(/\s+/g, " ").toLowerCase()
export const overlaps = (a: ShiftInput, b: ShiftInput) =>
  lineKey(a.line) === lineKey(b.line) && a.end > b.start && a.start < b.end

export function equipmentSnapshot(stations: Station[]) {
  const pins = stations.filter(needsReview)
  return {
    stations: stations.length,
    open: stations.reduce((n, s) => n + s.work.length, 0),
    overdue: stations.reduce((n, s) => n + s.late.length, 0),
    findings: stations.reduce((n, s) => n + s.findings.length, 0),
    alarms: stations.filter((s) => s.sensor?.alarm).length,
    gaps: stations.filter((s) => s.sensor && (!s.sensor.last || s.sensor.stale || s.unavailable)).length,
    flagged: pins.length,
    items: pins.slice(0, 24).map((s) => {
      const r = s.sensor?.last
      const action = actionOf(s)
      return {
        pin: s.pin.id,
        tag: s.tag,
        label: s.pin.label,
        zone: s.pin.asset?.zone ?? "",
        urgent: s.status === "attention",
        reasons: [...s.concerns],
        reading: r ? { time: r.time, value: r.value, unit: s.pin.unit } : null,
        task: action?.title ?? "",
        due: action && action.status !== "closed" ? action.due : "",
        assignee: action?.assignee ?? "",
      }
    }),
  }
}
export function seal(
  twin: Twin,
  sensors: Sensors,
  input: ShiftInput,
  sequence: number,
  time = Date.now(),
): Shift {
  const problem = shiftError(input, time)
  if (problem) throw new Error(problem)
  if (input.revision !== twin.revision || twin.status !== "ready")
    throw new Error("This twin changed. Reopen the project before saving the handover.")
  const day = new Date(time + input.utcOffset * 60000).toISOString().slice(0, 10)
  return {
    sequence,
    actor: twin.sample ? "Example" : "On device",
    time,
    input: structuredClone(input),
    receipt: null,
    snapshot: equipmentSnapshot(siteStations(twin, sensors, false, time, day)),
  }
}
export function acknowledge(shift: Shift, name: string, now = Date.now()): Shift {
  const clean = name.trim()
  if (!clean || clean.length > 80) throw new Error("Enter a receiving operator, up to 80 characters.")
  const actor = shift.actor === "Example" ? "Example" : "On device"
  if (shift.receipt) {
    if (shift.receipt.name === clean && shift.receipt.actor === actor) return shift
    throw new Error("A receipt already exists. Refresh the shift log.")
  }
  return { ...shift, receipt: { actor, name: clean, time: Math.max(shift.time, now) } }
}
