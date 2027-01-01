import type * as T from "three"
import type { Parts } from "./pieces"
import { local, type Box, type Suite } from "./plan"
import { art, bed, chair, lamp, plant, rug, sofa, table } from "./decor"
import { desk, kitchen, machine, storage, switchboard } from "./equipment"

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
