// Coordinates are in the illustrated site drawings' design metres, never GPS.
// Keep the landmarks independent of user-editable pins and room ordering.
import data from "./samples.json"
import type { Twin, Vec, SavedView } from "./types"
import type { Room, Furnishing } from "./walk/rooms"

export type Stop = {
  key: string
  title: string
  detail: string
  target: Vec
  from: [number, number]
  pitch?: number
  // Door anchor and floor of the arrival path. Visit points intentionally
  // stand a few metres back, so the entrance is in front of the camera.
  room?: {
    name: string
    use: Furnishing
    size: [number, number]
    door: [number, number]
  }
  pin?: boolean
}
export type Campus = {
  id: "rgipt-jais" | "eib-bengaluru"
  name: string
  location: string
  aliases: string
  about: string
  references: [string, string][]
  stops: Stop[]
}

export const campusNote =
  "Illustrative study based on public references. Site layout, dimensions, doors and interiors are estimated. Unsuitable for navigation or engineering."

export const campuses: Campus[] = [
  {
    id: "rgipt-jais",
    name: "RGIPT Jais",
    location: "Jais, Amethi, Uttar Pradesh",
    aliases: "Rajiv Gandhi Institute of Petroleum Technology UP",
    about:
      "RGIPT’s campus gallery shows the circular plaza, round academic windows, Vivekanand Auditorium and hostel court. The institute places the Central Library in RG Plaza. This study brings selected landmarks together in a compact walk.",
    references: [
      ["Campus gallery", "https://www.rgipt.ac.in/en/page/campus-view"],
      ["Central Library", "https://rgipt.ac.in/article/en/central-library"],
      ["Hostels", "https://rgipt.ac.in/en/page/hostels-"],
      [
        "Computing facilities",
        "https://rgipt.ac.in/en/article/centre-for-computation-and-information-system",
      ],
    ],
    stops: [
      {
        key: "plaza",
        title: "RG Plaza",
        detail:
          "Look up at the continuous curved facade, then walk between the columns to the inner courtyard.",
        target: [0, 15.6, 23.11],
        from: [0, 41],
        pitch: 0.178,
        pin: true,
      },
      {
        key: "library",
        title: "Central Library",
        detail:
          "The library is in RG Plaza. Its courtyard entrance, stacks and reading desks are estimated.",
        target: [-11, 3.88, 0],
        from: [-3.2, 0],
        room: { name: "Central Library", use: "Library", size: [9.2, 10.2], door: [-11.12, 0] },
      },
      {
        key: "auditorium",
        title: "Vivekanand Auditorium",
        detail:
          "The high slotted facade follows the campus gallery. Inside is a small illustrative lecture theatre.",
        target: [-51, 7.64, 11.11],
        from: [-51, 28],
        pitch: 0.132,
        pin: true,
        room: {
          name: "Vivekanand Auditorium",
          use: "Auditorium",
          size: [11.6, 11.8],
          door: [-51, 10.89],
        },
      },
      {
        key: "teaching",
        title: "Academic block",
        detail: "A large circular window frames a square grid above the estimated classroom entrance.",
        target: [-23.23, 12.26, -30.61],
        from: [-24, -16.5],
        pitch: 0.207,
        pin: true,
        room: { name: "Lecture room", use: "Classroom", size: [8.35, 9.82], door: [-23.23, -30.61] },
      },
      {
        key: "computing",
        title: "Computing facilities",
        detail:
          "The institute lists computing services. This second academic block is an illustrative setting for a computer lab.",
        target: [23.23, 11.61, -30.61],
        from: [24, -16.5],
        pitch: 0.207,
        room: { name: "Computer lab", use: "Computer lab", size: [8.8, 10.4], door: [23.23, -30.61] },
      },
      {
        key: "hostel",
        title: "Hostel courtyard",
        detail:
          "The U-shaped residence and circular window are drawn from the gallery. A furnished student room is an example.",
        target: [55, 9.4, -31.52],
        from: [55, -15],
        pitch: 0.127,
        pin: true,
        room: { name: "Hostel study room", use: "Student room", size: [5.84, 7.48], door: [55, -31.72] },
      },
      {
        key: "gate",
        title: "Campus entrance",
        detail: "Two circular cut-outs flank a covered gateway. Follow the path to RG Plaza.",
        target: [0, 5.8, 48],
        from: [0, 60],
        pitch: 0.109,
        pin: true,
      },
      {
        key: "court",
        title: "Basketball court",
        detail:
          "The blue court, white backboards and low planted borders follow an outdoor campus view.",
        target: [55, 0.095, 17],
        from: [55, 30],
        pitch: -0.076,
      },
    ],
  },
  {
    id: "eib-bengaluru",
    name: "EIB · RGIPT Bengaluru",
    location: "Kambalipura, Hoskote, Karnataka",
    aliases: "Energy Institute Bangalore Bengaluru EIB RGIPT Bangalore campus",
    about:
      "The Energy Institute, now RGIPT Bengaluru Campus, moved to its permanent site in October 2024. This study uses the photographed portico and Block A facade. The teaching wing, other hostel facades and grounds are interpretations of selected facilities.",
    references: [
      ["Institute profile", "https://rgipt.ac.in/en/page/about-the-institution-EIB"],
      [
        "Portico photograph",
        "https://www.rgipt.ac.in/site/writereaddata/siteContent/202605181624550991blr.jpg",
      ],
      ["Hostel facilities", "https://rgipt.ac.in/en/article/hostel-bengaluru-center"],
      [
        "Block A photograph",
        "https://rgipt.ac.in/site/writereaddata/uploadedImages/Image/I_202512061555152123.jpg",
      ],
      ["Laboratories", "https://rgipt.ac.in/en/page/laboratories-eib"],
      ["Library", "https://rgipt.ac.in/en/page/central-library"],
    ],
    stops: [
      {
        key: "portico",
        title: "Energy Institute",
        detail:
          "The portico’s fluted columns, gold capitals and timber-coloured pediment follow RGIPT’s photograph.",
        target: [0, 10.73, 6.21],
        from: [-1.9, 24],
        pitch: 0.152,
        pin: true,
      },
      {
        key: "library",
        title: "Campus library",
        detail:
          "The collection includes books on energy systems and their applications. This doorway and reading room are estimates.",
        target: [-1.9, 3.84, 0.44],
        from: [-1.9, 8.41],
        room: { name: "Energy library", use: "Library", size: [8.22, 9.28], door: [-1.9, 0.49] },
      },
      {
        key: "it",
        title: "IT laboratory",
        detail:
          "The IT lab supports engineering software. Computer benches and the location behind the portico are illustrative.",
        target: [1.9, 3.84, 0.44],
        from: [1.9, 8.41],
        room: { name: "IT laboratory", use: "Computer lab", size: [8.74, 9.35], door: [1.9, 0.49] },
      },
      {
        key: "renewables",
        title: "Renewable energy lab",
        detail:
          "RGIPT lists a renewable energy laboratory. Explore example photovoltaic and wind teaching equipment.",
        target: [-36.35, 3.72, 17.25],
        from: [-28, 17.25],
        pitch: 0.089,
        pin: true,
        room: {
          name: "Renewable energy lab",
          use: "Energy lab",
          size: [8.6, 9.08],
          door: [-38.12, 17.25],
        },
      },
      {
        key: "ev",
        title: "EV technology lab",
        detail:
          "A conceptual teaching display for electric mobility, with drive benches and an open rolling chassis.",
        target: [-36.35, 3.72, -1.25],
        from: [-28, -1.25],
        pitch: 0.089,
        room: { name: "Electric vehicle lab", use: "EV lab", size: [8.39, 8.52], door: [-38.12, -1.25] },
      },
      {
        key: "hostel-a",
        title: "Hostel Block A",
        detail:
          "Deep verandahs and blue landing windows follow a public photo. The student room illustrates the listed furniture.",
        target: [36.71, 6.69, 12],
        from: [29, 12],
        pitch: 0.141,
        pin: true,
        room: {
          name: "Block A student room",
          use: "Student room",
          size: [5.47, 7.2],
          door: [41.17, 12],
        },
      },
      {
        key: "hostel-b",
        title: "Hostel Block B",
        detail:
          "Block B is a documented residence. Its position, architecture and shared lounge are illustrative.",
        target: [-27, 6.76, -37.7],
        from: [-27, -24.7],
        pitch: 0.127,
        pin: true,
        room: { name: "Block B common room", use: "Lounge", size: [7.16, 7.33], door: [-27, -42.22] },
      },
      {
        key: "residence",
        title: "Girls’ hostel",
        detail:
          "The third hostel is represented with an estimated facade and a furnished study bedroom.",
        target: [27, 6.76, -37.7],
        from: [27, -24.7],
        pitch: 0.127,
        room: {
          name: "Residence study room",
          use: "Student room",
          size: [5.6, 6.28],
          door: [27, -42.22],
        },
      },
      {
        key: "pv",
        title: "Solar demonstration",
        detail:
          "An imagined outdoor photovoltaic display inspired by the institute’s energy curriculum.",
        target: [-43, 1.72, 41],
        from: [-43, 51],
        pitch: -0.047,
      },
    ],
  },
]

