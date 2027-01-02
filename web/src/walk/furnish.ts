import type * as T from "three"
import type { Parts } from "./pieces"
import { local, type Box, type Suite } from "./plan"
import { art, bed, chair, lamp, plant, rug, sofa, table } from "./decor"
import { desk, kitchen, machine, storage, switchboard } from "./equipment"

import { podium, reading, stacks, studentSeat, studyTable, theaterSeat } from "./teaching"
import { chassis, experiment, locker, singleBed } from "./laboratories"

type Builder = (p: Parts, g: T.Group) => void
type Piece = { bounds: Box; x: number; z: number; angle: number; draw: Builder }

// A single placement describes both a physical obstacle and its appearance.
// Keep an open lane from the gallery all the way to the daylight wall.
export function furniture(s: Suite) {
  const { width, depth, use } = s.room
  const a = width / 2,
    b = depth / 2,
    pieces: Piece[] = []
  function place(x: number, z: number, w: number, d: number, turn: number, draw: Builder) {
    const sideways = Math.abs(turn) % 2
    pieces.push({
      x,
      z,
      angle: (turn * Math.PI) / 2,
      draw,
      bounds: { ...local(s, x, z), w: sideways ? w : d, d: sideways ? d : w },
    })
  }
  const flower = (x: number, z: number) => place(x, z, 0.54, 0.54, 0, plant)
  const light = (x: number, z: number) => place(x, z, 0.36, 0.36, 0, lamp)
  const suite = (x: number, z: number, turn: number) => place(x, z, 2.21, 0.98, turn, sofa)
  const bench = (x: number, z: number, turn: number, dual: boolean) => {
    place(x, z, 1.91, 0.87, turn, (p, g) => desk(p, g, dual))
    place(x + 0.81 * turn, z, 0.53, 0.56, turn, chair)
  }
  if (use === "Workshop") {
    const t = depth >= 7.6 ? b * 0.45 : 0
    place(-a + 1.13, -t, 2.05, 1.18, 1, machine)
    place(a - 0.55, -t, 2.04, 0.75, -1, switchboard)
    if (t) {
      place(a - 1.13, t, 2.05, 1.18, -1, machine)
      place(-a + 0.64, t, 2.32, 0.88, 1, storage)
    }
  } else if (use === "Storage") {
    const n = Math.min(4, Math.floor((depth - 0.8) / 2.38))
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const z = (i - (n - 1) / 2) * 2.38
        place(side * (a - 0.64), z, 2.32, 0.89, -side, storage)
      }
    }
  } else if (use === "Office" || use === "Control room") {
    const dual = use === "Control room"
    const t = dual && depth >= 7 ? b * 0.41 : 0
    bench(-a + 0.77, -t, 1, dual)
    if (t) bench(-a + 0.77, t, 1, true)
    if (dual) place(a - 0.57, 0, 2.04, 0.75, -1, switchboard)
    else {
      suite(a - 0.74, 0, -1)
      light(a - 0.48, b - 0.62)
    }
    flower(a - 0.68, -b + 0.81)
  } else if (use === "Lounge") {
    suite(-a + 0.76, 0, 1)
    place(-a + 1.83, 0, 1.21, 0.57, 1, (p, g) => table(p, g, 1.21, 0.57, 0.41))
    suite(a - 0.77, -0.15, -1)
    light(-a + 0.58, b - 0.67)
    flower(a - 0.67, -b + 0.77)
  } else if (use === "Kitchen") {
    place(-a + 0.54, 0, 2.46, 0.86, 1, kitchen)
    const x = a - 1.19
    place(x, 0, 1.62, 0.91, -1, (p, g) => table(p, g, 1.62, 0.91))
    for (const side of [-1, 1]) place(x, side * 1.16, 0.54, 0.57, side < 0 ? 2 : 0, chair)
    flower(-a + 0.63, -b + 0.74)
  } else if (use === "Bedroom") {
    const size = Math.min(1, (a - 0.6) / 2.21)
    place(-a + 0.12 + 1.105 * size, 0, 1.97, 2.21 * size, 1, (p, g) => {
      g.scale.z = size
      bed(p, g)
    })
    light(-a + 0.48, 1.47)
    flower(a - 0.65, -b + 0.76)
    place(a - 0.59, 0.34, 1.64, 0.63, -1, (p, g) => table(p, g, 1.64, 0.63))
  } else if (use === "Library") {
    const n = Math.max(1, Math.floor((depth - 1.04) / 2.15))
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        const z = (i - (n - 1) / 2) * 2.15
        if (width < 7.2 && s === 1) {
          place(a - 0.76, z, 1.88, 0.85, -1, reading)
          place(a - 1.53, z, 0.54, 0.57, -1, chair)
        } else {
          place(s * (a - 0.46), z, 2.03, 0.46, -s, (p, g) => stacks(p, g, (i + Number(s === 1)) % 4))
          if (width >= 7.2 && i % 2 === 0) {
            place(s * (a - 2.12), z, 1.88, 0.85, -s, reading)
            place(s * (a - 2.92), z, 0.54, 0.57, -s, chair)
          }
        }
      }
    }
  } else if (use === "Classroom" || use === "Computer lab") {
    const lab = use === "Computer lab",
      wide = width >= 6.5
    const pitch = lab && width < 5.63 ? 2.1 : 1.76
    const n = Math.max(1, Math.floor((depth - 2.96) / pitch))
    for (let j = 0; j < n; j++) {
      const z = (j - (n - 1) / 2) * pitch + 0.321
      for (const s of [-1, 1]) {
        const x = s * (0.26 + a * 0.5)
        if (lab && width >= 5.63) {
          place(x, z - 0.37, 1.91, 0.87, 0, (p, g) => desk(p, g))
          place(x, z + 0.42, 0.54, 0.54, 0, studentSeat)
        } else if (lab) {
          bench(s * (a - 0.77), z, -s, false)
        } else {
          place(x, z - 0.33, wide ? 1.58 : 1.08, 0.574, 0, (p, g) => studyTable(p, g, wide))
          for (const off of wide ? [-0.394, 0.394] : [0])
            place(x + off, z + 0.334, 0.51, 0.51, 0, studentSeat)
        }
      }
    }
    if (depth > 6.4) place(-a + 1.01, -b + 1.1, 0.84, 0.67, 0, podium)
  } else if (use === "Auditorium") {
    const count = Math.min(6, Math.floor((a - 0.94) / 0.774))
    const rows = Math.max(1, Math.floor((depth - 3.26) / 1.121))
    for (const s of [-1, 1]) {
      for (let row = 0; row < rows; row++) {
        const z = (row - (rows - 1) / 2) * 1.121 + 0.28
        for (let i = 0; i < count; i++) {
          place(s * (1.092 + i * 0.774), z, 0.661, 0.751, 0, theaterSeat)
        }
      }
      if (s === -1) place(-a + 0.981, -b + 1.029, 0.84, 0.663, 0, podium)
      else flower(a - 0.717, -b + 0.84)
    }
  } else if (use === "Energy lab" || use === "EV lab") {
    const ev = use === "EV lab"
    const long = depth >= 7.54
    const t = long ? 1.57 : 0
    place(-a + 0.93, -t, 2.37, 1.22, 1, (p, g) => experiment(p, g, ev ? "ev" : "solar"))
    if (long) place(-a + 0.93, t, 2.37, 1.22, 1, (p, g) => experiment(p, g, ev ? "ev" : "wind"))
    if (ev) place(a - 1.19, 0, 1.74, 3.03, 0, chassis)
    else {
      if (long) place(a - 0.62, -t, 2.04, 0.81, -1, switchboard)
      bench(a - 0.77, t, -1, true)
    }
  } else if (use === "Student room") {
    const count = depth >= 6.62 ? 2 : 1
    for (let i = 0; i < count; i++) {
      const z = (i - (count - 1) / 2) * 2.68
      place(-a + 0.755, z, 1.09, 2.12, 0, singleBed)
      bench(a - 0.77, z, -1, false)
    }
    place(-a + 0.741, b - 0.51, 1.16, 0.65, 0, locker)
    if (depth >= 7.4) flower(a - 0.52, -b + 0.62)
  } else if (use === "Gallery") {
    flower(a - 0.65, -b + 0.8)
    flower(-a + 0.65, b - 0.8)
    if (width > 5.8) place(-a + 1.46, 0, 1.76, 0.59, 1, (p, g) => table(p, g, 1.76, 0.59, 0.46))
  }
  return pieces
}

