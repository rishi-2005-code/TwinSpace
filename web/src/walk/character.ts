import * as T from "three"
import { type Parts } from "./pieces"
import { gait, hipHeight, thigh, shin, approachAngle } from "./gait"
import type { Body } from "./motion"

const denim = "#263446",
  boot = "#252729",
  sole = "#15191d",
  stripe = "#ede9dc",
  skin = "#995638"
export const uniforms = { field: "Field engineer", studio: "Architect", site: "Site visitor" }
export type Uniform = keyof typeof uniforms

// Local forward is -Z. Keep articulated pieces parented to the correct joint
// so that turning, the gait and head tracking remain independent.
export function character(p: Parts, parent: T.Object3D, uniform: Uniform) {
  const root = p.group(parent),
    pelvis = p.group(root, 0, 0.93),
    torso = p.group(pelvis)
  const field = uniform === "field"
  const coat = field ? "#eb6b22" : uniform === "studio" ? "#316764" : "#3e5595"
  const trim = field ? "#353a44" : "#243745"
  const leg = (side: number) => {
    const joint = p.group(pelvis, 0.105 * side)
    p.profile(
      joint,
      [
        [-thigh, 0],
        [-thigh, 0.073],
        [-0.32, 0.078],
        [-0.21, 0.089],
        [-0.1, 0.105],
        [0, 0.104],
        [0.08, 0.055],
        [0.085, 0],
      ],
      1.09,
      denim,
    )
    p.box(joint, side * 0.086, -0.235, 0, 0.029, 0.15, 0.144, "#303e52", 0.013)
    p.box(joint, side * 0.1, -0.19, 0, 0.012, 0.052, 0.147, "#394a60", 0.006)
    const knee = p.group(joint, 0, -thigh)
    p.oval(knee, 0, 0, 0, 0.076, 0.084, 0.081, denim)
    p.profile(
      knee,
      [
        [-shin, 0],
        [-shin, 0.062],
        [-0.38, 0.066],
        [-0.342, 0.075],
        [-0.31, 0.067],
        [-0.18, 0.079],
        [-0.11, 0.082],
        [0, 0.072],
        [0.01, 0],
      ],
      1.08,
      denim,
    )
    const foot = p.group(knee, 0, -shin)
    p.tube(foot, 0, 0, 0, 0.068, 0.12, "#392f29")
    p.box(foot, 0, -0.078, -0.057, 0.141, 0.04, 0.29, sole, 0.016)
    p.box(foot, 0, -0.027, -0.058, 0.134, 0.088, 0.284, boot, 0.038)
    p.oval(foot, 0, 0.008, -0.047, 0.061, 0.059, 0.082, "#49372f")
    for (let i = 0; i < 3; i++)
      p.box(foot, 0, 0.054 - 0.013 * i, -0.074 - i * 0.018, 0.096, 0.009, 0.014, "#907967").rotation.x =
        -0.55
    return { joint, knee, foot }
  }
  const arm = (side: number) => {
    const shoulder = p.group(torso, 0.221 * side, 0.495)
    p.oval(shoulder, 0, 0, 0, 0.084, 0.088, 0.101, coat)
    p.profile(
      shoulder,
      [
        [-0.316, 0],
        [-0.31, 0.062],
        [-0.27, 0.069],
        [-0.2, 0.065],
        [-0.07, 0.081],
        [0, 0.083],
        [0.055, 0.04],
        [0.058, 0],
      ],
      1.15,
      coat,
    )
    if (field) p.tube(shoulder, 0, -0.195, 0, 0.077, 0.037, stripe).scale.z *= 1.06
    p.box(shoulder, side * 0.081, -0.1, 0, 0.012, 0.073, 0.084, trim, 0.005)
    const elbow = p.group(shoulder, 0, -0.308)
    p.oval(elbow, 0, 0, 0, 0.065, 0.068, 0.066, coat)
    p.profile(
      elbow,
      [
        [-0.265, 0],
        [-0.262, 0.046],
        [-0.225, 0.054],
        [-0.18, 0.053],
        [-0.066, 0.068],
        [0, 0.058],
        [0, 0],
      ],
      1.07,
      coat,
    )
    p.tube(elbow, 0, -0.252, 0, 0.05, 0.045, trim)
    const palm = p.group(elbow, 0, -0.29)
    p.oval(palm, 0, -0.03, 0, 0.033, 0.068, 0.048, skin)
    p.oval(palm, -side * 0.022, -0.03, -0.047, 0.019, 0.04, 0.019, skin).rotation.x = 0.44
    for (let i = 0; i < 4; i++)
      p.oval(
        palm,
        -side * 0.005,
        -0.094 + Math.abs(i - 1.2) * 0.006,
        -0.031 + i * 0.021,
        0.017,
        0.039,
        0.012,
        skin,
      )
    shoulder.rotation.z = side * 0.13
    return { shoulder, elbow }
  }
  p.oval(pelvis, 0, -0.023, 0, 0.202, 0.142, 0.13, denim)
  p.profile(
    torso,
    [
      [0, 0],
      [0, 0.195],
      [0.08, 0.193],
      [0.17, 0.178],
      [0.24, 0.185],
      [0.39, 0.224],
      [0.485, 0.243],
      [0.526, 0.225],
      [0.54, 0.145],
      [0.56, 0.068],
      [0.56, 0],
    ],
    0.61,
    coat,
  )
  p.tube(torso, 0, 0.029, 0, 0.2, 0.056, trim).scale.z *= 0.635
  p.tube(torso, 0, 0.557, 0, 0.112, 0.072, trim).scale.z *= 0.88
  p.tube(torso, 0, 0.6, 0, 0.068, 0.11, skin)
  if (field) {
    p.profile(
      torso,
      [
        [0.156, 0.181],
        [0.165, 0.181],
        [0.217, 0.185],
      ],
      0.63,
      stripe,
    )
    p.profile(
      torso,
      [
        [0.296, 0.206],
        [0.342, 0.218],
      ],
      0.625,
      stripe,
    )
    for (const s of [-1, 1]) {
      p.box(torso, 0.121 * s, 0.433, 0.12, 0.046, 0.21, 0.018, stripe, 0.006).rotation.x = 0.085
      p.box(torso, 0.121 * s, 0.433, -0.12, 0.046, 0.21, 0.018, stripe, 0.006).rotation.x = -0.085
    }
  } else {
    p.box(torso, 0, 0.4, 0.147, 0.25, 0.277, 0.108, "#212b34", 0.05)
    p.box(torso, 0, 0.35, 0.2, 0.207, 0.104, 0.034, "#36444d", 0.01)
    p.box(torso, 0, 0.365, 0.219, 0.046, 0.027, 0.004, "#bc8357")
  }
  const head = p.group(torso, 0, 0.605)
  p.oval(head, 0, 0.106, -0.008, 0.095, 0.125, 0.108, skin)
  p.oval(head, 0, 0.06, -0.027, 0.081, 0.077, 0.087, skin)
  p.oval(head, 0, 0.132, 0.03, 0.099, 0.118, 0.096, "#251c19")
  p.oval(head, 0, 0.078, -0.114, 0.016, 0.028, 0.021, skin)
  for (const s of [-1, 1]) {
    p.oval(head, s * 0.093, 0.086, 0, 0.017, 0.034, 0.022, skin)
    p.oval(head, s * 0.036, 0.097, -0.108, 0.012, 0.007, 0.005, "#221b17")
    p.oval(head, s * 0.038, 0.118, -0.106, 0.023, 0.004, 0.005, "#38231d")
  }
  if (field) {
    p.oval(head, 0, 0.165, 0, 0.124, 0.102, 0.14, "#f1eee2")
    p.oval(head, 0, 0.141, -0.025, 0.132, 0.009, 0.167, "#f8f6ee")
    p.oval(head, 0, 0.216, 0.005, 0.043, 0.059, 0.109, "#ffffff")
    p.box(head, 0, 0.112, 0.125, 0.112, 0.023, 0.022, trim, 0.006)
  } else {
    p.oval(head, -0.012, 0.19, -0.006, 0.099, 0.066, 0.113, "#2c2420")
    p.oval(head, 0.035, 0.178, -0.054, 0.077, 0.065, 0.079, "#2c2420")
  }
  const limbs = [-1, 1].map((side) => ({ ...leg(side), ...arm(side), side }))
  function pose(body: Body, dt: number) {
    root.position.set(body.x, body.y, body.z)
    const { stride, pace } = body
    const heading = pace > 0.1 ? Math.atan2(-body.vx, -body.vz) : body.yaw
    root.rotation.y = approachAngle(root.rotation.y, heading, dt)
    pelvis.position.y = hipHeight(stride, pace)
    pelvis.rotation.y = 0.084 * Math.cos(stride) * pace
    torso.rotation.x = -0.046 - 0.058 * pace
    torso.rotation.y = -0.196 * Math.cos(stride) * pace
    head.rotation.y = -0.66 * torso.rotation.y
    head.rotation.x = 0.06 + body.pitch * 0.28
    for (const part of limbs) {
      const frame = gait(stride + (part.side < 0 ? Math.PI : 0), pace)
      part.joint.rotation.x = frame.hip
      part.knee.rotation.x = frame.knee
      part.foot.rotation.x = frame.foot
      part.shoulder.rotation.x = frame.arm - 0.07
      part.elbow.rotation.x = frame.elbow
    }
  }
  return { root, pose }
}
