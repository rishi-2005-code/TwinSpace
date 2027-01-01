import * as T from "three"
import type { Parts } from "./pieces"
import { panel, painted, carpetShadow, seed } from "./surfaces"
import { luminous } from "./daylight"

const walnut = "#986445",
  black = "#323c40"
export function plant(p: Parts, g: T.Group, scale = 1) {
  const base = p.group(g)
  base.scale.setScalar(scale)
  p.profile(
    base,
    [
      [0, 0],
      [0, 0.182],
      [0.035, 0.192],
      [0.452, 0.235],
      [0.474, 0.235],
      [0.475, 0.204],
      [0.427, 0.204],
      [0.427, 0],
    ],
    1,
    "#c2b6a2",
  )
  p.tube(base, 0, 0.458, 0, 0.21, 0.02, "#4c3928")
  const rnd = seed(581)
  for (let k = 0; k < 5; k++) {
    const branch = p.group(base, 0, 0.46, 0)
    branch.rotation.y = k * 2.47
    branch.rotation.z = (k + 1) * 0.069
    const h = 1.24 - k * 0.145
    p.tube(branch, 0, h / 2, 0, 0.013, h, "#605c36")
    for (let j = 0; j < 5; j++) {
      const side = j % 2 ? 1 : -1
      const leaf = p.oval(
        branch,
        side * 0.09,
        h - 0.105 * j,
        (rnd() - 0.5) * 0.13,
        0.175,
        0.022,
        0.075,
        ["#34533b", "#52754a", "#647e44", "#397157"][(j + k) % 4],
      )
      leaf.rotation.set(0.45 * rnd(), (rnd() - 0.5) * 1.2, side * (0.3 + 0.5 * rnd()))
    }
  }
  carpetShadow(p, base, 0, 0, 1.05, 1)
}