export function furnish(p: Parts, g: T.Group, s: Suite, pieces: Piece[]) {
  const { width, depth, use } = s.room
  for (const piece of pieces) {
    const item = p.group(g, piece.x, 0, piece.z)
    item.rotation.y = piece.angle
    piece.draw(p, item)
  }
  if (use === "Auditorium") {
    // Parallel timber battens and fabric absorbers on each wall.
    for (const side of [-1, 1]) {
      const n = Math.ceil(depth / 0.88)
      for (let j = 0; j < n; j++) {
        const z = depth * ((j + 0.5) / n - 0.5)
        p.box(
          g,
          side * (width / 2 - 0.123),
          1.73,
          z,
          0.051,
          3.24,
          depth / n - 0.065,
          j % 2 ? "#705444" : "#7e5e4a",
        )
        p.box(
          g,
          side * (width / 2 - 0.164),
          1.73,
          z,
          0.068,
          1.674,
          depth / n - 0.192,
          j % 3 === 0 ? "#8a4243" : "#9b574c",
        )
      }
    }
  }
  if (use === "Office" || use === "Lounge" || use === "Bedroom" || use === "Gallery") {
    if (use === "Lounge" || use === "Bedroom") rug(p, g, -width / 2 + 1.97, 0, 3.24, 3.63)
    const walls = use === "Gallery" ? [1, -1] : [use === "Office" || use === "Bedroom" ? -1 : 1]
    for (const side of walls) {
      const n = use === "Gallery" ? Math.max(2, Math.floor((depth - 1) / 1.75)) : 2
      for (let i = 0; i < n; i++) {
        const panel = p.group(
          g,
          -side * (width / 2 - 0.125),
          1.78,
          (i - (n - 1) / 2) * (use === "Gallery" ? 1.72 : 1.06),
        )
        panel.rotation.y = (side * Math.PI) / 2
        art(p, panel, use === "Gallery" ? 1.28 : 0.84, (s.index + i + (side === 1 ? 0 : 1)) % 2)
      }
    }
  }
}