export function campusFor(twin: Pick<Twin, "id" | "sample">) {
  return twin.sample ? campuses.find((c) => c.id === twin.id) : undefined
}

export function campusRooms(campus: Campus): Room[] {
  return campus.stops.flatMap(({ key, room: r }) =>
    r
      ? [
          {
            id: key,
            name: r.name,
            use: r.use,
            width: r.size[0],
            depth: r.size[1],
            source: null,
            jpeg: null,
            panorama: false,
          },
        ]
      : [],
  )
}

export function campusViews(campus: Campus): SavedView[] {
  const { offset, scale } = data[campus.id]
  const normalize = (v: Vec) => v.map((n, i) => (n - offset[i]) / scale) as Vec
  return campus.stops.map((stop) => {
    const [x, z] = stop.from
    const [tx, ty, tz] = stop.target
    const h = Math.min(6.2, Math.max(2.6, ty * 0.55))
    return {
      id: "visit-" + stop.key,
      name: stop.title,
      mode: "model",
      section: null,
      camera: {
        position: normalize([x, h, z]),
        target: normalize([tx, Math.max(1.4, ty * 0.65), tz]),
        up: [0, 1, 0],
        fov: 60,
        aspect: 1.45,
      },
      layers: { grid: false, cameras: false, shadows: true, pins: false },
    }
  })
}
