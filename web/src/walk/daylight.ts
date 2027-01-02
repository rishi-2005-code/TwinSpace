import * as T from "three"
import type { Parts } from "./pieces"
import { painted, panel, seed } from "./surfaces"

export function luminous(p: Parts) {
  return p.ink("lamp", () => new T.MeshBasicMaterial({ color: "#fff9e9" }))
}

// A distant treeline and sky seen through the glazing of illustrated rooms.
export function skyline(p: Parts) {
  return painted(p, "skyline", 1280, 512, (c, w, h) => {
    const r = seed(423)
    const sky = c.createLinearGradient(0, 0, 0, h)
    sky.addColorStop(0, "#a5cce9")
    sky.addColorStop(0.53, "#f5f1dd")
    sky.addColorStop(1, "#bed6d3")
    c.fillStyle = sky
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 180; i++) {
      c.fillStyle = "#ffffff14"
      c.beginPath()
      c.ellipse(r() * w, r() * 240, 30 + r() * 150, r() * 11, 0, 0, Math.PI * 2)
      c.fill()
    }
    for (let k = 0; k < 3; k++) {
      c.beginPath()
      c.moveTo(0, h)
      for (let i = 0; i <= w; i += 4)
        c.lineTo(
          i,
          224 + 44 * k + 31 * Math.sin(i / 170 + k * 4) + 16 * Math.sin(i / 68 + 4 * k) + r() * 6,
        )
      c.lineTo(w, h)
      c.closePath()
      c.fillStyle = ["#b4cbd2", "#96b3b8", "#8ca5a0"][k]
      c.fill()
    }
    for (let i = 0; i < 28; i++) {
      const x = r() * w,
        y = 223 + r() * 154,
        width = r() * 95 + 32
      c.fillStyle = i % 2 ? "#bcc5c6" : "#d8d7cd"
      c.fillRect(x, y, width, h)
      c.fillStyle = "#92a9b1"
      c.fillRect(x + width * 0.72, y, width * 0.28, h)
      for (let j = 0; j < 15; j++) {
        c.fillStyle = "#74929688"
        c.fillRect(x + 3, y + 6 + j * 11, width * 0.65, 5)
      }
    }
    for (let layer = 0; layer < 3; layer++)
      for (let i = 0; i < 75; i++) {
        const x = r() * w,
          y = 290 + layer * 54 + r() * 100
        c.fillStyle = "#635f4c"
        c.fillRect(x - 2, y, 4, h - y)
        for (let j = 0; j < 80; j++) {
          const a = r() * 2 * Math.PI,
            d = r() * 42
          c.beginPath()
          c.arc(x + d * Math.cos(a), y + 1.6 * d * Math.sin(a), 2 + r() * 12, 0, Math.PI * 2)
          c.fillStyle = "hsl(" + (78 + 30 * r()) + " 24% " + (57 - layer * 8 + r() * 19) + "%)"
          c.fill()
        }
      }
    const sun = c.createRadialGradient(0.23 * w, 50, 0, 0.23 * w, 50, 620)
    sun.addColorStop(0, "#fffcdeee")
    sun.addColorStop(0.52, "#fff6ce66")
    sun.addColorStop(1, "#e9ffff1b")
    c.fillStyle = sun
    c.fillRect(0, 0, w, h)
    c.fillStyle = "#eef7ff20"
    c.fillRect(0, 0, w, h)
  })
}

export function glazing(
  p: Parts,
  g: T.Group,
  w: number,
  h: number,
  outlook?: { url: string; redraw: () => void; signal: AbortSignal },
) {
  p.box(g, 0, 0, 0, w + 0.17, h + 0.15, 0.1, "#4a5051")
  const glass = panel(p, g, 0, 0, 0.054, w, h, skyline(p))
  // An estimated outward view rendered from the campus mesh. Swap only
  // after decode, so offline or slow connections retain the generic view.
  if (outlook && typeof Image !== "undefined") {
    const image = new Image()
    image.decoding = "async"
    image.src = outlook.url
    const cancel = () => image.removeAttribute("src")
    outlook.signal.addEventListener("abort", cancel, { once: true })
    void image
      .decode()
      .then(() => {
        if (outlook.signal.aborted) return
        glass.material = p.ink("outlook:" + outlook.url, () => {
          const map = new T.Texture(image)
          map.colorSpace = T.SRGBColorSpace
          map.needsUpdate = true
          p.textures.add(map)
          return new T.MeshBasicMaterial({ map })
        })
        outlook.redraw()
      })
      .catch(() => {})
      .finally(() => outlook.signal.removeEventListener("abort", cancel))
  }
  p.box(g, 0, -h / 2 - 0.06, 0.05, w + 0.34, 0.09, 0.32, "#dbc9a9", 0.01)
  const n = Math.ceil(w / 1.23)
  for (let i = 0; i <= n; i++) {
    p.box(g, -w / 2 + (i * w) / n, 0, 0.115, 0.044, h + 0.04, 0.14, "#384448")
    p.box(g, -w / 2 + (i * w) / n + 0.02, 0, 0.135, 0.009, h, 0.11, "#b5b0a3")
  }
  p.box(g, 0, h * 0.28, 0.098, w, 0.043, 0.109, "#475252")
  for (let k = 0; k < 6; k++)
    p.box(g, 0, h / 2 - 0.035 * k, 0.136, w, 0.017, 0.112, "#d2cbbf").rotation.x = -0.26
}

export function sunPatch(p: Parts, g: T.Group, width: number, depth: number) {
  const sun = painted(p, "window-light", 512, 512, (c, _w, h) => {
    c.filter = "blur(6px)"
    const beam = c.createLinearGradient(0, 0, 0, h)
    beam.addColorStop(0, "#fff0b405")
    beam.addColorStop(0.14, "#ffefd387")
    beam.addColorStop(1, "#ffefce20")
    c.fillStyle = beam
    c.transform(1, 0, -0.27, 1, 122, 0)
    for (let k = 0; k < 4; k++) {
      c.fillRect(12 + k * 94, 16, 86, 100)
      c.fillRect(12 + k * 94, 123, 86, 357)
    }
  })
  sun.transparent = true
  sun.depthWrite = false
  const m = panel(p, g, 0, 0.004, -depth * 0.132, width * 0.9, depth * 0.64, sun)
  m.rotation.x = -Math.PI / 2
}

export function fixture(
  p: Parts,
  g: T.Object3D,
  x: number,
  y: number,
  z: number,
  w: number,
  hanging: boolean,
) {
  if (hanging) for (const s of [-1, 1]) p.tube(g, x + w * 0.38 * s, y - 0.16, z, 0.009, 0.32, "#48483e")
  const center = y - (hanging ? 0.32 : 0.045)
  p.box(g, x, center, z, w, 0.085, 0.205, "#4b504d")
  p.box(g, x, center - 0.044, z, w - 0.07, 0.018, 0.178, luminous(p))
}
