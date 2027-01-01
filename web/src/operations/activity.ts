import type { ActivityEntry, Twin } from "../types"
import { isoDay } from "./records"

export interface LogFilter {
  query: string
  action: string
  start: string
  end: string
}
export function logSlice(log: ActivityEntry[], filter: LogFilter) {
  const query = filter.query.trim().toLowerCase()
  return log.filter((e) => {
    const local = isoDay(new Date(e.time))
    return (
      (!filter.action || filter.action === e.action) &&
      (!filter.start || filter.start <= local) &&
      (!filter.end || local <= filter.end) &&
      [e.actor, e.summary, e.action].join(" ").toLowerCase().includes(query)
    )
  })
}
export function logTable(twin: Twin, log: ActivityEntry[]) {
  return {
    heading: "Project activity",
    labels: ["Site", "Site ID", "Event ID", "Time UTC", "Actor", "Action", "Summary"],
    rows: log.map((e) => [
      twin.name,
      twin.id,
      e.id,
      new Date(e.time).toISOString(),
      e.actor,
      e.action,
      e.summary,
    ]),
  }
}
