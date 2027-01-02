import { uuid, type Twin } from "../types"

export const furnishings = [
  "Office",
  "Workshop",
  "Storage",
  "Control room",
  "Lounge",
  "Kitchen",
  "Bedroom",
  "Gallery",
  "Classroom",
  "Computer lab",
  "Library",
  "Auditorium",
  "Student room",
  "Energy lab",
  "EV lab",
  "Empty",
] as const
export type Furnishing = (typeof furnishings)[number]
export type Room = {
  id: string
  name: string
  use: Furnishing
  width: number
  depth: number
  // Only a project photo number or studio-generated JPEG is permitted. Never a remote URL.
  source: number | null
  jpeg: string | null
  panorama: boolean
}

export function newRoom(use: Furnishing = "Office", name: string = use): Room {
  return { id: uuid(), name, use, width: 6.4, depth: 7.2, source: null, jpeg: null, panorama: false }
}

export function suggestedRooms(twin: Pick<Twin, "category">): Room[] {
  const office: [string, Furnishing][] = [
    ["Reception suite", "Office"],
    ["Meeting room", "Office"],
    ["Staff lounge", "Lounge"],
    ["Exhibition space", "Gallery"],
  ]
  const factory: [string, Furnishing][] = [
    ["Production hall", "Workshop"],
    ["Control room", "Control room"],
    ["Materials store", "Storage"],
    ["Site office", "Office"],
    ["Maintenance bay", "Workshop"],
    ["Break room", "Kitchen"],
  ]
  const home: [string, Furnishing][] = [
    ["Living room", "Lounge"],
    ["Kitchen & dining", "Kitchen"],
    ["Main bedroom", "Bedroom"],
    ["Study", "Office"],
    ["Guest bedroom", "Bedroom"],
    ["Reading room", "Lounge"],
  ]
  const choices =
    twin.category === "Industrial" ? factory : twin.category === "Residential" ? home : office
  return choices.map(([name, use], i) => ({
    ...newRoom(use, name),
    id: "room-" + (i + 1),
    ...(use === "Workshop" ? { width: 8.8, depth: 10.4 } : {}),
  }))
}

export function validateRooms(rooms: Room[], photoCount: number) {
  if (rooms.length < 1 || rooms.length > 24) throw new Error("Keep between 1 and 24 rooms on this plan.")
  if (new Set(rooms.map((room) => room.id)).size !== rooms.length)
    throw new Error("Each room needs its own identifier.")
  let bytes = 0
  for (const room of rooms) {
    if (!room.name.trim() || room.name.length > 60)
      throw new Error("Enter a room name of up to 60 characters.")
    if (!furnishings.includes(room.use)) throw new Error("Choose room furnishings.")
    if (![room.width, room.depth].every((n) => Number.isFinite(n) && n >= 5 && n <= 14))
      throw new Error("Room width and depth must be between 5 and 14 metres.")
    if (
      room.source !== null &&
      (!Number.isInteger(room.source) || room.source < 0 || room.source >= photoCount)
    )
      throw new Error("Choose an available source photo.")
    if ((room.jpeg && room.source !== null) || (room.panorama && !room.jpeg && room.source === null))
      throw new Error("Choose one room photo before using panorama mode.")
    if (room.jpeg) {
      if (
        room.jpeg.length > 600000 ||
        !room.jpeg.startsWith("/9j/") ||
        !/^[a-zA-Z0-9+/]+={0,2}$/.test(room.jpeg)
      )
        throw new Error("Use a smaller JPEG reference.")
      bytes += room.jpeg.length
    }
  }
  if (bytes > 3600000)
    throw new Error(
      "The total room photo limit has been reached. Use a source photo or reduce the size of your photos.",
    )
}

export function revise(rooms: Room[], room: Room, photoCount: number) {
  const named = { ...room, name: room.name.trim() }
  const updated = rooms.some((r) => r.id === named.id)
    ? rooms.map((r) => (r.id === named.id ? named : r))
    : [...rooms, named]
  validateRooms(updated, photoCount)
  return updated
}
