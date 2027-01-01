import type { Twin, AssetPin, Order } from "../types"
import { saveFile } from "../types"
import { ordersOf } from "./records"
export type Appointment = { twin: Twin; pin: AssetPin; order: Order }

export const schedule = (twins: Twin[]): Appointment[] =>
  twins.flatMap((twin) =>
    ordersOf(twin.studio)
      .filter(({ order }) => order.status !== "closed")
      .map((entry) => ({ twin, ...entry })),
  )

// RFC 5545 folding counts UTF-8 octets and includes the continuation space.
const encoder = new TextEncoder()
function fold(line: string) {
  let chunk = "",
    out = "",
    size = 0
  for (const point of line) {
    const width = encoder.encode(point).length
    if (size + width > 75) {
      out += chunk + "\r\n"
      chunk = " "
      size = 1
    }
    chunk += point
    size += width
  }
  return out + chunk
}
function text(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/[\\,;]/g, (c) => "\\" + c)
    .replace(/\r\n?|\n/g, "\\n")
}

export function calendar(items: Appointment[], at = new Date()) {
  const stamp = at.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z"
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TwinSpace//Maintenance//EN",
    "CALSCALE:GREGORIAN",
  ]
  for (const { twin, pin, order } of items) {
    if (order.status === "closed") continue
    const area = [twin.name, pin.asset.zone, pin.asset.tag].filter(Boolean).join(" · ")
    const details = [
      pin.label,
      order.assignee && "Assigned to " + order.assignee,
      order.priority + " priority",
      order.interval && "Next order scheduled after completion in TwinSpace",
      ...(order.checks ?? []).map((c) => "• " + c.label),
    ]
      .filter(Boolean)
      .join("\n")
    lines.push(
      "BEGIN:VEVENT",
      "UID:" + encodeURIComponent(twin.id) + "." + encodeURIComponent(order.id) + "@twinspace.local",
      "DTSTAMP:" + stamp,
      "SEQUENCE:" + Math.max(0, Math.trunc(twin.revision)),
      "DTSTART;VALUE=DATE:" + order.due.replaceAll("-", ""),
      "DURATION:P1D",
      "SUMMARY:" + text((twin.sample ? "[Sample] " : "") + pin.asset.tag + " · " + order.title),
      "LOCATION:" + text(area),
      "DESCRIPTION:" + text(details),
      "PRIORITY:" + { critical: 1, high: 3, normal: 5, low: 9 }[order.priority],
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    )
  }
  return [...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n"
}
export function saveCalendar(items: Appointment[], name: string) {
  const blob = new Blob([calendar(items)], { type: "text/calendar;charset=utf-8" })
  saveFile(blob, name + "-maintenance.ics")
}
