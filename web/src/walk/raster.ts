import * as T from "three"

// A perspective-correct renderer for devices without WebGL2. Each working
// vertex stores homogeneous pixel coordinates, distance, UVs and shaded RGB.
// Clipping in camera space matters indoors, where a wall or floor can extend
// from behind the visitor all the way to the opposite side of the room.
const stride = 8
const byte = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
type Pixels = { width: number; height: number; data: Uint8ClampedArray }
type Finish = T.MeshBasicMaterial | T.MeshStandardMaterial
type Paint = { map: Pixels | null; repeat: boolean; opacity: number; write: boolean; side: T.Side }

export class Raster {
  private ctx: CanvasRenderingContext2D
  private frame: ImageData
  private depth = new Float32Array(0)
  private surface: Pixels
  private pixels = new WeakMap<T.Texture, Pixels>()
  private vertices = new Float32Array(0)
  private colors = new WeakMap<T.BufferGeometry, Float32Array>()
  private scratch = new Float32Array(4 * stride)
  private projection = new T.Matrix4()
  private frustum = new T.Frustum()
  private normals = new T.Matrix3()
  private mvp = new T.Matrix4()
  private light = new T.Vector3(-0.48, 0.79, 0.42).normalize()
  private create: (w: number, h: number) => HTMLCanvasElement
  constructor(
    private canvas: HTMLCanvasElement,
    create: (w: number, h: number) => HTMLCanvasElement = () => document.createElement("canvas"),
  ) {
    this.create = create
    this.ctx = canvas.getContext("2d", { alpha: false })!
    this.frame = this.ctx.createImageData(1, 1)
    this.surface = { width: 1, height: 1, data: this.frame.data }
  }
  size(w: number, h: number) {
    const width = Math.max(1, Math.round(w)),
      height = Math.max(1, Math.round(h))
    if (width === this.frame.width && height === this.frame.height && this.depth.length) return
    this.canvas.width = width
    this.canvas.height = height
    this.frame = this.ctx.createImageData(width, height)
    this.surface = { width, height, data: this.frame.data }
    this.depth = new Float32Array(width * height)
  }
  dispose() {
    this.depth = new Float32Array(0)
    this.vertices = new Float32Array(0)
    this.pixels = new WeakMap()
    this.colors = new WeakMap()
  }
  private texture(map: T.Texture) {
    const cached = this.pixels.get(map)
    if (cached) return cached
    const source = map.image as HTMLImageElement
    const ratio = Math.min(1, 2048 / Math.max(source.width, source.height))
    const w = Math.max(1, Math.round(source.width * ratio)),
      h = Math.max(1, Math.round(source.height * ratio))
    const c = this.create(w, h)
    c.width = w
    c.height = h
    const ctx = c.getContext("2d", { willReadFrequently: true })!
    ctx.drawImage(source, 0, 0, w, h)
    const data = { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data }
    this.pixels.set(map, data)
    c.width = c.height = 1
    return data
  }
  private vertexColor(mesh: T.BufferGeometry) {
    const a = mesh.getAttribute("color")
    if (!a) return null
    const current = this.colors.get(mesh)
    if (current) return current
    const data = new Float32Array(a.count * 3)
    for (let i = 0; i < a.count; i++) {
      data[i * 3] = byte(a.getX(i))
      data[i * 3 + 1] = byte(a.getY(i))
      data[i * 3 + 2] = byte(a.getZ(i))
    }
    this.colors.set(mesh, data)
    return data
  }
  render(scene: T.Scene, camera: T.PerspectiveCamera) {
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.frustum.setFromProjectionMatrix(this.projection)
    this.depth.fill(0)
    const bg = scene.background instanceof T.Color ? scene.background.getHex() : 0xc8dceb
    const out = this.frame.data
    const rgba = new Uint8ClampedArray([bg >> 16, (bg >> 8) & 255, bg & 255, 255])
    new Uint32Array(out.buffer, out.byteOffset, out.length / 4).fill(new Uint32Array(rgba.buffer)[0])
    const clear: T.Mesh[] = [],
      solid: T.Mesh[] = []
    scene.traverseVisible((o) => {
      if (!(o instanceof T.Mesh) || !this.frustum.intersectsObject(o)) return
      if (o.material.transparent) clear.push(o)
      else solid.push(o)
    })
    for (const o of solid) this.draw(o, camera.near)
    clear.sort((a, b) => a.renderOrder - b.renderOrder)
    for (const o of clear) this.draw(o, camera.near)
    this.ctx.putImageData(this.frame, 0, 0)
  }

