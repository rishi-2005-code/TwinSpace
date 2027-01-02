import type { Sensors, Twin } from "../types"
import { shiftHistory } from "../backup/schema"
import { acknowledge, seal, overlaps, type Shift, type ShiftInput, type ShiftPage } from "./shifts"

// Sample records never use a project API. Keep them isolated and resettable,
// just like other edits to the teaching models.
const key = (id: string) => "sample-shifts-" + id
export function demoInput(twin: Twin, end: number): ShiftInput {
  return {
    id: "sample-shift",
    revision: twin.revision,
    line: "Packing line 1",
    fromTeam: "Team A",
    toTeam: "Team B",
    start: end - 28800000,
    end,
    utcOffset: -new Date().getTimezoneOffset(),
    notes:
      "Changeover finished. Review the office air temperature and the dock seal finding with maintenance.",
    production: {
      planned: 450,
      losses: { breakdown: 21, setup: 15, supply: 8, quality: 4, other: 2 },
      cycle: 12,
      total: 1870,
      rejected: 32,
    },
  }
}
export function sampleLog(twin: Twin, sensors: Sensors, now = Date.now()) {
  const raw = localStorage.getItem(key(twin.id))
  return raw
    ? shiftHistory(JSON.parse(raw))
    : twin.id === "foundry"
      ? [seal(twin, sensors, demoInput(twin, Math.floor(now / 60000) * 60000 - 28800000), 1, now)]
      : []
}
export function samplePage(entries: Shift[]): ShiftPage {
  return {
    items: entries,
    before: null,
    total: entries.length,
    version: entries.length + entries.filter((s) => s.receipt).length,
  }
}
export function recordSample(
  twin: Twin,
  sensors: Sensors,
  loaded: Shift[],
  action: ShiftInput | { receive: string; name: string },
) {
  const raw = localStorage.getItem(key(twin.id))
  const latest = raw ? shiftHistory(JSON.parse(raw)) : loaded
  let result: Shift[]
  if ("receive" in action) {
    if (!latest.some((s) => s.input.id === action.receive))
      throw new Error("Refresh to get current sample data.")
    result = latest.map((s) => (s.input.id === action.receive ? acknowledge(s, action.name) : s))
  } else {
    if (latest.some((s) => overlaps(s.input, action)))
      throw new Error("Another sample shift overlaps this time on the same line.")
    result = [seal(twin, sensors, action, latest.length + 1), ...latest]
  }
  localStorage.setItem(key(twin.id), JSON.stringify(shiftHistory(result)))
  return samplePage(result)
}
