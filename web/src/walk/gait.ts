import { clamp } from "./motion"

// Metres, radians. Two-bone leg solved from a ground contact path. The planted
// foot travels backwards relative to the root and clears the floor on recovery.
export const thigh = 0.45,
  shin = 0.435,
  ankle = 0.098
export function hipHeight(phase: number, pace: number) {
  return 0.93 - Math.min(1, pace) * 0.018 * (1 + Math.cos(2 * phase)) - Math.max(0, pace - 1) * 0.09
}
export function gait(phase: number, pace: number) {
  const speed = clamp(pace, 0, 1.35)
  const stride = 0.296 * speed
  const back = Math.cos(phase) * stride
  const lift = Math.max(0, Math.sin(phase)) ** 1.45 * (0.094 * speed + Math.max(0, pace - 1) * 0.16)
  const down = hipHeight(phase, pace) - ankle - lift
  const span = Math.min(Math.hypot(down, back), thigh + shin - 0.00001)
  const bend = -Math.acos(clamp((span * span - thigh * thigh - shin * shin) / (2 * thigh * shin), -1, 1))
  const swing =
    Math.atan2(-back, down) +
    Math.acos(clamp((thigh ** 2 + span ** 2 - shin ** 2) / (2 * thigh * span), -1, 1))
  return {
    hip: swing,
    knee: bend,
    foot: -swing - bend - lift * 1.1,
    back,
    lift,
    arm: Math.cos(phase) * speed * 0.46,
    elbow: 0.19 + speed * 0.34 + Math.max(0, speed - 1) * 0.66,
  }
}
export function approachAngle(value: number, goal: number, delta: number) {
  const d = goal - value
  return value + Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-16 * delta))
}