export function table(p: Parts, g: T.Group, w = 1.8, d = 0.85, h = 0.76, finish = walnut) {
  p.box(g, 0, h - 0.036, 0, w, 0.072, d, finish, 0.018)
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      p.box(g, s * (w / 2 - 0.09), (h - 0.07) / 2, t * (d / 2 - 0.09), 0.06, h - 0.07, 0.06, black)
  carpetShadow(p, g, 0, 0, w * 1.45, d * 1.85)
}
export function chair(p: Parts, g: T.Group, fabric = "#51646a") {
  for (const s of [-1, 1])
    for (const t of [-1, 1]) p.tube(g, s * 0.204, 0.208, t * 0.192, 0.019, 0.416, black)
  p.box(g, 0, 0.45, 0, 0.53, 0.116, 0.52, fabric, 0.056)
  p.box(g, 0, 0.7, 0.22, 0.53, 0.54, 0.096, fabric, 0.046).rotation.x = 0.13
  carpetShadow(p, g, 0, 0, 0.94, 0.93, 0.008)
}
export function sofa(p: Parts, g: T.Group, fabric = "#bda389") {
  const w = 2.17
  p.box(g, 0, 0.14, 0, w - 0.18, 0.1, 0.76, walnut)
  p.box(g, 0, 0.28, 0, w, 0.23, 0.93, fabric, 0.09)
  p.box(g, 0, 0.585, -0.36, w, 0.72, 0.248, fabric, 0.098)
  for (let i = -1; i <= 1; i++) {
    p.box(g, i * 0.621, 0.45, 0.083, 0.617, 0.19, 0.713, "#d1b99f", 0.06)
    p.box(g, i * 0.621, 0.709, -0.165, 0.617, 0.5, 0.193, "#cab198", 0.089).rotation.x = -0.15
  }
  for (const s of [-1, 1]) {
    p.box(g, s * 1.021, 0.479, 0, 0.165, 0.508, 0.94, fabric, 0.078)
    const cushion = p.box(
      g,
      s * 0.754,
      0.726,
      0.065,
      0.402,
      0.422,
      0.183,
      s < 0 ? "#385857" : "#aa5c3a",
      0.084,
    )
    cushion.rotation.set(-0.24, -0.2 * s, 0.22 * s)
  }
  carpetShadow(p, g, 0, 0, 3.12, 1.72)
}
export function bed(p: Parts, g: T.Group) {
  p.box(g, 0, 0.32, -0.03, 1.86, 0.42, 2.11, "#746455", 0.056)
  p.box(g, 0, 0.63, -1.031, 1.96, 1.18, 0.148, "#85694f", 0.048)
  for (let i = -3; i <= 3; i++) p.box(g, i * 0.257, 0.88, -0.966, 0.243, 0.596, 0.082, "#aa8d70", 0.034)
  p.box(g, 0, 0.6, 0.02, 1.818, 0.284, 2.025, "#fbf5e9", 0.108)
  p.box(g, 0, 0.75, 0.303, 1.885, 0.15, 1.535, "#efe9d8", 0.074)
  p.box(g, 0, 0.821, 0.829, 1.906, 0.08, 0.49, "#587d7d", 0.039)
  for (const s of [-1, 1])
    p.box(g, 0.428 * s, 0.817, -0.638, 0.773, 0.202, 0.442, "#fffcf5", 0.099).rotation.x = -0.2
  carpetShadow(p, g, 0, 0, 2.87, 3.48)
}
export function lamp(p: Parts, g: T.Group) {
  p.tube(g, 0, 0.036, 0, 0.182, 0.07, "#5b4d35")
  p.tube(g, 0, 0.695, 0, 0.019, 1.32, "#a48a5c")
  p.profile(
    g,
    [
      [1.27, 0.242],
      [1.615, 0.148],
      [1.62, 0.122],
      [1.58, 0.12],
      [1.28, 0.23],
    ],
    1,
    "#dfcd9e",
  )
  p.tube(g, 0, 1.26, 0, 0.224, 0.02, luminous(p))
}
export function art(p: Parts, g: T.Group, width: number, index = 0) {
  const frame = painted(p, "canvas-art" + index, 512, 612, (c, w, h) => {
    const shades =
      index % 2
        ? ["#eae0ca", "#465d59", "#ad5432", "#d49844"]
        : ["#e6dbcb", "#d6996a", "#1e464a", "#aa5335"]
    c.fillStyle = shades[0]
    c.fillRect(0, 0, w, h)
    c.fillStyle = shades[1]
    c.fillRect(38, 44, w * 0.46, h - 88)
    c.fillStyle = shades[3]
    c.beginPath()
    c.arc(w * 0.62, 206, 132, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = shades[2]
    c.beginPath()
    c.arc(w * 0.5, 410, 181, Math.PI, 2 * Math.PI)
    c.lineTo(w * 0.5 + 181, h - 44)
    c.lineTo(w * 0.5 - 181, h - 44)
    c.fill()
    for (let j = 0; j < 9; j++) {
      c.strokeStyle = shades[0]
      c.lineWidth = 3
      c.beginPath()
      c.arc(224, 415 + j * 13, 121, Math.PI, Math.PI * 2)
      c.stroke()
    }
  })
  p.box(g, 0, 0, 0, width + 0.046, width * 1.2 + 0.045, 0.055, black)
  panel(p, g, 0, 0, 0.03, width, width * 1.2, frame)
}
export function rug(p: Parts, g: T.Object3D, x: number, z: number, w: number, d: number) {
  const material = painted(
    p,
    "rug",
    512,
    512,
    (c, W, H) => {
      c.fillStyle = "#d0be9e"
      c.fillRect(0, 0, W, H)
      c.strokeStyle = "#867157"
      c.lineWidth = 2
      for (let i = 0; i < 6; i++) c.strokeRect(10 + 7 * i, 10 + 7 * i, W - 20 - 14 * i, H - 20 - 14 * i)
      c.strokeStyle = "#a78c6d"
      for (let i = 0; i < 30; i++)
        for (let j = 0; j < 30; j++) {
          c.beginPath()
          c.moveTo(13 * i + 56, 13 * j + 56)
          c.lineTo(13 * i + 62, 13 * j + 62)
          c.stroke()
        }
    },
    true,
  )
  panel(p, g, x, 0.003, z, w, d, material).rotation.x = -Math.PI / 2
}
