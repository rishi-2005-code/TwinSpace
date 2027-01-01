import type * as T from "three"
import type { Parts } from "./pieces"
import { painted, panel, carpetShadow, sign } from "./surfaces"
import { table } from "./decor"

const iron = "#364349",
  steel = "#97aaa9",
  yellow = "#e8a329",
  white = "#dbdedb"
function display(p: Parts) {
  return painted(p, "monitor", 448, 252, (c, w, h) => {
    c.fillStyle = "#0f2535"
    c.fillRect(0, 0, w, h)
    c.fillStyle = "#243f58"
    c.fillRect(0, 0, w, 40)
    c.fillStyle = "#ecf6fc"
    c.font = "600 17px sans-serif"
    c.fillText("TwinSpace    /    DEMO", 18, 26)
    c.lineWidth = 2
    for (let line = 0; line < 3; line++) {
      c.strokeStyle = "#486477"
      c.strokeRect(16, 48 + line * 66, 416, 56)
      c.strokeStyle = ["#5addb8", "#81affb", "#fdbe73"][line]
      c.beginPath()
      for (let x = 0; x < 401; x += 3)
        c.lineTo(
          x + 24,
          75 + line * 66 + 13 * Math.sin((x + 16 * line) / 17) + 6 * Math.sin(x / 8 + line),
        )
      c.stroke()
    }
  })
}
function monitor(p: Parts, g: T.Group, x: number, y: number, z: number) {
  p.box(g, x, y + 0.03, z, 0.27, 0.044, 0.16, iron)
  p.box(g, x, y + 0.185, z, 0.058, 0.334, 0.044, iron)
  p.box(g, x, y + 0.384, z, 0.708, 0.432, 0.058, "#252b2d", 0.019)
  panel(p, g, x, y + 0.39, z + 0.031, 0.671, 0.382, display(p))
}
export function desk(p: Parts, g: T.Group, dual = false) {
  table(p, g, 1.91, 0.862, 0.769, dual ? "#87959c" : "#b0805d")
  if (dual) monitor(p, g, 0.393, 0.77, -0.13)
  monitor(p, g, dual ? -0.393 : 0, 0.77, -0.13)
  p.box(g, 0, 0.8, 0.196, 0.53, 0.05, 0.169, iron, 0.016)
  for (let r = 0; r < 4; r++) p.box(g, 0, 0.828, 0.15 + 0.033 * r, 0.46, 0.007, 0.018, "#77888b")
  p.oval(g, 0.386, 0.795, 0.213, 0.041, 0.028, 0.06, iron)
  p.tube(g, -0.739, 0.839, 0.17, 0.058, 0.139, "#dcc298")
  p.tube(g, -0.739, 0.909, 0.17, 0.051, 0.0015, "#462c1e")
  if (!dual)
    for (let n = 0; n < 3; n++)
      p.box(
        g,
        0.718,
        0.792 + 0.042 * n,
        0,
        0.268,
        0.041,
        0.372,
        ["#19464a", "#ac744f", "#d9caaf"][n],
      ).rotation.y = n * 0.068
}
export function switchboard(p: Parts, g: T.Group) {
  p.box(g, 0, 1.1, 0, 2.04, 2.2, 0.623, "#778b8e", 0.025)
  for (let j = -1; j <= 1; j++) {
    const x = 0.661 * j
    p.box(g, x, 1.114, 0.317, 0.65, 2.08, 0.039, white)
    p.box(g, x + 0.243, 1.129, 0.359, 0.029, 0.287, 0.046, iron)
    for (let n = 0; n < 8; n++) p.box(g, x, 0.201 + n * 0.031, 0.34, 0.409, 0.014, 0.009, iron)
    p.box(g, x, 1.551, 0.351, 0.407, 0.265, 0.036, iron)
    panel(p, g, x, 1.551, 0.372, 0.37, 0.206, display(p))
    panel(p, g, x, 1.959, 0.341, 0.384, 0.096, sign(p, "DB   /   0" + (j + 2)))
    for (let n = 0; n < 3; n++) {
      const color = ["#3fc47d", yellow, "#b63126"][n]
      p.tube(g, x - 0.124 + n * 0.124, 1.302, 0.357, 0.036, 0.044, iron).rotation.x = Math.PI / 2
      p.tube(g, x - 0.124 + n * 0.124, 1.302, 0.381, 0.025, 0.016, color).rotation.x = Math.PI / 2
    }
  }
  carpetShadow(p, g, 0, 0, 3, 1.48)
}