  private draw(obj: T.Mesh, near: number) {
    const material = (Array.isArray(obj.material) ? obj.material[0] : obj.material) as Finish
    if (!material?.visible || !material.color) return
    const geom = obj.geometry,
      pos = geom.getAttribute("position"),
      uv = geom.getAttribute("uv"),
      norm = geom.getAttribute("normal")
    const texture = material.map && uv ? material.map : null
    const surface: Paint = {
      map: texture ? this.texture(texture) : null,
      repeat: texture?.wrapS === T.RepeatWrapping,
      opacity: material.opacity,
      write: material.depthWrite,
      side: material.side,
    }
    const colors = material.vertexColors ? this.vertexColor(geom) : null
    const basic = material instanceof T.MeshBasicMaterial
    const red = byte(material.color.r),
      green = byte(material.color.g),
      blue = byte(material.color.b)
    const m = this.mvp.multiplyMatrices(this.projection, obj.matrixWorld).elements
    const n = this.normals.getNormalMatrix(obj.matrixWorld).elements,
      l = this.light
    const w = this.frame.width / 2,
      h = this.frame.height / 2
    if (this.vertices.length < pos.count * stride)
      this.vertices = new Float32Array(Math.max(pos.count * stride, 4096))
    const a = this.vertices
    for (let i = 0; i < pos.count; i++) {
      const idx = i * stride,
        x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      const d = m[3] * x + m[7] * y + m[11] * z + m[15]
      a[idx] = (d + m[0] * x + m[4] * y + m[8] * z + m[12]) * w
      a[idx + 1] = (d - m[1] * x - m[5] * y - m[9] * z - m[13]) * h
      a[idx + 2] = d
      if (texture) {
        a[idx + 3] = uv.getX(i) * texture.repeat.x
        a[idx + 4] = (texture.flipY ? 1 - uv.getY(i) : uv.getY(i)) * texture.repeat.y
      }
      let intensity = 1
      if (norm && !basic) {
        const nx = norm.getX(i),
          ny = norm.getY(i),
          nz = norm.getZ(i)
        const xx = n[0] * nx + n[3] * ny + n[6] * nz,
          yy = n[1] * nx + n[4] * ny + n[7] * nz,
          zz = n[2] * nx + n[5] * ny + n[8] * nz
        const inv = 1 / Math.max(0.0001, Math.sqrt(xx * xx + yy * yy + zz * zz))
        intensity = 0.81 + 0.142 * yy * inv + 0.207 * Math.max(0, (l.x * xx + l.y * yy + l.z * zz) * inv)
      }
      a[idx + 5] = intensity * (colors ? colors[3 * i] : red)
      a[idx + 6] = intensity * (colors ? colors[3 * i + 1] : green)
      a[idx + 7] = intensity * (colors ? colors[3 * i + 2] : blue)
    }
    const indices = geom.index?.array
    const count = indices?.length ?? pos.count
    for (let k = 0; k < count; k += 3) {
      const i = (indices ? indices[k] : k) * stride,
        j = (indices ? indices[k + 1] : k + 1) * stride,
        t = (indices ? indices[k + 2] : k + 2) * stride
      // Reject triangles in homogeneous screen space, including near-plane
      // crossings outside the viewport, before projection or clipping.
      if (
        (a[i] < 0 && a[j] < 0 && a[t] < 0) ||
        (a[i + 1] < 0 && a[j + 1] < 0 && a[t + 1] < 0) ||
        (a[i] > 2 * w * a[i + 2] && a[j] > 2 * w * a[j + 2] && a[t] > 2 * w * a[t + 2]) ||
        (a[i + 1] > 2 * h * a[i + 2] && a[j + 1] > 2 * h * a[j + 2] && a[t + 1] > 2 * h * a[t + 2])
      )
        continue
      const front = Number(a[i + 2] >= near) + Number(a[j + 2] >= near) + Number(a[t + 2] >= near)
      if (front === 3) this.triangle(a, i, j, t, surface)
      else if (front) this.clip(a, i, j, t, near, surface)
    }
  }
  private clip(a: Float32Array, i: number, j: number, k: number, near: number, surface: Paint) {
    let offset = 0,
      prev = k
    const ring = this.scratch
    for (const next of [i, j, k]) {
      const last = a[prev + 2],
        d = a[next + 2]
      if (last >= near !== d >= near) {
        const f = (near - last) / (d - last)
        for (let q = 0; q < stride; q++) ring[offset++] = a[prev + q] + f * (a[next + q] - a[prev + q])
      }
      if (d >= near) for (let q = 0; q < stride; q++) ring[offset++] = a[next + q]
      prev = next
    }
    this.triangle(ring, 0, stride, 2 * stride, surface)
    if (offset === stride * 4) this.triangle(ring, 0, 2 * stride, 3 * stride, surface)
  }
  private triangle(a: Float32Array, i: number, j: number, k: number, surface: Paint) {
    const W = this.surface.width,
      H = this.surface.height,
      output = this.surface.data,
      z = this.depth
    const d0 = 1 / a[i + 2],
      d1 = 1 / a[j + 2],
      d2 = 1 / a[k + 2]
    const x0 = a[i] * d0,
      y0 = a[i + 1] * d0,
      x1 = a[j] * d1,
      y1 = a[j + 1] * d1,
      x2 = a[k] * d2,
      y2 = a[k + 1] * d2
    const L = Math.max(0, Math.ceil(Math.min(x0, x1, x2))),
      R = Math.min(W - 1, Math.max(x0, x1, x2))
    if (L > R) return
    const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2))),
      bottom = Math.min(H - 1, Math.max(y0, y1, y2))
    if (top > bottom) return
    const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if (
      Math.abs(det) < 0.001 ||
      (surface.side === T.FrontSide && det > 0) ||
      (surface.side === T.BackSide && det < 0)
    )
      return
    const du = (y1 - y2) / det,
      eu = (x2 - x1) / det,
      dv = (y2 - y0) / det,
      ev = (x0 - x2) / det
    const map = surface.map
    const dw = -du - dv
    const large = R - L > 24
    const flat =
      a[i + 5] === a[j + 5] &&
      a[i + 5] === a[k + 5] &&
      a[i + 6] === a[j + 6] &&
      a[i + 6] === a[k + 6] &&
      a[i + 7] === a[j + 7] &&
      a[i + 7] === a[k + 7]
    for (let y = top; y <= bottom; y++) {
      let u = du * (L - x2) + eu * (y - y2),
        v = dv * (L - x2) + ev * (y - y2)
      let start = L,
        end = R
      if (large) {
        // Bound each scanline by the three barycentric half-planes. Keep a
        // pixel of slack for shared edges and use the exact inside test below.
        const t = 1 - u - v
        if (du > 0) start = Math.max(start, L - (u + 1e-6) / du)
        if (dv > 0) start = Math.max(start, L - (v + 1e-6) / dv)
        if (dw > 0) start = Math.max(start, L - (t + 1e-6) / dw)
        if (du < 0) end = Math.min(end, L - (u + 1e-6) / du + 1)
        if (dv < 0) end = Math.min(end, L - (v + 1e-6) / dv + 1)
        if (dw < 0) end = Math.min(end, L - (t + 1e-6) / dw + 1)
        start = Math.floor(start)
        u += du * (start - L)
        v += dv * (start - L)
      }
      for (let x = start; x <= end; x++, u += du, v += dv) {
        const t = 1 - u - v
        if (u < -0.000001 || v < -0.000001 || t < -0.000001) continue
        const q = u * d0,
          r = v * d1,
          s = t * d2,
          depth = q + r + s,
          index = y * W + x
        if (z[index] >= depth) continue
        const m = 1 / depth
        let red = flat ? a[i + 5] : (q * a[i + 5] + r * a[j + 5] + s * a[k + 5]) * m
        let green = flat ? a[i + 6] : (q * a[i + 6] + r * a[j + 6] + s * a[k + 6]) * m
        let blue = flat ? a[i + 7] : (q * a[i + 7] + r * a[j + 7] + s * a[k + 7]) * m
        let opacity = surface.opacity
        if (map) {
          let a1 = (q * a[i + 3] + r * a[j + 3] + s * a[k + 3]) * m
          let b1 = (q * a[i + 4] + r * a[j + 4] + s * a[k + 4]) * m
          if (surface.repeat) {
            a1 -= Math.floor(a1)
            b1 -= Math.floor(b1)
          }
          const tx = Math.min(map.width - 1, Math.max(0, Math.floor(a1 * map.width)))
          const ty = Math.min(map.height - 1, Math.max(0, Math.floor(b1 * map.height)))
          const pixel = (tx + ty * map.width) * 4
          red *= map.data[pixel] / 255
          green *= map.data[pixel + 1] / 255
          blue *= map.data[pixel + 2] / 255
          opacity *= map.data[pixel + 3] / 255
        }
        if (opacity <= 0) continue
        if (surface.write) z[index] = depth
        const at = index * 4
        if (opacity === 1) {
          output[at] = red
          output[at + 1] = green
          output[at + 2] = blue
          continue
        }
        output[at] = output[at] * (1 - opacity) + red * opacity
        output[at + 1] = output[at + 1] * (1 - opacity) + green * opacity
        output[at + 2] = output[at + 2] * (1 - opacity) + blue * opacity
      }
    }
  }
}
