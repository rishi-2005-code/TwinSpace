import type { Pin, Reading } from "../types"
import { isAlarm } from "./records"

export const horizons = [
  { name: "1 hour", ms: 3600000 },
  { name: "24 hours", ms: 86400000 },
  { name: "7 days", ms: 7 * 86400000 },
  { name: "All retained", ms: 0 },
]
export type Episode = {
  start: number
  end: number
  peak: number
  direction: "high" | "low"
  count: number
  latest: boolean
}
export function analyze(pin: Pin, history: Reading[], windowMs = 0, now = Date.now()) {
  const readings = history
    .filter((r) => !windowMs || r.time >= now - windowMs)
    .sort((a, b) => a.time - b.time)
  const limit = pin.staleMinutes ? pin.staleMinutes * 60000 : Infinity
  let sum = 0,
    alarms = 0,
    gaps = 0,
    min = Infinity,
    max = -Infinity
  const runs: Reading[][] = [],
    episodes: Episode[] = []
  let episode: Episode | undefined
  for (const [i, r] of readings.entries()) {
    const gap = i !== 0 && r.time - readings[i - 1].time > limit
    if (gap) gaps++
    if (!i || gap) {
      runs.push([])
      episode = undefined
    }
    runs.at(-1)!.push(r)
    min = Math.min(min, r.value)
    max = Math.max(max, r.value)
    sum += r.value
    if (!isAlarm(pin, r.value)) {
      episode = undefined
      continue
    }
    alarms++
    const direction = pin.high !== null && r.value > pin.high ? "high" : "low"
    if (!episode || episode.direction !== direction) {
      episode = { start: r.time, end: r.time, peak: r.value, direction, count: 0, latest: false }
      episodes.push(episode)
    }
    episode.count++
    episode.end = r.time
    episode.peak =
      direction === "high" ? Math.max(episode.peak, r.value) : Math.min(episode.peak, r.value)
    episode.latest = i === readings.length - 1
  }
  const first = readings[0],
    last = readings.at(-1)
  return {
    readings,
    runs,
    episodes,
    gaps,
    alarms,
    min: last ? min : null,
    max: last ? max : null,
    mean: last ? sum / readings.length : null,
    change: first && last ? last.value - first.value : null,
  }
}

export function chartScale(pin: Pin, readings: Reading[]) {
  if (!readings.length) return null
  const times = readings.map((r) => r.time)
  const values = readings.map((r) => r.value)
  if (pin.low !== null) values.push(pin.low)
  if (pin.high !== null) values.push(pin.high)
  const start = Math.min(...times),
    end = Math.max(...times)
  const min = Math.min(...values),
    max = Math.max(...values)
  const pad = (max - min) * 0.09 || Math.max(0.5, Math.abs(min) * 0.01)
  return {
    start,
    end,
    min,
    max,
    x: (t: number) => (start === end ? 0.5 : (t - start) / (end - start)),
    y: (n: number) => (max + pad - n) / (max - min + 2 * pad),
  }
}

export function episodeTable(pin: Pin, episodes: Episode[], sample = false) {
  return {
    heading: "Threshold events",
    labels: [
      "Asset tag",
      "Sensor",
      "Direction",
      "Limit",
      "Extreme reading",
      "Unit",
      "First outside (UTC)",
      "Last outside (UTC)",
      "Reading count",
      "Includes latest",
      "Data",
    ],
    rows: episodes.map((event) => [
      pin.asset?.tag,
      pin.label,
      event.direction,
      event.direction === "low" ? pin.low : pin.high,
      event.peak,
      pin.unit,
      new Date(event.start).toISOString(),
      new Date(event.end).toISOString(),
      event.count,
      event.latest ? "yes" : "no",
      sample ? "illustrative" : "observed",
    ]),
  }
}
