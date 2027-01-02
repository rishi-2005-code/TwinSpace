import { campusFor, campusNote } from "../campuses"
import type { Mark, Twin, Vec } from "../types"
import { distance } from "../types"
import { corners, polygon } from "./geometry"
import { nextDue, orderStates, outcomes, priorityWeight } from "./records"

// ISO 10303-21 strings are ASCII. Double apostrophes and escape backslashes,
// control characters and Unicode as UTF-16 hex so user text stays inside a field.
export function stepText(value: string) {
  const escaped = value.replaceAll("'", "''").replace(/[\\\u0000-\u001f\u007f-\uffff]+/g, (run) => {
    let codes = ""
    for (let i = 0; i < run.length; i++)
      codes += run.charCodeAt(i).toString(16).padStart(4, "0").toUpperCase()
    return "\\X2\\" + codes + "\\X0\\"
  })
  return "'" + escaped + "'"
}
const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$"
// Stable IFC compressed identifiers for repeated exports of the same project.
async function guid(project: string, key: string) {
  const data = new TextEncoder().encode("TwinSpace/IFC4/" + project + "/" + key)
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", data), 0, 16)
  bytes[6] = (bytes[6] & 15) | 128
  bytes[8] = (bytes[8] & 63) | 128
  let value = 0n
  for (const b of bytes) value = (value << 8n) | BigInt(b)
  let id = ""
  for (let i = 0; i < 22; i++) {
    id = alphabet[Number(value & 63n)] + id
    value >>= 6n
  }
  return "'" + id + "'"
}
function real(n: number) {
  if (!Number.isFinite(n)) throw new Error("Cannot export a non-finite coordinate.")
  const text = String(Number(n.toPrecision(9))).toUpperCase()
  const [m, e] = text.split("E")
  return m + (m.includes(".") ? "" : ".") + (e ? "E" + e : "")
}
const group = (items: string[]) => "(" + items.join(",") + ")"

// Only used with the application's own Y-up, untransformed model buffers.
// Each primitive contains contiguous float32 positions and uint32 triangle indices.
function meshParts(bytes: ArrayBuffer) {
  const header = new DataView(bytes)
  const jsonSize = header.getUint32(12, true)
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, jsonSize)))
  if (
    header.getUint32(0, true) !== 0x46546c67 ||
    data.meshes?.length !== 1 ||
    data.nodes?.length !== 1 ||
    data.nodes[0].scale
  )
    throw new Error("This model is incompatible with IFC export.")
  const arrays = (id: number, position: boolean) => {
    const access = data.accessors[id]
    const view = data.bufferViews[access.bufferView]
    if (
      access.type !== (position ? "VEC3" : "SCALAR") ||
      access.componentType !== (position ? 5126 : 5125) ||
      view.byteStride ||
      view.buffer !== 0
    )
      throw new Error("Unsupported mesh layout.")
    return [28 + jsonSize + (view.byteOffset ?? 0) + (access.byteOffset ?? 0), access.count] as const
  }
  const pieces: { xyz: Float32Array; ids: Uint32Array }[] = []
  for (const primitive of data.meshes[0].primitives) {
    const [x, n] = arrays(primitive.attributes.POSITION, true)
    const [i, m] = arrays(primitive.indices, false)
    const xyz = new Float32Array(bytes, x, 3 * n),
      ids = new Uint32Array(bytes, i, m)
    if (!n || !m || m % 3 !== 0 || ids.some((j) => j >= n)) throw new Error("Invalid triangle indices.")
    pieces.push({ xyz, ids })
  }
  return pieces
}

type Props = Record<
  string,
  string | number | null | undefined | { type: "IFCLENGTHMEASURE" | "IFCAREAMEASURE"; value: number }
