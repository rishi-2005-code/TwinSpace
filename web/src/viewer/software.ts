import * as T from "three"

// CPU path for browsers that disable WebGL. Project the same GLB and PLY data
// with the same camera and clipping plane, so inspection and picking still work.
type Raster = { data: Uint8ClampedArray; width: number; height: number }
const byte = (value: number) =>
  Math.round(255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055))

export class Software {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private maps = new WeakMap<T.Texture, Raster>()
  private colors = new WeakMap<T.BufferGeometry, Uint8ClampedArray>()
  private z = new Float32Array(0)

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext("2d", { willReadFrequently: true })!
  }

  setPixelRatio(_ratio: number) {}
  setSize(width: number, height: number, _css: boolean) {
    const ratio = Math.min(1.25, 1300 / Math.max(width, height))
    this.canvas.width = Math.floor(width * ratio)
    this.canvas.height = Math.floor(height * ratio)
    this.z = new Float32Array(this.canvas.width * this.canvas.height)
  }
  dispose() {
    this.z = new Float32Array(0)
  }

  private pixels(tex: T.Texture) {
    if (this.maps.has(tex)) return this.maps.get(tex)!
    const source = tex.image as HTMLImageElement
    const c = document.createElement("canvas")
    const scale = Math.min(1, 2048 / Math.max(source.width, source.height))
    c.width = source.width * scale
    c.height = source.height * scale
    const ctx = c.getContext("2d", { willReadFrequently: true })!
    ctx.drawImage(source, 0, 0, c.width, c.height)
    const img = ctx.getImageData(0, 0, c.width, c.height)
    this.maps.set(tex, img)
    return img
  }

  private vertexColors(geom: T.BufferGeometry) {
    if (this.colors.has(geom)) return this.colors.get(geom)!
    const a = geom.getAttribute("color")
    if (!a) return null
    const colors = new Uint8ClampedArray(a.count * 3)
    for (let i = 0; i < a.count; i++) {
      colors[3 * i] = byte(a.getX(i))
      colors[3 * i + 1] = byte(a.getY(i))
      colors[3 * i + 2] = byte(a.getZ(i))
    }
    this.colors.set(geom, colors)
    return colors
  }

  render(scene: T.Scene, camera: T.PerspectiveCamera) {
    scene.updateMatrixWorld(true)
    const W = this.canvas.width,
      H = this.canvas.height,
      ctx = this.ctx,
      z = this.z
    const vp = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    z.fill(0)
    ctx.clearRect(0, 0, W, H)
    const v = new T.Vector3()
    const path = (x: number, y: number, z: number, first = false) => {
      v.set(x, y, z).applyMatrix4(vp)
      ctx[first ? "moveTo" : "lineTo"](((v.x + 1) * W) / 2, ((1 - v.y) * H) / 2)
    }
    scene.traverseVisible((obj) => {
      if (!(obj instanceof T.Mesh) || obj.geometry.type !== "PlaneGeometry") return
      const y = obj.position.y
      if (obj.material instanceof T.ShaderMaterial) {
        ctx.beginPath()
        for (let i = -12; i <= 12; i++) {
          path(i * 0.82, y, -10, true)
          path(i * 0.82, y, 10)
          path(-10, y, i * 0.82, true)
          path(10, y, i * 0.82)
        }
        ctx.strokeStyle = "rgba(108,115,134,.105)"
        ctx.stroke()
      } else {
        const x = obj.geometry.parameters.width * 0.355,
          depth = obj.geometry.parameters.height * 0.355
        ctx.beginPath()
        path(-x, y, -depth, true)
        path(x, y, -depth)
        path(x, y, depth)
        path(-x, y, depth)
        ctx.closePath()
        ctx.save()
        ctx.filter = "blur(14px)"
        ctx.fillStyle = "rgba(40,39,56,.19)"
        ctx.fill()
        ctx.restore()
      }
    })
    const image = ctx.getImageData(0, 0, W, H),
      out = image.data
    scene.traverseVisible((o) => {
      if (
        !(o instanceof T.Mesh || o instanceof T.Points || o instanceof T.LineSegments) ||
        o.geometry.type === "PlaneGeometry"
      )
        return
      const mesh = o.geometry as T.BufferGeometry
      const m = new T.Matrix4().multiplyMatrices(vp, o.matrixWorld).elements
      const p = mesh.getAttribute("position"),
        uv = mesh.getAttribute("uv")
      const material = o.material as T.MeshBasicMaterial
      const clip = material.clippingPlanes?.[0]
      const texture = material.map ? this.pixels(material.map) : null
      const color = this.vertexColors(mesh)
      const xy = new Float32Array(p.count * 4)
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i)
        const inv = 1 / (m[3] * x + m[7] * y + m[11] * z + m[15])
        xy[4 * i] = ((1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) * inv) * W) / 2
        xy[4 * i + 1] = ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) * inv) * H) / 2
        xy[4 * i + 2] = inv
        xy[4 * i + 3] = clip ? clip.distanceToPoint(v.set(x, y, z)) : 1
      }
      if (o instanceof T.Points && color) {
        const size = Math.min(5, Math.round(o.material.size))
        for (let i = 0; i < p.count; i++) {
          const x = Math.round(xy[4 * i]),
            y = Math.round(xy[4 * i + 1]),
            d = xy[4 * i + 2]
          if (d <= 0 || x < 0 || x >= W - size || y < 0 || y >= H - size || xy[4 * i + 3] < 0) continue
          for (let yy = 0; yy < size; yy++)
            for (let xx = 0; xx < size; xx++) {
              const k = x + xx + (y + yy) * W
              if (z[k] >= d) continue
              z[k] = d
              out[k * 4] = color[3 * i]
              out[k * 4 + 1] = color[3 * i + 1]
              out[k * 4 + 2] = color[3 * i + 2]
              out[k * 4 + 3] = 255
            }
        }
        return
      }
      if (o instanceof T.LineSegments) {
        for (let i = 0; i < xy.length; i += 8) {
          const dx = xy[i + 4] - xy[i],
            dy = xy[i + 5] - xy[i + 1]
          const len = Math.min(2000, Math.ceil(Math.hypot(dx, dy)))
          for (let j = 0; j < len; j++) {
            const x = Math.round(xy[i] + (dx * j) / len),
              y = Math.round(xy[i + 1] + (dy * j) / len)
            if (x < 0 || x >= W || y < 0 || y >= H) continue
            const k = 4 * (y * W + x)
            out[k] = 112
            out[k + 1] = 73
            out[k + 2] = 229
            out[k + 3] = 255
          }
        }
        return
      }
      const ids = mesh.index?.array
      if (!ids) return
      for (let j = 0; j < ids.length; j += 3) {
        const a = 4 * ids[j],
          b = 4 * ids[j + 1],
          c = 4 * ids[j + 2]
        if (xy[a + 2] <= 0 || xy[b + 2] <= 0 || xy[c + 2] <= 0) continue
        if (xy[a + 3] < 0 && xy[b + 3] < 0 && xy[c + 3] < 0) continue
        const x0 = xy[a],
          x1 = xy[b],
          x2 = xy[c]
        const y0 = xy[a + 1],
          y1 = xy[b + 1],
          y2 = xy[c + 1]
        const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if (Math.abs(denom) < 0.0001) continue
        const minX = Math.max(0, Math.ceil(Math.min(x0, x1, x2))),
          maxX = Math.min(W - 1, Math.max(x0, x1, x2))
        const minY = Math.max(0, Math.ceil(Math.min(y0, y1, y2))),
          maxY = Math.min(H - 1, Math.max(y0, y1, y2))
        const edge = material.wireframe
          ? (0.62 * Math.max(maxX - minX, maxY - minY)) / Math.abs(denom)
          : 0
        for (let y = minY; y <= maxY; y++)
          for (let x = minX; x <= maxX; x++) {
            let u = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / denom
            let v = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / denom
            let w = 1 - u - v
            if (u < 0 || v < 0 || w < 0 || (edge && Math.min(u, v, w) > edge)) continue
            u *= xy[a + 2]
            v *= xy[b + 2]
            w *= xy[c + 2]
            const depth = u + v + w,
              index = y * W + x
            if (z[index] >= depth) continue
            if (clip && xy[a + 3] * u + xy[b + 3] * v + xy[c + 3] * w < 0) continue
            z[index] = depth
            const k = index * 4
            if (material.wireframe) {
              out[k] = 83
              out[k + 1] = 68
              out[k + 2] = 142
            } else if (texture && uv) {
              const s = (uv.getX(a / 4) * u + uv.getX(b / 4) * v + uv.getX(c / 4) * w) / depth
              const t = (uv.getY(a / 4) * u + uv.getY(b / 4) * v + uv.getY(c / 4) * w) / depth
              const i =
                4 * (Math.floor(t * texture.height) * texture.width + Math.floor(s * texture.width))
              out[k] = texture.data[i]
              out[k + 1] = texture.data[i + 1]
              out[k + 2] = texture.data[i + 2]
            } else if (color) {
              const i = 3 * ids[j]
              out[k] = color[i]
              out[k + 1] = color[i + 1]
              out[k + 2] = color[i + 2]
            }
            out[k + 3] = 255
          }
      }
    })
    ctx.putImageData(image, 0, 0)
  }
}
