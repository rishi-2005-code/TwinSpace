import type * as T from "three"
import type { Parts } from "./pieces"
import { carpetShadow, painted, panel, sign } from "./surfaces"
import { table } from "./decor"

const dark = "#273943"
const alloy = "#acb6bb"
const orange = "#d85b29"
const teal = "#2f756e"

export function experiment(p: Parts, g: T.Group, kind: "solar" | "wind" | "ev") {
  table(p, g, 2.36, 1.18, 0.857, "#bacac5")
  p.box(g, 0, 0.84, 0.591, 2.37, 0.056, 0.028, orange)
  p.box(g, 0, 0.31, -0.27, 2.07, 0.439, 0.446, teal, 0.015)
  for (let j = -1; j <= 1; j++) {
    p.box(g, j * 0.689, 0.321, -0.039, 0.681, 0.399, 0.025, "#d6d8cf")
    p.box(g, j * 0.689, 0.455, -0.011, 0.169, 0.022, 0.035, dark)
  }
  p.box(g, 0, 1.138, -0.544, 2.32, 0.535, 0.077, dark)
  const label = kind === "solar" ? "Photovoltaics" : kind === "wind" ? "Wind power" : "Electric drive"
  panel(p, g, 0, 1.244, -0.501, 1.127, 0.238, sign(p, label, "#ecddaf", dark))
  for (const side of [-1, 1]) {
    const x = side * 0.902
    p.box(g, x, 1.121, -0.166, 0.439, 0.511, 0.498, "#d6d6cb", 0.022)
    p.box(g, x, 1.208, 0.086, 0.35, 0.178, 0.024, "#123146")
    panel(
      p,
      g,
      x,
      1.21,
      0.101,
      0.328,
      0.135,
      sign(p, side > 0 ? "V   /   DC" : "A   /   DC", "#77deb0", "#123146"),
    )
    for (let j = -1; j <= 1; j++)
      p.tube(g, x + j * 0.122, 1.001, 0.107, 0.034, 0.061, [dark, orange, teal][j + 1]).rotation.x =
        Math.PI / 2
  }
  if (kind === "wind") {
    p.tube(g, 0, 0.898, 0.08, 0.198, 0.076, dark)
    p.tube(g, 0, 1.423, 0.08, 0.033, 1.02, alloy)
    p.box(g, 0, 1.927, 0.08, 0.161, 0.164, 0.278, "#e9efed", 0.035)
    p.tube(g, 0, 1.927, 0.258, 0.083, 0.124, orange).rotation.x = Math.PI / 2
    for (let j = 0; j < 3; j++) {
      const blade = p.group(g, 0, 1.927, 0.239)
      blade.rotation.z = (j * Math.PI * 2) / 3 + 0.18
      p.box(blade, 0, 0.318, 0, 0.071, 0.581, 0.027, "#efede4", 0.012)
      p.box(blade, 0, 0.53, 0.004, 0.072, 0.046, 0.029, orange)
    }
  } else if (kind === "solar") {
    const group = p.group(g, 0, 1.319, 0.062)
    group.rotation.x = -0.77
    p.tube(g, 0, 1.024, 0.068, 0.034, 0.342, dark)
    p.box(group, 0, 0, 0, 1.18, 0.991, 0.06, alloy)
    const cells = painted(p, "silicon", 600, 500, (ctx, w, h) => {
      ctx.fillStyle = "#ccd4d9"
      ctx.fillRect(0, 0, w, h)
      for (let col = 0; col < 6; col++)
        for (let row = 0; row < 5; row++) {
          ctx.fillStyle = (row + col) % 2 ? "#19466a" : "#234f75"
          ctx.fillRect(col * 100 + 2, row * 100 + 2, 96, 96)
        }
      ctx.fillStyle = "#a1cee4"
      for (let j = 0; j < 90; j++) ctx.fillRect(0, (j * h) / 90, w, 1.48)
      for (let j = 0; j < 12; j++) ctx.fillRect(24 + j * 50, 0, 2, h)
    })
    panel(p, group, 0, 0, 0.032, 1.138, 0.952, cells)
  } else {
    // Illustrative benchtop drive, independent of any real equipment readings.
    p.box(g, 0, 0.914, 0.07, 1.219, 0.105, 0.616, dark)
    p.tube(g, 0, 1.166, 0.086, 0.051, 1.152, alloy).rotation.z = Math.PI / 2
    for (const x of [-0.333, 0.333]) {
      p.tube(g, x, 1.166, 0.086, 0.187, 0.421, teal).rotation.z = Math.PI / 2
      for (let i = -3; i <= 3; i++)
        p.tube(g, x + i * 0.057, 1.166, 0.086, 0.202, 0.017, alloy).rotation.z = Math.PI / 2
    }
    p.tube(g, 0, 1.166, 0.086, 0.104, 0.19, orange).rotation.z = Math.PI / 2
  }
}

