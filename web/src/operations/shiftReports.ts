import { csv, html } from "./reports"
import { lossNames, losses, oee, percentage, type Shift } from "./shifts"
import { type Twin, titleFile, saveFile } from "../types"

const iso = (time: number) => new Date(time).toISOString()
const ratio = (n: number | null) => (n === null ? null : Number((100 * n).toFixed(4)))
export function shiftSheet(twin: Twin, entries: Shift[]) {
  return {
    heading: "Shift handovers",
    labels: [
      "Site",
      "Data",
      "No.",
      "Shift ID",
      "Line",
      "Start UTC",
      "End UTC",
      "Site UTC offset min",
      "Outgoing",
      "Incoming",
      "Notes",
      "Recorded UTC",
      "Account or source",
      "Recorded revision",
      "Received by",
      "Receipt UTC",
      "Receipt account or source",
      "Equipment",
      "Flagged",
      "Open work",
      "Overdue",
      "Unlinked findings",
      "Sensor alarms",
      "Missing or stale readings",
      "Planned min",
      "Run min",
      "Stopped min",
      ...losses.map((k) => lossNames[k] + " min"),
      "Ideal s/unit",
      "Units",
      "Rejected",
      "Good units",
      "Availability %",
      "Performance %",
      "Quality %",
      "OEE %",
      "Flagged locations (first 24)",
    ],
    rows: entries.map((s) => {
      const x = s.input,
        site = s.snapshot,
        p = x.production,
        r = p ? oee([p]) : null
      return [
        twin.name,
        twin.sample ? "Sample" : "Project",
        s.sequence,
        x.id,
        x.line,
        iso(x.start),
        iso(x.end),
        x.utcOffset,
        x.fromTeam,
        x.toTeam,
        x.notes,
        iso(s.time),
        s.actor,
        x.revision,
        s.receipt?.name,
        s.receipt ? iso(s.receipt.time) : null,
        s.receipt?.actor,
        site.stations,
        site.flagged,
        site.open,
        site.overdue,
        site.findings,
        site.alarms,
        site.gaps,
        p?.planned,
        r?.run,
        r?.down,
        ...losses.map((k) => p?.losses[k]),
        p?.cycle,
        r?.total,
        r?.rejected,
        r?.good,
        ratio(r?.availability ?? null),
        ratio(r?.performance ?? null),
        ratio(r?.quality ?? null),
        ratio(r?.overall ?? null),
        site.items
          .map((f) =>
            [
              f.tag,
              ...f.reasons,
              f.task,
              f.assignee,
              f.due,
              f.reading ? f.reading.value + " " + f.reading.unit + " @ " + iso(f.reading.time) : "",
            ]
              .filter(Boolean)
              .join(" · "),
          )
          .join("\n"),
      ]
    }),
  }
}
export function downloadShifts(t: Twin, items: Shift[]) {
  saveFile(
    new Blob([csv(shiftSheet(t, items))], { type: "text/csv;charset=utf-8" }),
    titleFile(t) + "-shifts.csv",
  )
}

export function shiftReport(twin: Twin, entry: Shift) {
  const { input: x, snapshot: summary, receipt } = entry,
    prod = x.production
  const cells = (items: (string | number)[], tag = "td") =>
    "<tr>" + items.map((v) => "<" + tag + ">" + html(v) + "</" + tag + ">").join("") + "</tr>"
  const pair = (key: string, value: string | number) => cells([key, value])
  const r = prod ? oee([prod]) : null
  const section = twin.sample ? "Sample handover" : "Shift handover"
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; style-src &#39;unsafe-inline&#39;"><meta name="viewport" content="width=device-width,initial-scale=1">',
    "<title>" + html(twin.name + " · " + section + " " + entry.sequence) + "</title>",
    "<style>body{font:14px/1.5 system-ui,sans-serif;color:#232438;max-width:980px;margin:3% auto;padding:1em;overflow-wrap:anywhere}h1{font-size:26px;margin:.3em 0}h2{font-size:17px;margin-top:1.5em;break-after:avoid}b,h2{color:#453399}p{white-space:pre-wrap}table{border-collapse:collapse;width:100%;font-size:13px;white-space:pre-line}td,th{text-align:left;padding:8px;border:1px solid #ddd;vertical-align:top}tr{break-inside:avoid}th{background:#f6f5ff}small{color:#47495c} @media print{body{margin:0;padding:0;font-size:10pt}td,th{font-size:9pt} @page{margin:15mm}}</style></head><body>",
    "<b>TwinSpace · " + section + " #" + entry.sequence + "</b>",
    "<h1>" + html(twin.name) + " / " + html(x.line) + "</h1>",
    "<p>" + html(x.fromTeam) + " → " + html(x.toTeam) + "</p>",
    "<table>" +
      pair("Shift in UTC", iso(x.start) + " – " + iso(x.end)) +
      pair("Recorded", iso(entry.time) + " · " + entry.actor + " · Revision " + x.revision) +
      pair(
        "Receipt",
        receipt ? receipt.name + " · " + iso(receipt.time) + " · " + receipt.actor : "Awaiting receipt",
      ) +
      "</table>",
    "<h2>Handover notes</h2><p>" + html(x.notes) + "</p>",
    prod && r
      ? "<h2>Production · OEE " +
        percentage(r.overall) +
        "</h2><table>" +
        pair("Planned / run / stopped", r.minutes + " / " + r.run + " / " + r.down + " min") +
        pair("Ideal cycle", prod.cycle + " seconds per unit") +
        pair("Output", prod.total + " total · " + r.good + " good · " + r.rejected + " rejected") +
        pair(
          "Availability / performance / quality",
          [r.availability, r.performance, r.quality].map(percentage).join(" / "),
        ) +
        pair("Stopped minutes", losses.map((k) => lossNames[k] + " " + r.stops[k]).join(" · ")) +
        "</table><small>OEE uses ideal seconds of good output divided by planned production seconds. Dashes indicate an undefined ratio.</small>"
      : "",
    "<h2>Site conditions at handover</h2>",
    "<p>" +
      summary.flagged +
      " of " +
      summary.stations +
      " locations flagged · " +
      summary.open +
      " open work orders · " +
      summary.overdue +
      " overdue · " +
      summary.findings +
      " unlinked findings · " +
      summary.alarms +
      " sensor alarms · " +
      summary.gaps +
      " missing or stale readings</p>",
    summary.items.length
      ? "<table><thead>" +
        cells(["Tag & location", "Concerns", "Reading in UTC", "Work & assignee"], "th") +
        "</thead><tbody>" +
        summary.items
          .map((f) =>
            cells([
              [...new Set([f.tag, f.label, f.zone].filter(Boolean))].join("\n"),
              f.reasons.join("\n"),
              f.reading ? f.reading.value + " " + f.reading.unit + "\n" + iso(f.reading.time) : "—",
              [f.task, f.due, f.assignee].filter(Boolean).join("\n") || "—",
            ]),
          )
          .join("") +
        "</tbody></table>"
      : "",
    "<p><small>Showing " +
      summary.items.length +
      " of " +
      summary.flagged +
      " flagged locations when saved. Review current site conditions before work. Times are UTC. The file includes operational notes and names.</small></p></body></html>",
  ].join("")
}
export function downloadShift(twin: Twin, entry: Shift) {
  saveFile(
    new Blob([shiftReport(twin, entry)], { type: "text/html;charset=utf-8" }),
    titleFile(twin) + "-handover-" + entry.sequence + ".html",
  )
}
