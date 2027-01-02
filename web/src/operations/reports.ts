import { campusFor, campusNote } from "../campuses"
import { type Twin, type Sensors, type Vec, type Pin, saveFile, titleFile } from "../types"
import { spreadsheetText } from "./csv"
import { headings } from "./register"
import { answers } from "./inspection"
import { summary, orderStates, outcomes, condition, isLate, nextDue } from "./records"
import { comparison, prettyLength } from "./scale"
import { coverage } from "./coverage"
import { measureText, corners, polygon, dimensions } from "./geometry"

type Cell = string | number | null | undefined
type Table = { heading: string; labels: string[]; rows: Cell[][] }
const stamp = (ms?: number | null) => (ms ? new Date(ms).toISOString() : "")
const location = (point: Vec) => point.map((v) => v.toFixed(4)).join(" / ")
export function tables(twin: Twin, sensors: Sensors) {
  const { assets, orders, devices } = summary(twin, sensors)
  const studio = twin.studio
  const assetsTable: Table = {
    heading: "Asset register",
    labels: [...headings],
    rows: assets.map((p) => [
      p.asset.tag,
      p.label,
      p.asset.system,
      p.asset.zone,
      p.asset.criticality,
      p.asset.owner,
      nextDue(p),
      location(p.a),
      p.body,
    ]),
  }
  const work: Table = {
    heading: "Maintenance and inspections",
    labels: [
      "Tag",
      "Work required",
      "Priority",
      "Assigned to",
      "Due",
      "Status",
      "Repeat (days)",
      "Outcome",
      "Resolution",
      "Created UTC",
      "Closed UTC",
      "Record ID",
      "Follow-up of",
    ],
    rows: orders.map(({ pin, order: o }) => [
      pin.asset.tag,
      o.title,
      o.priority,
      o.assignee,
      o.due,
      isLate(o) ? "Overdue · " + orderStates[o.status] : orderStates[o.status],
      o.interval || "",
      o.result && outcomes[o.result],
      o.resolution,
      stamp(o.created),
      stamp(o.finished),
      o.id,
      o.followUpOf,
    ]),
  }
  const inspections: Table = {
    heading: "Inspection checklist",
    labels: ["Tag", "Order", "Due", "Check", "Finding", "Notes", "Order ID", "Item ID"],
    rows: orders.flatMap(({ pin, order }) =>
      (order.checks ?? []).map((c) => [
        pin.asset.tag,
        order.title,
        order.due,
        c.label,
        answers[c.state],
        c.note,
        order.id,
        c.id,
      ]),
    ),
  }
  const readings: Table = {
    heading: "Sensor summary",
    labels: ["Tag", "Sensor", "Latest", "Unit", "Low limit", "High limit", "State", "Last reading UTC"],
    rows: devices.map((p) => {
      const s = condition(p, sensors)
      return [p.asset?.tag, p.label, s.last?.value, p.unit, p.low, p.high, s.label, stamp(s.last?.time)]
    }),
  }
  const history: Table = {
    heading: "Readings",
    labels: ["Tag", "Sensor", "Observation UTC", "Value", "Unit", "Source", "Received UTC", "Delay (s)"],
    rows: devices.flatMap((p) =>
      (sensors[p.id]?.history ?? []).map((r) => [
        p.asset?.tag,
        p.label,
        stamp(r.time),
        r.value,
        p.unit,
        twin.sample ? "illustrative" : (r.source ?? "unknown"),
        stamp(r.received),
        r.received == null ? null : (r.received - r.time) / 1000,
      ]),
    ),
  }
  const measurements: Table = {
    heading: "Measurements",
    labels: ["Name", "Type", "Estimate", "Perimeter", "Scale", "Site length", "Difference (%)"],
    rows: studio.marks
      .filter((m) => m.kind !== "pin")
      .map((m) => {
        const diff = m.kind === "distance" && studio.scale ? comparison(m, studio.scale) : null
        return [
          m.label,
          m.kind,
          measureText(m, studio),
          m.kind === "area" ? dimensions(polygon(corners(m)).perimeter, studio) : "",
          studio.scale === null ? "Relative" : twin.sample ? "Illustrative" : "Calibrated",
          diff ? prettyLength(diff.expected, studio.unit) : "",
          diff ? Number(diff.percent.toFixed(3)) : null,
        ]
      }),
  }
  const notes: Table = {
    heading: "Site notes",
    labels: ["Name", "Status", "Notes", "Model XYZ"],
    rows: studio.marks
      .filter((m): m is Pin => m.kind === "pin" && m.state !== "sensor" && !m.asset)
      .map((m) => [m.label, m.state, m.body, location(m.a)]),
  }
  const views: Table = {
    heading: "Inspection route",
    labels: [
      "Stop",
      "View",
      "Mode",
      "Section",
      "Visible layers",
      "Camera XYZ",
      "Target XYZ",
      "Up vector",
      "Field of view (deg)",
      "Aspect ratio",
      "View ID",
    ],
    rows: (studio.views ?? []).map((v, i) => [
      i + 1,
      v.name,
      v.mode,
      v.section
        ? v.section.axis.toUpperCase() +
          " " +
          Number((v.section.value * 100).toFixed(2)) +
          "%" +
          (v.section.flipped ? " flipped" : "")
        : "None",
      Object.entries(v.layers)
        .filter(([, on]) => on)
        .map(([name]) => name)
        .join(", ") || "None",
      location(v.camera.position),
      location(v.camera.target),
      location(v.camera.up),
      v.camera.fov,
      v.camera.aspect,
      v.id,
    ]),
  }
  return { assets: assetsTable, work, inspections, readings, history, measurements, notes, views }
}

