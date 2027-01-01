import type * as T from "three"
import type { Parts } from "./pieces"
import { hall, lobby, type Box, type Plan } from "./plan"
import { panel, painted, floor, plaster, sign, seed } from "./surfaces"
import { fixture, glazing, luminous, sunPatch } from "./daylight"
import { plant, sofa, lamp, table, art, rug } from "./decor"

export const ceiling = 3.48
export const trim = "#444d4b"
export const stone = "#d8d4c8"
export function oak(p: Parts) {
  return painted(
    p,
    "oak-trim",
    256,
    512,
    (c, w, h) => {
      const rnd = seed(627)
      c.fillStyle = "#9b6740"
      c.fillRect(0, 0, w, h)
      for (let k = 0; k < 220; k++) {
        const x = rnd() * w,
          y = rnd() * h
        c.strokeStyle = k % 3 === 0 ? "#631e0438" : "#fed1a125"
        c.lineWidth = rnd() * 3
        c.beginPath()
        c.moveTo(x, 0)
        c.bezierCurveTo(x + 6, y * 0.43, x - 4, y, x + 1, h)
        c.stroke()
      }
    },
    true,
  )
}

function directory(p: Parts, plan: Plan) {
  return painted(p, "directory", 768, 896, (c, w, h) => {
    c.fillStyle = "#1e3439"
    c.fillRect(0, 0, w, h)
    c.fillStyle = "#daba89"
    c.fillRect(68, 68, 64, 8)
    c.font = "600 29px sans-serif"
    c.fillText("T W I N S P A C E", 163, 84)
    c.fillStyle = "#fbf6e7"
    c.font = "500 76px sans-serif"
    c.fillText("Directory", 68, 188)
    const n = Math.min(plan.suites.length, 7)
    c.font = "500 40px sans-serif"
    for (let i = 0; i < n; i++) {
      const s = plan.suites[i],
        y = 283 + i * 81
      c.fillStyle = "#4f6462"
      c.fillRect(68, y - 49, w - 136, 2)
      c.fillStyle = "#e8c088"
      c.fillText(String(i + 1).padStart(2, "0"), 68, y + 10)
      c.fillStyle = "#fff8ee"
      c.fillText(s.room.name, 166, y + 10, 430)
      c.fillText(s.sign > 0 ? "←" : "→", 637, y + 10)
    }
    if (n < plan.suites.length) c.fillText("+ " + (plan.suites.length - n) + " more", 166, 847)
  })
}

export function gallery(p: Parts, g: T.Group, plan: Plan, name: string) {
  const solids: Box[] = []
  const h = ceiling
  floor(p, g, 0, lobby.z, lobby.w, lobby.d, "stone")
  p.box(g, 0, h + 0.05, lobby.z, lobby.w, 0.1, lobby.d, "#f3efe4")
  p.box(g, 0, h + 0.05, -plan.length / 2, 2 * hall, 0.1, plan.length, "#e4dfd6")
  for (const w of plan.walls) {
    p.box(g, w.x, h / 2, w.z, w.w, h, w.d, plaster(p, stone))
    p.box(g, w.x, 0.065, w.z, w.w + 0.038, 0.13, w.d + 0.038, trim)
    p.box(g, w.x, h - 0.041, w.z, w.w + 0.06, 0.082, w.d + 0.06, "#9d9686")
  }
  const count = Math.ceil(plan.length / 5.2),
    d = plan.length / count
  for (let i = 0; i < count; i++) {
    const z = -d * (i + 0.5)
    floor(p, g, 0, z, 2 * hall, d, "stone")
    fixture(p, g, 0, h, z, 1.76, false)
    for (const s of [-1, 1]) {
      p.box(g, (hall - 0.48) * s, 0.002, z, 0.034, 0.003, d, "#976542")
      p.box(g, (hall - 0.32) * s, h - 0.09, z, 0.084, 0.09, d, luminous(p))
    }
  }
  glazing(p, p.group(g, 0, 1.76, -plan.length + 0.15), 2.71, 2.66)
  for (const side of [-1, 1]) {
    const X = side * (hall + 1.5)
    p.box(g, X, h / 2, 0.105, 2.82, h, 0.04, "#47352b")
    for (let k = -13; k <= 13; k++) p.box(g, X + 0.104 * k, h / 2, 0.155, 0.081, h, 0.085, oak(p))
    p.box(g, side * (hall + 0.074), h / 2, 0.081, 0.13, h, 0.32, trim)
    p.box(g, side * (hall + 0.155), h / 2, 0.195, 0.027, h, 0.045, luminous(p))
    const win = p.group(g, side * (lobby.w / 2 - 0.15), 1.76, lobby.z)
    win.rotation.y = (-side * Math.PI) / 2
    glazing(p, win, 5.58, 2.79)
    const light = p.group(g, side * 2.28, 0, lobby.z)
    light.rotation.y = (-side * Math.PI) / 2
    sunPatch(p, light, 6.5, 4.64)
    const seat = p.group(g, side * 3.84, 0, 3.77)
    seat.rotation.y = (-side * Math.PI) / 2
    rug(p, seat, 0, 0.38, 3.28, 2.29)
    sofa(p, seat, side === 1 ? "#355557" : "#a2674d")
    solids.push({ x: side * 3.84, z: 3.77, w: 0.98, d: 2.26 })
    const low = p.group(seat, 0, 0, 1.13)
    table(p, low, 1.36, 0.54, 0.4, "#ac8055")
    p.box(low, -0.2, 0.429, 0, 0.31, 0.06, 0.25, "#22525a").rotation.y = 0.14
    p.box(low, -0.18, 0.478, 0, 0.28, 0.039, 0.22, "#eddcc6").rotation.y = -0.082
    solids.push({ x: side * 2.71, z: 3.77, w: 0.54, d: 1.36 })
    lamp(p, p.group(g, side * 3.94, 0, 5.36))
    solids.push({ x: side * 3.94, z: 5.36, w: 0.44, d: 0.44 })
    const x = side * (side === -1 ? 2.38 : 3.96)
    plant(p, p.group(g, x, 0, 0.87), 1.23)
    solids.push({ x, z: 0.87, w: 0.6, d: 0.6 })
    fixture(p, g, side * 3.21, h, 3.77, 1.81, true)
    p.box(g, side * 1.53, h - 0.046, lobby.z, 0.052, 0.065, lobby.d, luminous(p))
    art(p, p.group(g, side * 2.83, 1.63, lobby.d - 0.158), 1.41, side === 1 ? 1 : 0)
  }
  p.box(g, 0, 3.04, 0.035, 2 * hall, 0.88, 0.29, "#203437")
  p.box(g, 0, 2.611, 0.186, 2 * hall, 0.026, 0.044, luminous(p))
  panel(p, g, 0, 3.034, 0.19, 2.86, 0.715, sign(p, name, "#fff4da", "#203437"))
  panel(p, g, 0, 3.034, -0.114, 2.86, 0.715, sign(p, "LOBBY", "#fff4da", "#203437"), Math.PI)
  panel(p, g, 2.868, 1.76, 0.242, 1.32, 1.54, directory(p, plan))
  art(p, p.group(g, -3.59, 1.704, 0.244), 1.18, 1)
  const rear = p.group(g, 0, 1.78, lobby.d - 0.15)
  rear.rotation.y = Math.PI
  glazing(p, rear, 3.19, 2.7)
  for (const z of [1.14, 6.05]) fixture(p, g, 0, h, z, 2.26, true)
  return solids
}
