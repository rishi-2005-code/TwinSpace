import type * as T from "three"
import type { Parts } from "./pieces"
import { carpetShadow, painted, panel, seed, sign } from "./surfaces"
import { table } from "./decor"

const frame = "#354043"
const walnut = "#98664a"
const chalk = "#e9e6ce"

export function stacks(p: Parts, g: T.Group, variant = 0) {
  const jackets = painted(
    p,
    "library-row-" + variant,
    768,
    960,
    (ctx, w, h) => {
      const rand = seed(37 + variant)
      const fabric = [
        "#b77143",
        "#8f3d35",
        "#575342",
        "#556e61",
        "#243949",
        "#8f8069",
        "#c6aac1",
        "#d9c890",
        "#59616c",
        "#30605f",
        "#c29a60",
        "#486780",
      ]
      ctx.fillStyle = "#423129"
      ctx.fillRect(0, 0, w, h)
      for (let row = 0; row < 5; row++) {
        const base = ((row + 1) * h) / 5
        let tone = 0
        for (let x = 0; x < w - 12;) {
          if (rand() > 0.47 || !x) tone = Math.floor(rand() * fabric.length)
          const width = 10 + Math.floor(rand() * 19),
            height = 113 + Math.floor(rand() * 58)
          ctx.fillStyle = fabric[tone]
          ctx.fillRect(x, base - height, width - 1, height)
          ctx.fillStyle = "#ffffff35"
          ctx.fillRect(x + 1, base - height, 2, height)
          ctx.fillStyle = "#060b1665"
          ctx.fillRect(x + width - 3, base - height, 3, height)
          ctx.fillStyle = rand() > 0.27 ? "#e5d8ae" : "#263d42"
          ctx.fillRect(x + 3, base - height + 10, width - 6, 2)
          ctx.fillRect(x + 3, base - height + 14, width - 6, 2)
          ctx.fillRect(x + 4, base - 27, width - 8, 14)
          for (let j = 0; j < 3; j++)
            ctx.fillRect(x + 3, base - height + 23 + j * 5, (width - 5) * (0.45 + rand() * 0.51), 2)
          x += width
        }
      }
    },
    true,
  )
  p.box(g, 0, 1.105, -0.15, 1.98, 2.21, 0.074, "#553f31")
  for (let j = 0; j <= 5; j++) p.box(g, 0, 0.091 + j * 0.403, 0, 1.98, 0.042, 0.41, walnut)
  for (const x of [-0.958, 0, 0.958]) p.box(g, x, 1.083, 0, 0.047, 2.16, 0.42, walnut)
  panel(p, g, 0, 1.095, 0.125, 1.91, 2.014, jackets)
  p.box(g, 0, 2.219, 0, 2.01, 0.205, 0.408, "#715240")
  panel(
    p,
    g,
    0,
    2.22,
    0.21,
    1.02,
    0.17,
    sign(
      p,
      ["Earth sciences", "Thermodynamics", "Energy systems", "Engineering"][variant % 4],
      "#f5e7b3",
      "#294946",
    ),
  )
  carpetShadow(p, g, 0, 0, 2.89, 0.91)
}

export function reading(p: Parts, g: T.Group) {
  table(p, g, 1.88, 0.83, 0.777, "#ba8c66")
  for (const i of [-1, 1]) {
    p.box(g, i * 0.695, 0.798, -0.153, 0.29, 0.034, 0.23, "#285559", 0.011)
    p.box(g, i * 0.695, 0.82, -0.153, 0.272, 0.025, 0.217, chalk)
    p.box(g, i * 0.695, 0.839, -0.153, 0.284, 0.014, 0.233, "#a0563e")
    p.box(g, i * 0.121, 0.795, 0.159, 0.241, 0.028, 0.328, chalk).rotation.z = i * 0.07
    for (let j = 0; j < 7; j++)
      p.box(g, i * 0.121, 0.812, 0.052 + j * 0.028, 0.157, 0.002, 0.003, "#898681").rotation.z = i * 0.07
  }
  p.tube(g, 0, 0.795, -0.221, 0.113, 0.036, "#a28450")
  p.tube(g, 0, 0.964, -0.221, 0.015, 0.317, frame)
  p.box(g, 0, 1.151, -0.211, 0.472, 0.109, 0.164, "#265744", 0.037)
  p.box(g, 0, 1.095, -0.211, 0.398, 0.008, 0.14, "#ffefbb")
}

export function studyTable(p: Parts, g: T.Group, wide: boolean) {
  const w = wide ? 1.58 : 1.08
  p.box(g, 0, 0.735, 0, w, 0.057, 0.567, "#be9266")
  p.box(g, 0, 0.544, -0.211, w - 0.11, 0.298, 0.039, "#a77448")
  for (const s of [-1, 1]) {
    p.box(g, s * (w / 2 - 0.086), 0.373, 0, 0.056, 0.691, 0.069, frame)
    p.box(g, s * (w / 2 - 0.086), 0.039, 0, 0.067, 0.066, 0.527, frame)
  }
  p.box(g, 0.132, 0.781, 0.024, 0.282, 0.029, 0.327, "#e9ddba").rotation.y = 0.12
  p.box(g, -0.128, 0.786, 0.02, 0.028, 0.024, 0.224, "#2b4550").rotation.y = -0.28
  carpetShadow(p, g, 0, 0, w * 1.44, 1.32)
}