// Treat text fields as data even when opened by spreadsheet software.
export function csv(table: Table) {
  const cell = (value: Cell) => {
    if (typeof value === "number") return String(value)
    const text = String(value ?? "")
    const safe = spreadsheetText(text)
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  return (
    "\ufeff" + [table.labels, ...table.rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  )
}
export type TableId = keyof ReturnType<typeof tables>
export function downloadCSV(twin: Twin, sensors: Sensors, id: TableId) {
  saveFile(
    new Blob([csv(tables(twin, sensors)[id])], { type: "text/csv;charset=utf-8" }),
    titleFile(twin) + "-" + id + ".csv",
  )
}

const html = (v: Cell) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
function tableHTML(table: Table, omit: number[] = []) {
  const pick = (cells: Cell[]) => cells.filter((_, i) => !omit.includes(i))
  return table.rows.length
    ? `<h2>${html(table.heading)} <small>${table.rows.length}</small></h2><table><thead><tr>${pick(
        table.labels,
      )
        .map((v) => "<th>" + html(v) + "</th>")
        .join("")}</tr></thead><tbody>${table.rows
        .map(
          (row) =>
            "<tr>" +
            pick(row)
              .map((v) => "<td>" + html(v ?? "—") + "</td>")
              .join("") +
            "</tr>",
        )
        .join("")}</tbody></table>`
    : ""
}
export function report(twin: Twin, sensors: Sensors, issued = new Date()) {
  const { assets, work, inspections, readings, measurements, notes, views } = tables(twin, sensors)
  const campus = campusFor(twin)
  const { gap, notes: checks } = coverage(twin)
  const r = twin.result!
  const s = summary(twin, sensors)
  const scale =
    twin.studio.scale === null
      ? "Uncalibrated · relative units"
      : twin.sample
        ? campus
          ? "Estimated campus dimensions"
          : "Example dimensions"
        : twin.studio.scale.toPrecision(6) + " m per model unit"
  const stats = [
    [s.assets.length, "Registered assets"],
    [s.open.length, "Open work orders"],
    [s.overdue.length, "Overdue"],
    [s.alerts.length, "Sensor alerts"],
  ]
  const info = [
    [twin.category, "Site type"],
    [
      r.mode === "multi"
        ? r.registered + " of " + twin.photos.length + " aligned"
        : twin.sample
          ? campus
            ? "Public campus references"
            : "Designed example"
          : "Single-photo estimate",
      "Source",
    ],
    [r.error == null ? "—" : r.error.toFixed(2) + " px", "Reprojection error"],
    [gap === null ? "—" : gap + "°", "Largest camera gap"],
    [scale, "Scale"],
  ]
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>${html(twin.name)} · Inspection report</title><style>
 @page{size:A4 landscape;margin:14mm}*{box-sizing:border-box}body{color:#222335;font:14px/1.5 system-ui,sans-serif;margin:0 auto;max-width:1210px;padding:32px 38px;overflow-wrap:anywhere}header{display:flex;justify-content:space-between;align-items:center;border-top:5px solid #6349d7;padding-top:14px;color:#5e48c8}header b{font-size:20px;letter-spacing:-.6px}small,footer{font-size:12px;color:#5b6178}h1{font-size:35px;letter-spacing:-1.4px;margin:16px 0 0}h2{font-size:17px;break-after:avoid;letter-spacing:-.4px;margin:25px 0 10px}section{display:flex;gap:16px;border:1px solid #dad9e6;border-radius:9px;padding:15px;margin:20px 0}section div{flex:1}section b{display:block;font-size:24px;color:#503dc1}aside{padding:10px 0;border-bottom:1px solid #d7d7e4}aside span{display:inline-block;padding:0 19px 8px 0}aside small{display:block}table{width:100%;border-collapse:collapse;table-layout:auto;font-size:12px;text-align:left}th{background:#efedf8;color:#403667}tr{break-inside:avoid}td,th{padding:8px 7px;vertical-align:top;max-width:180px;border-bottom:1px solid #e1e2e9;white-space:pre-wrap}footer{border-top:1px solid #d7d7e4;margin-top:24px;padding-top:12px}p{margin:4px 0}ul{margin:10px 0} @media print{body{padding:0;font-size:10pt;max-width:none}td,th{font-size:8pt;padding:5px}section{break-inside:avoid}h1{font-size:24pt}} @media(max-width:700px){body{padding:15px}section{flex-wrap:wrap}section div{min-width:42%}}</style></head><body>
 <header><b>TwinSpace</b><small>Inspection report · ${html(issued.toISOString().replace("T", " ").slice(0, 16))} UTC</small></header>
 <h1>${html(twin.name)}</h1>${twin.sample ? "<p>Illustrative sample data</p>" : ""}
 <section>${stats.map(([n, label]) => "<div><b>" + n + "</b>" + label + "</div>").join("")}</section>
 <aside>${info.map(([value, label]) => "<span><small>" + label + "</small>" + html(value) + "</span>").join("")}</aside>
 <ul>${checks.map((t) => "<li>" + html(t) + "</li>").join("")}</ul>
 ${tableHTML(assets, [7])}${tableHTML(work, [9, 11, 12])}${tableHTML(inspections, [6, 7])}${tableHTML(readings)}${tableHTML(measurements)}${tableHTML(notes)}${tableHTML(views, [5, 6, 7, 8, 9, 10])}
 <footer>${campus ? "Independent campus illustration. No official verification is implied." : "Photographic geometry is an estimate. Check critical dimensions and equipment condition on site. Camera gaps describe viewpoints around the center. Sensor readings and work records cover this project only."} Revision ${html(twin.revision)}.</footer></body></html>`
}
export function downloadReport(twin: Twin, sensors: Sensors) {
  saveFile(
    new Blob([report(twin, sensors)], { type: "text/html;charset=utf-8" }),
    titleFile(twin) + "-inspection.html",
  )
}

// Export annotation geometry in a right-handed local frame, with CAD Z up.
// Use metres for calibrated data, regardless of the display preference.
export function dxf(twin: Twin) {
  const scale = twin.studio.scale ?? 1
  const out: string[] = []
  const pair = (code: number, value: string | number) => out.push(String(code), String(value))
  const vector = (v: Vec, base = 10) => {
    const [x, y, z] = v.map((n) => Number((n * scale).toFixed(7)))
    pair(base, x)
    pair(base + 10, -z)
    pair(base + 20, y)
  }
  const entity = (type: string, layer: string) => {
    pair(0, type)
    pair(8, layer)
  }
  const clean = (name: string) =>
    name
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/[^\x20-\x7e]/g, (c) => "\\U+" + c.charCodeAt(0).toString(16).padStart(4, "0"))
      .slice(0, 245)
  pair(0, "SECTION")
  pair(2, "HEADER")
  if (campusFor(twin)) pair(999, campusNote)
  pair(9, "$ACADVER")
  pair(1, "AC1009")
  pair(9, "$INSUNITS")
  pair(70, twin.studio.scale === null ? 0 : 6)
  pair(0, "ENDSEC")
  pair(0, "SECTION")
  pair(2, "TABLES")
  const layers = ["0", "TS_ASSET", "TS_SENSOR", "TS_NOTE", "TS_DISTANCE", "TS_AREA", "TS_LABEL"]
  pair(0, "TABLE")
  pair(2, "LAYER")
  pair(70, layers.length)
  layers.forEach((name, i) => {
    pair(0, "LAYER")
    pair(2, name)
    pair(70, 0)
    pair(62, [7, 5, 1, 6, 3, 4, 7][i])
    pair(6, "CONTINUOUS")
  })
  pair(0, "ENDTAB")
  pair(0, "ENDSEC")
  pair(0, "SECTION")
  pair(2, "ENTITIES")
  for (const m of twin.studio.marks) {
    if (m.kind === "pin") {
      entity("POINT", m.state === "sensor" ? "TS_SENSOR" : m.asset ? "TS_ASSET" : "TS_NOTE")
      vector(m.a)
    } else if (m.kind === "distance") {
      entity("LINE", "TS_DISTANCE")
      vector(m.a)
      vector(m.b, 11)
    } else {
      entity("POLYLINE", "TS_AREA")
      pair(66, 1)
      vector([0, 0, 0])
      pair(70, 9)
      for (const point of corners(m)) {
        entity("VERTEX", "TS_AREA")
        vector(point)
        pair(70, 32)
      }
      entity("SEQEND", "TS_AREA")
    }
    const label =
      m.kind === "pin"
        ? (m.asset ? m.asset.tag + " / " : "") + m.label
        : m.label + " / " + measureText(m, twin.studio)
    entity("TEXT", "TS_LABEL")
    vector(m.a)
    pair(40, Number((0.078 * scale).toPrecision(7)))
    pair(1, clean(label))
  }
  pair(0, "ENDSEC")
  pair(0, "EOF")
  return out.join("\r\n") + "\r\n"
}
export function downloadCAD(twin: Twin) {
  saveFile(new Blob([dxf(twin)], { type: "application/dxf" }), titleFile(twin) + "-annotations.dxf")
}
