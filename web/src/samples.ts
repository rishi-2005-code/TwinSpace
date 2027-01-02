import { suggestedRooms } from "./walk/rooms"
import { inspectionTemplate } from "./operations/inspection"
import { addDays, isoDay } from "./operations/records"
import data from "./samples.json"
import type { Category, Pin, Twin, Vec, Sensors, SavedView } from "./types"

const scenes: [keyof typeof data, string, Category, [Vec, string, string][]][] = [
  [
    "foundry",
    "Northline Works",
    "Industrial",
    [
      [[-8.5, 3.42, 13.55], "Main entrance", "Visitor access to the two-storey office wing."],
      [
        [13.7, 8.44, -4.57],
        "Ventilation unit",
        "Three roof fans above the loading hall. Check access before maintenance.",
      ],
      [[-6.05, 11.95, 4.15], "Roof monitor", "Raised ridge vent above the central production bay."],
      [[15.54, 7.15, 2.55], "Solar array", "Roof-mounted array on the loading hall. Inverter output."],
      [[19.21, 3.18, 4.8], "Dock door 1", "Sectional loading door at the east end of the hall."],
      [[-15.505, 8.85, 9.6], "Office air handler", "Supply air temperature for the office wing."],
    ],
  ],
  [
    "villa",
    "Solstice House",
    "Residential",
    [
      [[-4.28, 1.89, 1.59], "Front door", "Timber entrance beside the garage."],
      [[5.45, 0.42, 6.24], "Pool", "The terrace wraps around a sunken pool."],
    ],
  ],
  [
    "atrium",
    "Meridian Tower",
    "Commercial",
    [
      [[0, 3.83, 10.77], "Main lobby", "Covered entrance from the south plaza."],
      [[12.67, 12.76, 3.59], "Garden terrace", "Landscaped setback above the podium."],
    ],
  ],
]

function inspectionRoute(marks: Pin[]): SavedView[] {
  const stops: [string, Vec][] = [
    ["Visitor entrance", [-2.8, 1.8, 9.2]],
    ["Loading hall ventilation", [5.5, 6.4, 2.5]],
    ["Roof monitor", [0.2, 9.1, 3.2]],
  ]
  return stops.map(([name, offset], i) => {
    const target = marks[i].a
    return {
      name,
      id: "sample-stop-" + i,
      mode: "model",
      section: null,
      layers: { grid: false, cameras: false, shadows: true, pins: true },
      camera: {
        position: target.map((n, j) => n + offset[j]) as Vec,
        target,
        up: [0, 1, 0],
        fov: 24,
        aspect: 1.45,
      },
    }
  })
}

export const examples: Twin[] = scenes.map(([id, name, category, annotations]) => {
  const { faces, points, scale, offset, bounds, size } = data[id]
  const marks: Pin[] = annotations.map(([coords, label, body], i) => ({
    id: id + i,
    kind: "pin",
    a: coords.map((v, k) => (v - offset[k]) / scale) as Vec,
    label,
    body,
    state: "info",
    unit: "",
    low: null,
    high: null,
  }))
  if (id === "foundry") {
    marks[1] = { ...marks[1], state: "sensor", unit: "°C", low: 16, high: 29, staleMinutes: 30 }
    marks[3] = { ...marks[3], state: "sensor", unit: "kW", low: 0, high: 5, staleMinutes: 15 }
    marks[5] = { ...marks[5], state: "sensor", unit: "°C", low: 16, high: 27, staleMinutes: 15 }
    const today = isoDay()
    const units = [
      ["ENT-01", "Structure", "Office wing", "Site team", "normal", "Check entry hardware", 7],
      ["AHU-02", "HVAC", "Loading hall", "Maintenance", "high", "Inspect roof fans", -2],
      ["RFM-03", "Structure", "Production bay", "Facilities", "normal", "Check roof seals", 14],
      ["PV-04", "Electrical", "Loading hall", "Energy team", "normal", "Check inverter connection", 0],
      ["DOCK-01", "Mechanical", "Loading hall", "Facilities", "high", "Review door seals", -1],
      ["AHU-01", "HVAC", "Office wing", "Maintenance", "critical", "Review supply air alarm", 0],
    ] as const
    units.forEach(([tag, system, zone, owner, criticality, title, offset], i) => {
      marks[i].asset = {
        tag,
        system,
        zone,
        owner,
        criticality,
        orders: [
          {
            id: "example-task-" + i,
            title,
            due: addDays(today, offset),
            priority: criticality,
            status: i === 0 ? "active" : "open",
            created: Date.now() - 7 * 86400000,
            finished: null,
            resolution: "",
            assignee: owner,
            result: null,
            interval: i === 1 ? 30 : 90,
            checks: i === 1 ? inspectionTemplate(system) : [],
          },
        ],
      }
    })
    const door = marks[4].asset!.orders[0]
    door.status = "closed"
    door.result = "attention"
    door.finished = Date.now() - 86400000
    door.interval = 0
    door.resolution = "Lower seal split. Schedule a replacement."
    door.checks = [
      { id: "frame", label: "Frame condition", state: "passed", note: "" },
      { id: "weather", label: "Bottom seal intact", state: "failed", note: "Split near corner" },
    ]
    marks[2].asset!.orders = []
  }
  return {
    id,
    name,
    category,
    status: "ready",
    stage: "Ready",
    progress: 100,
    revision: 0,
    created: 0,
    updated: 0,
    sample: true,
    error: null,
    photos: [],
    studio: {
      rooms: suggestedRooms({ category }),
      scale,
      unit: "m",
      marks,
      views: id === "foundry" ? inspectionRoute(marks) : [],
    },
    result: {
      mode: "example",
      registered: 0,
      cameras: [],
      error: null,
      tracks: 0,
      note: null,
      faces,
      points,
      bounds: bounds as [Vec, Vec],
      size,
      seconds: 0,
    },
  }
})

// The teaching dataset is created once on page load. It is never sent to a sensor endpoint.
export function exampleSensors(now = Date.now()): Sensors {
  return {
    foundry3: {
      connected: false,
      history: Array.from({ length: 40 }, (_, i) => ({
        time: now - (39 - i) * 300000 - 2400000,
        value: Math.round((2.4 + Math.cos(i / 10) * 1.6 + Math.sin(i / 4) / 3) * 100) / 100,
      })),
    },
    foundry5: {
      connected: false,
      history: Array.from({ length: 48 }, (_, i) => ({
        time: now - (47 - i) * 300000,
        value:
          Math.round((21 + Math.sin(i / 3) * 1.3 + Math.cos(i / 7) + Math.max(0, i - 33) * 0.67) * 10) /
          10,
      })),
    },
    foundry1: {
      connected: false,
      history: Array.from({ length: 80 }, (_, i) => ({
        time: now - (79 - i) * 300000 - (i < 38 ? 2700000 : 0),
        value:
          Math.round(
            (22 +
              Math.sin(i / 5) * 2.2 +
              Math.cos(i / 2) * 0.8 +
              (i >= 15 && i <= 21 ? 11 : 0) +
              (i >= 71 && i <= 74 ? 9 : 0)) *
              10,
          ) / 10,
      })),
    },
  }
}