export function studentSeat(p: Parts, g: T.Group) {
  for (const side of [-1, 1]) {
    p.box(g, side * 0.193, 0.221, 0, 0.031, 0.43, 0.387, frame)
    p.box(g, side * 0.193, 0.674, 0.174, 0.033, 0.536, 0.034, frame)
  }
  p.box(g, 0, 0.455, 0, 0.502, 0.071, 0.452, "#2b585c")
  p.box(g, 0, 0.822, 0.206, 0.504, 0.269, 0.05, "#467877").rotation.x = 0.09
}

export function theaterSeat(p: Parts, g: T.Group) {
  p.box(g, 0, 0.239, 0, 0.23, 0.458, 0.334, frame)
  p.box(g, 0, 0.472, 0, 0.581, 0.141, 0.561, "#9d3945")
  p.box(g, 0, 0.823, 0.26, 0.57, 0.778, 0.161, "#822e39").rotation.x = 0.117
  p.box(g, 0, 1.146, 0.291, 0.551, 0.172, 0.179, "#a03940").rotation.x = 0.117
  for (const side of [-1, 1]) {
    p.box(g, side * 0.299, 0.404, 0, 0.036, 0.525, 0.368, frame)
    p.box(g, side * 0.299, 0.681, 0, 0.053, 0.061, 0.468, "#573d32")
  }
}

export function podium(p: Parts, g: T.Group) {
  p.box(g, 0, 0.058, 0, 0.773, 0.113, 0.58, frame)
  p.box(g, 0, 0.575, 0, 0.649, 1.028, 0.398, walnut)
  p.box(g, 0, 1.147, 0, 0.826, 0.081, 0.634, "#674838").rotation.x = -0.232
  panel(p, g, 0, 0.843, 0.201, 0.541, 0.157, sign(p, "LECTURE", chalk, "#214e49"))
  p.tube(g, -0.31, 1.365, 0.14, 0.011, 0.299, frame)
  p.oval(g, -0.31, 1.524, 0.14, 0.033, 0.032, 0.064, frame)
}

// The surface replaces the window, leaving the central aisle unobstructed.
// A room photo selected by a visitor always takes precedence.
export function teachingWall(p: Parts, g: T.Group, w: number, title: string, stage: boolean) {
  const span = Math.min(w * 0.71, stage ? 6.46 : 4.36)
  const tall = Math.min(span * 0.52, 2.32)
  const drawing = painted(p, "board-" + title + "-" + stage, 1280, 640, (c, W, H) => {
    c.fillStyle = stage ? "#102f3e" : "#224941"
    c.fillRect(0, 0, W, H)
    if (stage) {
      const gradient = c.createLinearGradient(0, 0, W, H)
      gradient.addColorStop(0, "#133344")
      gradient.addColorStop(1, "#26776d")
      c.fillStyle = gradient
      c.fillRect(0, 0, W, H)
      c.strokeStyle = "#79ccb6"
      c.lineWidth = 3
      for (let i = 0; i < 28; i++) {
        c.beginPath()
        c.moveTo(525, H + i * 9)
        c.bezierCurveTo(879, 475 - i * 22, 873, 1019 - i * 59, W + 40, -142 + i * 14)
        c.stroke()
      }
      c.fillStyle = "#f0c57b"
      c.fillRect(82, 131, 82, 8)
      c.font = "600 30px sans-serif"
      c.fillText("TWINSPACE    /    TRAINING", 82, 214)
      c.font = "600 88px sans-serif"
      c.fillStyle = "#fcfbef"
      c.fillText(title, 76, 348, 1010)
      c.font = "400 31px sans-serif"
      c.fillText("Illustrative auditorium", 82, 442)
    } else {
      c.fillStyle = "#f1eab9"
      c.font = "500 63px serif"
      c.fillText("Solar energy", 66, 106)
      c.fillStyle = "#e7eddc"
      c.font = "42px serif"
      c.fillText("Power = Voltage × Current", 67, 240)
      c.fillText("P = V × I", 67, 328)
      c.font = "32px serif"
      c.fillText("Voltage (V)", 880, 559)
      c.fillText("Current (A)", 681, 137)
      c.strokeStyle = "#d6e7dd"
      c.lineWidth = 4
      c.beginPath()
      c.moveTo(694, 159)
      c.lineTo(694, 491)
      c.lineTo(1207, 491)
      c.stroke()
      c.beginPath()
      c.moveTo(696, 196)
      c.bezierCurveTo(1028, 208, 1095, 192, 1161, 490)
      c.strokeStyle = "#fcda77"
      c.stroke()
    }
  })
  p.box(g, 0, 0, 0, span + 0.146, tall + 0.127, 0.085, stage ? "#232739" : "#714b35")
  panel(p, g, 0, 0, 0.045, span, tall, drawing)
  if (stage) {
    for (const side of [-1, 1]) {
      const band = (w - span) / 2 - 0.145
      for (let i = 0; i < 10; i++) {
        const x = side * (span * 0.5 + 0.08 + (band * (i + 0.5)) / 10)
        p.box(
          g,
          x,
          0,
          0.083 + (i % 2) * 0.054,
          band / 10 + 0.002,
          3.38,
          0.118,
          i % 2 ? "#742b38" : "#943140",
        )
      }
    }
  } else {
    p.box(g, 0, -tall * 0.5 - 0.048, 0.065, span + 0.1, 0.055, 0.147, "#be8a57")
    p.box(g, 0.748, -tall * 0.5, 0.117, 0.228, 0.046, 0.067, chalk)
  }
}