// An open rolling chassis. No moving parts or operational telemetry.
export function chassis(p: Parts, g: T.Group) {
  carpetShadow(p, g, 0, 0, 2.56, 4.37)
  p.box(g, 0, 0.279, 0, 1.154, 0.214, 2.67, dark, 0.045)
  p.box(g, 0, 0.405, 0, 1.19, 0.089, 1.83, alloy)
  for (let i = 0; i < 5; i++) {
    for (const side of [-1, 1]) {
      p.box(g, side * 0.266, 0.518, (i - 2) * 0.328, 0.481, 0.171, 0.295, "#39566c", 0.02)
      for (let j = -1; j <= 1; j++)
        p.box(g, side * 0.266 + j * 0.141, 0.611, (i - 2) * 0.328, 0.057, 0.014, 0.239, "#76a196")
    }
  }
  p.box(g, 0, 0.603, 0, 0.063, 0.068, 2.16, orange)
  for (const s of [-1, 1]) {
    p.tube(g, 0, 0.367, s * 1.118, 0.075, 1.693, alloy).rotation.z = Math.PI / 2
    p.box(g, 0, 0.529, s * 1.166, 0.833, 0.264, 0.377, "#789795", 0.037)
    for (const side of [-1, 1]) {
      const wheel = p.group(g, 0.759 * side, 0.357, s * 1.118)
      wheel.rotation.z = Math.PI / 2
      p.tube(wheel, 0, 0, 0, 0.352, 0.197, "#252626")
      p.tube(wheel, 0, 0, 0, 0.233, 0.21, alloy)
      p.tube(wheel, 0, 0, 0, 0.174, 0.216, dark)
      p.tube(wheel, 0, 0, 0, 0.053, 0.272, orange)
    }
  }
}

export function locker(p: Parts, g: T.Group) {
  p.box(g, 0, 1.038, 0, 1.143, 2.076, 0.562, "#855b46", 0.028)
  for (const side of [-1, 1]) {
    p.box(g, side * 0.277, 1.067, 0.293, 0.538, 1.917, 0.045, "#c3a281", 0.012)
    p.box(g, side * 0.061, 1.143, 0.348, 0.024, 0.274, 0.044, dark)
  }
}

export function singleBed(p: Parts, g: T.Group) {
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) p.box(g, side * 0.444, 0.195, end * 0.932, 0.071, 0.384, 0.074, dark)
    p.box(g, side * 0.444, 0.34, 0, 0.062, 0.13, 2.013, dark)
  }
  p.box(g, 0, 0.472, 0, 0.988, 0.205, 2.026, "#efe9d7", 0.048)
  p.box(g, 0, 0.595, 0.265, 1.014, 0.111, 1.564, "#57878c", 0.038)
  for (let j = 0; j < 3; j++) p.box(g, 0, 0.657, 0.606 + 0.076 * j, 0.998, 0.017, 0.04, "#dae6d7")
  p.box(g, 0, 0.636, -0.735, 0.767, 0.175, 0.398, "#f4edd8", 0.074)
  carpetShadow(p, g, 0, 0, 1.774, 2.97)
}
