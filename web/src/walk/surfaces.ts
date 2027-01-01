import * as T from "three"
import type { Parts } from "./pieces"

export type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number) => void
export const seed = (start: number) => {
  let n = start >>> 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
export function painted(p: Parts, key: string, w: number, h: number, draw: Paint, lit = false) {
  return p.ink("map:" + key, () => {
    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")!
    draw(ctx, w, h)
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    p.textures.add(map)
    return lit ? new T.MeshStandardMaterial({ map, roughness: 0.81 }) : new T.MeshBasicMaterial({ map })
  })
}
function grain(c: CanvasRenderingContext2D, w: number, h: number, intensity: number) {
  const pixels = c.getImageData(0, 0, w, h),
    random = seed(7)
  for (let k = 0; k < pixels.data.length; k += 4) {
    const n = (random() + random() - 1) * intensity
    for (let j = 0; j < 3; j++) pixels.data[k + j] += n
  }
  c.putImageData(pixels, 0, 0)
}
export function panel(
  p: Parts,
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  material: T.Material,
  angle = 0,
) {
  const geometry = new T.PlaneGeometry(w, h)
  const m = p.mesh(parent, geometry, material, x, y, z)
  m.rotation.y = angle
  m.castShadow = false
  return m
}
export function carpetShadow(
  p: Parts,
  g: T.Object3D,
  x: number,
  z: number,
  w: number,
  d: number,
  level = 0.006,
) {
  const material = painted(p, "occlusion", 128, 128, (c) => {
    c.translate(64, 64)
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 64)
    gradient.addColorStop(0, "#1b120ecc")
    gradient.addColorStop(0.45, "#20150f65")
    gradient.addColorStop(1, "#1a100800")
    c.fillStyle = gradient
    c.fillRect(-64, -64, 128, 128)
  })
  material.transparent = true
  material.depthWrite = false
  const m = panel(p, g, x, level, z, w, d, material)
  m.rotation.x = -Math.PI / 2
  m.renderOrder = 2
  return m
}
type Flooring = "oak" | "concrete" | "stone" | "carpet"
export function floor(
  p: Parts,
  group: T.Object3D,
  x: number,
  z: number,
  w: number,
  d: number,
  kind: Flooring,
) {
  const material = painted(
    p,
    "floor-" + kind,
    1024,
    1024,
    (c, W, H) => {
      const rnd = seed(511)
      if (kind === "oak") {
        c.fillStyle = "#69513c"
        c.fillRect(0, 0, W, H)
        for (let y = 0; y < H; y += 32) {
          for (let x = -Math.floor(rnd() * 300); x < W;) {
            const width = Math.floor(146 + 260 * rnd())
            c.fillStyle = "hsl(" + (29 + rnd() * 4) + " 39% " + (56 + 9 * rnd()) + "%)"
            c.fillRect(x + 1, y + 1, width - 1, 31)
            for (let i = 0; i < 33; i++) {
              const yy = y + 1 + rnd() * 30,
                xx = x + rnd() * width * 0.42
              c.strokeStyle = i % 3 === 0 ? "#ffe2b82d" : "#713b191e"
              c.lineWidth = rnd() * 1.8
              c.beginPath()
              c.moveTo(xx, yy)
              c.bezierCurveTo(xx + 60, yy - 2, xx + 109, yy + 3, x + width, yy)
              c.stroke()
            }
            x += width
          }
        }
      } else {
        const tile = kind === "stone" ? 128 : kind === "carpet" ? 64 : 256
        c.fillStyle = kind === "carpet" ? "#444c51" : "#80796d"
        c.fillRect(0, 0, W, H)
        for (let x = 0; x < W; x += tile)
          for (let y = 0; y < H; y += tile) {
            const base =
              kind === "stone"
                ? "36 14% " + (72 + 5 * rnd())
                : kind === "carpet"
                  ? "205 10% " + (35 + 4 * rnd())
                  : "35 6% " + (61 + 2 * rnd())
            c.fillStyle = "hsl(" + base + "%)"
            c.fillRect(x + 1, y + 1, tile - 1, tile - 1)
            if (kind === "carpet")
              for (let i = 0; i < tile; i += 3) {
                c.fillStyle = "#cdc6bd22"
                if ((x + y) % (tile * 2) === 0) c.fillRect(x + i, y, 1, tile)
                else c.fillRect(x, y + i, tile, 1)
              }
          }
        for (let i = 0; i < 9200; i++) {
          c.fillStyle = i % 3 ? "#76695823" : "#ffffff32"
          c.fillRect(rnd() * W, rnd() * H, 0.5 + rnd() * 2, 0.5 + rnd() * 2)
        }
        if (kind === "concrete") {
          for (let i = 0; i < 115; i++) {
            c.fillStyle = "#4e4b4006"
            c.beginPath()
            c.ellipse(rnd() * W, rnd() * H, 20 + rnd() * 90, rnd() * 53, rnd() * 4, 0, Math.PI * 2)
            c.fill()
          }
        }
      }
      const glow = c.createLinearGradient(0, 0, W, H)
      glow.addColorStop(0, "#fff6dd5a")
      glow.addColorStop(0.56, "#f7dcb409")
      glow.addColorStop(1, "#1e202e20")
      c.fillStyle = glow
      c.fillRect(0, 0, W, H)
      for (let i = 0; i < 4; i++) {
        const g = c.createLinearGradient(0, 0, 0, 76)
        g.addColorStop(0, "#251e1b85")
        g.addColorStop(0.28, "#30231322")
        g.addColorStop(1, "#3d322200")
        c.fillStyle = g
        c.fillRect(0, 0, W, 76)
        c.translate(W, 0)
        c.rotate(Math.PI / 2)
      }
      grain(c, W, H, kind === "carpet" ? 28 : 12)
    },
    true,
  )
  const m = panel(p, group, x, 0, z, w, d, material)
  m.rotation.x = -Math.PI / 2
  return m
}

export function plaster(p: Parts, tint: string) {
  return painted(
    p,
    "plaster-" + tint,
    256,
    384,
    (c, w, h) => {
      c.fillStyle = tint
      c.fillRect(0, 0, w, h)
      const gradient = c.createLinearGradient(0, 0, 0, h)
      gradient.addColorStop(0, "#4137324b")
      gradient.addColorStop(0.07, "#413b3910")
      gradient.addColorStop(0.24, "#fff8e808")
      gradient.addColorStop(0.73, "#4a433605")
      gradient.addColorStop(1, "#37251f52")
      c.fillStyle = gradient
      c.fillRect(0, 0, w, h)
      grain(c, w, h, 5)
    },
    true,
  )
}
export function sign(p: Parts, text: string, ink = "#fffdf6", base = "#233035") {
  return painted(p, "sign-" + ink + base + text, 512, 128, (ctx, w, h) => {
    ctx.fillStyle = base
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.textBaseline = "middle"
    ctx.textAlign = "center"
    ctx.font = "600 47px sans-serif"
    ctx.fillText(text, w / 2, h / 2 + 2, w - 42)
  })
}