>
export async function ifc(twin: Twin, bytes: ArrayBuffer, issued = new Date()) {
  const campus = campusFor(twin)
  const description = campus
    ? "TwinSpace illustrative campus study"
    : twin.sample
      ? "TwinSpace designed example"
      : "TwinSpace photographic reference geometry"
  const scale = twin.studio.scale
  if (!scale || !twin.result)
    throw new Error("Calibrate this twin with a known length before exporting IFC.")
  if (!crypto.subtle) throw new Error("Use HTTPS or localhost for IFC export.")
  const parts = meshParts(bytes)
  const id = (key: string) => guid(twin.id, key)
  const stamp = issued.toISOString().slice(0, 19)
  const data: BlobPart[] = [
    "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((" + stepText(description) + "),'2;1');\n",
    "FILE_NAME('TwinSpace.ifc','" +
      stamp +
      "',('TwinSpace'),('TwinSpace'),'TwinSpace 2','TwinSpace','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n",
  ]
  let number = 0,
    lines = ""
  function flush() {
    if (lines) {
      data.push(new Blob([lines]))
      lines = ""
    }
  }
  function line(s: string) {
    lines += s
    if (lines.length > 512 * 1024) flush()
  }
  function entity(value: string) {
    const key = "#" + ++number
    line(key + "=" + value + ";\n")
    return key
  }
  const text = stepText
  function point(x: number, y: number, z: number) {
    return "(" + real(x * scale!) + "," + real(-z * scale!) + "," + real(y * scale!) + ")"
  }
  const pt = (v: Vec) => entity("IFCCARTESIANPOINT(" + point(...v) + ")")
  const origin = pt([0, 0, 0])
  const axes = (origin: string) => entity("IFCAXIS2PLACEMENT3D(" + origin + ",$,$)")
  const frame = axes(origin)
  const placement = (parent: string, axis = frame) =>
    entity("IFCLOCALPLACEMENT(" + parent + "," + axis + ")")
  const context = entity("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-6," + frame + ",$)")
  const units = entity(
    "IFCUNITASSIGNMENT(" +
      group(
        [
          "LENGTHUNIT.,$,.METRE",
          "AREAUNIT.,$,.SQUARE_METRE",
          "VOLUMEUNIT.,$,.CUBIC_METRE",
          "PLANEANGLEUNIT.,$,.RADIAN",
        ].map((u) => entity("IFCSIUNIT(*,." + u + ".)")),
      ) +
      ")",
  )
  const project = entity(
    "IFCPROJECT(" +
      (await id("project")) +
      ",$," +
      text(twin.name) +
      ",$,$,$,$,(" +
      context +
      ")," +
      units +
      ")",
  )
  const siteLoc = placement("$"),
    buildingLoc = placement(siteLoc)
  const site = entity(
    "IFCSITE(" + (await id("site")) + ",$,'Local site',$,$," + siteLoc + ",$,$,.ELEMENT.,$,$,$,$,$)",
  )
  const building = entity(
    "IFCBUILDING(" +
      (await id("building")) +
      ",$," +
      text(twin.name) +
      ",$,$," +
      buildingLoc +
      ",$,$,.ELEMENT.,$,$,$)",
  )
  entity("IFCRELAGGREGATES(" + (await id("site-hierarchy")) + ",$,$,$," + project + ",(" + site + "))")
  entity(
    "IFCRELAGGREGATES(" + (await id("building-hierarchy")) + ",$,$,$," + site + ",(" + building + "))",
  )
  async function properties(element: string, key: string, fields: Props) {
    const entries = Object.entries(fields)
      .filter(([, v]) => v != null && v !== "")
      .map(([name, v]) => {
        const value =
          typeof v === "number"
            ? "IFCREAL(" + real(v) + ")"
            : typeof v === "object" && v
              ? v.type + "(" + real(v.value) + ")"
              : "IFCTEXT(" + text(String(v)) + ")"
        return entity("IFCPROPERTYSINGLEVALUE(" + text(name) + ",$," + value + ",$)")
      })
    if (!entries.length) return
    const props = entity(
      "IFCPROPERTYSET(" + (await id(key + "/props")) + ",$,'TwinSpace',$," + group(entries) + ")",
    )
    entity(
      "IFCRELDEFINESBYPROPERTIES(" +
        (await id(key + "/properties")) +
        ",$,$,$,(" +
        element +
        ")," +
        props +
        ")",
    )
  }
  function shape(label: string, type: string, reps: string[]) {
    const rep = entity(
      "IFCSHAPEREPRESENTATION(" +
        context +
        "," +
        text(label) +
        "," +
        text(type) +
        "," +
        group(reps) +
        ")",
    )
    return entity("IFCPRODUCTDEFINITIONSHAPE($,$,(" + rep + "))")
  }
  // Write in fixed-size chunks, avoiding an array of millions of STEP strings.
  const sets: string[] = []
  let faces = 0
  for (const { xyz, ids } of parts) {
    const coords = "#" + ++number
    line(coords + "=IFCCARTESIANPOINTLIST3D((")
    for (let i = 0; i < xyz.length; i += 3) line((i ? "," : "") + point(xyz[i], xyz[i + 1], xyz[i + 2]))
    line("));\n")
    const set = "#" + ++number
    line(set + "=IFCTRIANGULATEDFACESET(" + coords + ",$,.F.,(")
    for (let j = 0; j < ids.length; j += 3)
      line((j ? "," : "") + "(" + (ids[j] + 1) + "," + (ids[j + 1] + 1) + "," + (ids[j + 2] + 1) + ")")
    line("),$);\n")
    faces += ids.length / 3
    sets.push(set)
  }
  const body = shape("Body", "Tessellation", sets)
  const mesh = entity(
    "IFCBUILDINGELEMENTPROXY(" +
      (await id("surface")) +
      ",$," +
      stepText(campus ? "Illustrative campus" : twin.sample ? "Example surface" : "Captured surface") +
      "," +
      stepText(campus ? campusNote : "Estimated geometry. Confirm dimensions on site.") +
      "," +
      stepText(twin.sample ? "Illustration" : "Photographic reference") +
      "," +
      placement(buildingLoc) +
      "," +
      body +
      ",$,.USERDEFINED.)",
  )
  const contents = [mesh],
    tasks: string[] = []
  await properties(mesh, "surface", {
    Source: campus
      ? "Public campus references"
      : twin.sample
        ? "Designed sample"
        : twin.result.mode === "depth"
          ? "Single-view depth estimate"
          : "Multi-view reconstruction",
    Category: twin.category,
    Photos: twin.photos.length,
    Aligned: twin.result.registered,
    Triangles: faces,
    MetresPerModelUnit: scale,
    Coordinates: "Local Z up, no georeferencing",
    Revision: twin.revision,
  })
  async function annotate(m: Mark) {
    const key = "mark/" + m.id,
      global = await id(key)
    const props: Props = { Type: m.kind }
    let element: string
    if (m.kind === "pin") {
      const at = placement(buildingLoc, axes(pt(m.a)))
      const marker = shape("Reference", "GeometricSet", [entity("IFCGEOMETRICSET((" + origin + "))")])
      Object.assign(props, { Status: m.state, Notes: m.body })
      const a = m.asset
      if (m.state === "sensor")
        Object.assign(props, {
          Unit: m.unit,
          LowLimit: m.low,
          HighLimit: m.high,
          StaleMinutes: m.staleMinutes,
        })
      if (a) {
        element = entity(
          "IFCBUILDINGELEMENTPROXY(" +
            global +
            ",$," +
            text(m.label) +
            ",$,'Asset location'," +
            at +
            "," +
            marker +
            "," +
            text(a.tag) +
            ",.USERDEFINED.)",
        )
        Object.assign(props, {
          AssetTag: a.tag,
          System: a.system,
          Zone: a.zone,
          Responsible: a.owner,
          Criticality: a.criticality,
          NextDue: nextDue({ ...m, asset: a }),
        })
        for (const work of a.orders) {
          const wk = "order/" + work.id
          const task = entity(
            "IFCTASK(" +
              (await id(wk)) +
              ",$," +
              text(work.title) +
              ",$,$," +
              text(work.id) +
              ",$," +
              text(orderStates[work.status]) +
              ",$,.F.," +
              (1 + priorityWeight[work.priority]) +
              ",$,.MAINTENANCE.)",
          )
          tasks.push(task)
          entity(
            "IFCRELASSIGNSTOPROCESS(" +
              (await id(wk + "/assign")) +
              ",$,$,$,(" +
              element +
              "),$," +
              task +
              ",$)",
          )
          const inspection: Props = {}
          for (const [index, item] of (work.checks ?? []).entries()) {
            const field = "Check" + String(index + 1).padStart(2, "0")
            inspection[field + "Id"] = item.id
            inspection[field + "Prompt"] = item.label
            inspection[field + "Finding"] = item.state
            inspection[field + "Note"] = item.note
          }
          await properties(task, wk, {
            FollowUpOf: work.followUpOf,
            Assignee: work.assignee,
            Priority: work.priority,
            DueDate: work.due,
            RepeatDays: work.interval,
            CreatedUTC: new Date(work.created).toISOString(),
            FinishedUTC: work.finished == null ? null : new Date(work.finished).toISOString(),
            Outcome: work.result ? outcomes[work.result] : "",
            Resolution: work.resolution,
            ...inspection,
          })
        }
      } else {
        element = entity(
          "IFCANNOTATION(" + global + ",$," + text(m.label) + ",$,'Pin'," + at + "," + marker + ")",
        )
      }
    } else {
      const vertices = (m.kind === "area" ? corners(m) : [m.a, m.b]).map(pt)
      if (m.kind === "area") {
        vertices.push(vertices[0])
        const dimensions = polygon(corners(m))
        props.ProjectedArea = { type: "IFCAREAMEASURE", value: dimensions.area * scale! * scale! }
        props.Perimeter = { type: "IFCLENGTHMEASURE", value: dimensions.perimeter * scale! }
      } else {
        props.Length = { type: "IFCLENGTHMEASURE", value: distance(m.a, m.b) * scale! }
        if (m.referenceMetres) props.SiteLength = { type: "IFCLENGTHMEASURE", value: m.referenceMetres }
      }
      const path = entity("IFCPOLYLINE(" + group(vertices) + ")")
      const curve = entity("IFCGEOMETRICCURVESET((" + path + "))")
      const body = shape("Annotation", "GeometricCurveSet", [curve])
      element = entity(
        "IFCANNOTATION(" +
          global +
          ",$," +
          text(m.label) +
          ",$," +
          text(m.kind) +
          "," +
          placement(buildingLoc) +
          "," +
          body +
          ")",
      )
    }
    contents.push(element)
    await properties(element, key, props)
  }
  for (const m of twin.studio.marks) await annotate(m)
  if (tasks.length)
    entity(
      "IFCRELDECLARES(" + (await id("maintenance")) + ",$,$,$," + project + "," + group(tasks) + ")",
    )
  entity(
    "IFCRELCONTAINEDINSPATIALSTRUCTURE(" +
      (await id("contents")) +
      ",$,$,$," +
      group(contents) +
      "," +
      building +
      ")",
  )
  line("ENDSEC;\nEND-ISO-10303-21;\n")
  flush()
  return new Blob(data, { type: "application/x-step" })
}