export function machine(p: Parts, g: T.Group) {
  p.box(g, 0, 0.125, 0, 2.039, 0.25, 1.165, iron, 0.035)
  p.box(g, 0, 0.517, 0, 1.977, 0.66, 1.084, "#427579", 0.043)
  p.box(g, 0, 0.869, 0, 2.044, 0.102, 1.149, steel)
  p.box(g, -0.66, 1.354, -0.108, 0.575, 0.906, 0.822, "#386167", 0.067)
  p.box(g, 0.793, 1.244, -0.098, 0.273, 0.661, 0.764, iron, 0.026)
  p.box(g, 0.153, 1.04, 0.007, 1, 0.201, 0.736, iron)
  for (const s of [-1, 1]) {
    p.tube(g, 0.128, 1.211, s * 0.254, 0.048, 1.131, steel).rotation.z = Math.PI / 2
    p.box(g, s * 0.474, 0.514, 0.553, 0.906, 0.515, 0.043, "#345b62", 0.014)
    p.box(g, s * 0.474, 0.691, 0.588, 0.249, 0.023, 0.032, steel)
  }
  p.tube(g, -0.299, 1.477, -0.019, 0.238, 0.242, iron).rotation.z = Math.PI / 2
  p.tube(g, -0.172, 1.477, -0.019, 0.189, 0.065, steel).rotation.z = Math.PI / 2
  p.tube(g, 0.244, 1.477, -0.019, 0.087, 0.83, "#bfc5c3").rotation.z = Math.PI / 2
  p.box(g, 0.202, 1.845, -0.16, 1.373, 0.112, 0.769, yellow, 0.032)
  p.box(g, -0.696, 1.411, 0.38, 0.405, 0.48, 0.144, iron, 0.026)
  panel(p, g, -0.696, 1.493, 0.455, 0.334, 0.196, display(p))
  p.tube(g, -0.71, 1.273, 0.487, 0.052, 0.068, "#ce391e").rotation.x = Math.PI / 2
  for (let k = 0; k < 11; k++)
    p.box(g, -0.887 + 0.177 * k, 0.203, 0.59, 0.077, 0.103, 0.008, yellow).rotation.z = -0.448
  carpetShadow(p, g, 0, 0, 3.32, 2.276)
  for (const s of [-1, 1]) {
    p.box(g, 1.182 * s, 0.012, 0, 0.054, 0.01, 1.632, yellow)
    p.box(g, 0, 0.012, 0.818 * s, 2.408, 0.01, 0.054, yellow)
  }
}
export function storage(p: Parts, g: T.Group) {
  for (const x of [-1.12, 1.12])
    for (const z of [-0.383, 0.383]) p.box(g, x, 1.297, z, 0.075, 2.593, 0.077, "#244865")
  for (let k = 0; k < 4; k++) {
    const y = 0.13 + k * 0.629
    p.box(g, 0, y, 0, 2.309, 0.059, 0.862, "#808886")
    for (const s of [-1, 1]) p.box(g, 0, y, 0.407 * s, 2.232, 0.112, 0.065, "#cc6729")
    for (let j = 0; j < 3; j++) {
      if ((k * 4 + j) % 7 === 0) continue
      const x = (j - 1) * 0.675,
        h = 0.296 + 0.07 * ((k + j) % 3)
      p.box(g, x, y + 0.055 + h / 2, 0, 0.596, h, 0.597, ["#b38753", "#d0ab70", "#af8357"][(j + k) % 3])
      p.box(g, x, y + h / 2 + 0.06, 0, 0.071, h + 0.006, 0.601, "#d9b66c")
      p.box(g, x - 0.153, y + 0.239, 0.302, 0.169, 0.102, 0.01, "#eee7d9")
      for (let i = 0; i < 7; i++)
        p.box(g, x - 0.211 + i * 0.014, y + 0.235, 0.31, 0.005 + (i % 2) * 0.004, 0.061, 0.002, iron)
    }
  }
  carpetShadow(p, g, 0, 0, 3.2, 1.56)
}
export function kitchen(p: Parts, g: T.Group) {
  p.box(g, 0, 0.46, 0, 2.33, 0.91, 0.708, "#526861")
  for (let n = -1; n <= 1; n++) {
    const x = n * 0.77
    p.box(g, x, 0.49, 0.351, 0.759, 0.828, 0.049, "#677f78")
    p.box(g, x, 0.808, 0.4, 0.258, 0.025, 0.034, "#dec698")
    p.box(g, x, 1.956, -0.077, 0.761, 0.807, 0.559, "#bd9f7e", 0.012)
    p.box(g, x, 1.668, 0.229, 0.223, 0.021, 0.026, iron)
  }
  p.box(g, 0, 0.951, 0, 2.454, 0.102, 0.802, "#dfd7c8", 0.018)
  p.box(g, -0.458, 1.008, 0, 0.836, 0.019, 0.474, "#344045")
  for (let i = 0; i < 2; i++) p.tube(g, -0.665 + i * 0.408, 1.02, 0, 0.132, 0.012, "#687277")
  p.box(g, 0.564, 1.01, 0, 0.59, 0.023, 0.449, steel)
  p.box(g, 0.564, 1.024, 0, 0.515, 0.01, 0.389, iron)
  p.tube(g, 0.5, 1.213, -0.257, 0.029, 0.383, steel)
  p.tube(g, 0.5, 1.385, -0.1, 0.026, 0.33, steel).rotation.x = Math.PI / 2
  carpetShadow(p, g, 0, 0, 3.2, 1.53)
}
