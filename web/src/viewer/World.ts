import * as T from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { PLYLoader } from "three/addons/loaders/PLYLoader.js"
import {
  asset,
  type Layers,
  type Mode,
  type Orbit,
  type Pose,
  type Section,
  type Tool,
  type Twin,
  type Vec,
} from "../types"
import { contactShadow, makeGrid } from "./floor"
import { fittedFov } from "./views"
import { Software } from "./software"

interface Events {
  frame: (world: World) => void
  ready: (software: boolean) => void
  loading: (v: boolean) => void
  error: (message: string) => void
  pick: (point: Vec | null) => void
}

const v3 = (p: Vec) => new T.Vector3(...p)
function destroy(root: T.Object3D) {
  const mats = new Set<T.Material>()
  root.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Points || o instanceof T.Line) {
      o.geometry.dispose()
      for (const material of [o.material].flat()) mats.add(material)
    }
  })
  mats.forEach((m) => {
    if ("map" in m && m.map instanceof T.Texture) {
      m.map.image?.close?.()
      m.map.dispose()
    }
    m.dispose()
  })
}

export class World {
  private scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(20, 1, 0.015, 500)
  private controls: OrbitControls
  private renderer: T.WebGLRenderer | Software
  private canvas: HTMLCanvasElement
  private events: Events
  private twin: Twin
  private mesh?: T.Group
  private points?: T.Points<T.BufferGeometry, T.PointsMaterial>
  private grid = makeGrid()
  private shadow?: T.Mesh
  private poses = new T.Group()
  private ray = new T.Raycaster()
  private plane: T.Plane | null = null
  private size = new T.Vector3()
  private min = new T.Vector3()
  private max = new T.Vector3()
  private original = new Map<T.Mesh, T.Material | T.Material[]>()
  private wire = new T.MeshBasicMaterial({
    color: 0x524793,
    wireframe: true,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.72,
  })
  private stop = new AbortController()
  private observer: ResizeObserver
  private pointer?: { x: number; y: number; id: number }
  private queue = 0
  private busy = false
  private home = true
  private mode: Mode = "model"
  private tool: Tool = "orbit"
  private layers: Layers = { grid: true, pins: true, shadows: true, cameras: false }
  private baseDirection = new T.Vector3()
  private centers: number[] = []
  private tracked: { x: number; y: number; z: number }[] = []
  width = 0
  height = 0

  constructor(canvas: HTMLCanvasElement, twin: Twin, events: Events) {
    this.events = events
    this.twin = twin
    this.canvas = canvas
    const ctx = canvas.getContext("webgl2", {
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    })
    if (ctx) {
      this.renderer = new T.WebGLRenderer({ canvas, context: ctx, alpha: true, antialias: true })
      this.renderer.setClearColor(0, 0)
      this.renderer.localClippingEnabled = true
    } else {
      this.renderer = new Software(canvas)
    }
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = false
    this.controls.rotateSpeed = 0.81
    this.controls.screenSpacePanning = true
    this.controls.minDistance = 0.18
    this.controls.maxDistance = 120
    this.controls.zoomToCursor = true
    this.controls.addEventListener("change", this.refresh)
    this.controls.addEventListener("start", () => {
      this.home = false
    })
    this.scene.add(this.grid, this.poses)
    this.poses.visible = false
    const s = { signal: this.stop.signal }
    canvas.addEventListener("pointerdown", this.down, s)
    canvas.addEventListener("pointerup", this.up, s)
    canvas.addEventListener(
      "pointercancel",
      () => {
        this.pointer = undefined
      },
      s,
    )
    canvas.addEventListener("dblclick", this.recenter, s)
    canvas.addEventListener("webglcontextlost", this.lost, s)
    canvas.addEventListener("webglcontextrestored", this.refresh, s)
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(canvas)
    this.resize()
    void this.load()
  }

  private lost = (event: Event) => {
    event.preventDefault()
    this.events.error("3D graphics were interrupted. Reload the viewer to resume.")
  }
  private async bytes(name: "model.glb" | "cloud.ply") {
    const response = await fetch(asset(this.twin, name), { signal: this.stop.signal })
    if (!response.ok) throw new Error("Could not load the model")
    return response.arrayBuffer()
  }

  private async load() {
    try {
      const gltf = await new GLTFLoader().parseAsync(await this.bytes("model.glb"), "")
      if (this.stop.signal.aborted) {
        destroy(gltf.scene)
        return
      }
      const mesh = (this.mesh = gltf.scene)
      mesh.updateMatrixWorld(true)
      mesh.traverse((obj) => {
        if (!(obj instanceof T.Mesh)) return
        this.original.set(obj, obj.material)
        const pos = obj.geometry.getAttribute("position")
        const v = new T.Vector3()
        // Cache representative surface points for tight framing even on mobile.
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 18000))) {
          v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
          this.tracked.push({ x: v.x, y: v.y, z: v.z })
        }
      })
      const bounds = new T.Box3().setFromObject(mesh)
      bounds.getSize(this.size)
      this.min.copy(bounds.min)
      this.max.copy(bounds.max)
      const floor = this.min.y - 0.015
      this.grid.position.y = floor
      this.shadow = contactShadow(this.size, !!this.twin.sample)
      this.shadow.position.y = floor + 0.005
      this.scene.add(this.shadow, mesh)
      this.buildFrusta()
      const cameras = this.twin.result!.cameras
      const depth = this.twin.result?.mode === "depth"
      const allAround = cameras.length > 2 && cameras.some((c) => c.position[2] < -1.5)
      const angle =
        this.twin.id === "atrium"
          ? [0.61, 0.47, 1]
          : this.twin.id === "villa"
            ? [0.61, 0.63, 1]
            : [0.68, this.height < 710 ? 0.55 : 0.642, 1]
      this.baseDirection
        .fromArray(
          this.twin.sample
            ? angle
            : depth
              ? [0.115, 0.055, 1]
              : allAround
                ? [0.58, 0.61, 1]
                : [0.16, 0.105, 1],
        )
        .normalize()
      this.camera.fov = depth ? 41 : this.twin.sample ? 16 : 26
      this.camera.updateProjectionMatrix()
      this.setDisplay()
      this.fit()
      this.draw()
      this.events.ready(this.renderer instanceof Software)
    } catch (err) {
      if (!this.stop.signal.aborted) {
        console.error(err)
        this.events.error("The 3D model couldn’t load. Check your connection and retry.")
      }
    }
  }

  private buildFrusta() {
    const lines: number[] = []
    for (const pose of this.twin.result!.cameras) {
      const p = v3(pose.position)
      const d = v3(pose.direction)
      const u = v3(pose.up)
      const r = d.clone().cross(u).normalize()
      const c = p.clone().addScaledVector(d, 0.45)
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([x, y]) =>
        c
          .clone()
          .addScaledVector(r, 0.26 * x)
          .addScaledVector(u, (0.26 * y) / pose.aspect),
      )
      corners.forEach((corner, i) =>
        lines.push(
          ...p.toArray(),
          ...corner.toArray(),
          ...corner.toArray(),
          ...corners[(i + 1) % 4].toArray(),
        ),
      )
    }
    if (!lines.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute("position", new T.Float32BufferAttribute(lines, 3))
    this.poses.add(new T.LineSegments(geo, new T.LineBasicMaterial({ color: 0x6e4ee4 })))
    this.poses.name = "poses"
  }

  private async loadPoints() {
    if (this.busy || this.points) return
    this.busy = true
    this.events.loading(true)
    try {
      const buffer = await this.bytes("cloud.ply")
      if (this.stop.signal.aborted) return
      const geo = new PLYLoader().parse(buffer)
      const mat = new T.PointsMaterial({ size: 1.75, sizeAttenuation: false, vertexColors: true })
      this.points = new T.Points(geo, mat)
      this.scene.add(this.points)
      this.setDisplay()
    } catch {
      if (!this.stop.signal.aborted)
        this.events.error("The point cloud couldn’t load. Please try again.")
    } finally {
      this.busy = false
      if (!this.stop.signal.aborted) this.events.loading(false)
    }
  }

  // Copy transforms while retaining the original materials even if the
  // inspection viewport currently displays points, wireframe or a section.
  walkSource() {
    if (!this.mesh) return null
    this.mesh.updateWorldMatrix(true, true)
    const source = new T.Group()
    for (const [part, material] of this.original) {
      const clone = new T.Mesh(part.geometry, material)
      clone.matrix.copy(part.matrixWorld)
      clone.matrixAutoUpdate = false
      source.add(clone)
    }
    return source
  }

  private setDisplay() {
    if (!this.mesh) return
    const showPoints = this.mode === "points"
    if (showPoints && !this.points) void this.loadPoints()
    if (this.points) this.points.visible = showPoints
    this.mesh.visible = !showPoints || !this.points
    this.grid.visible = this.layers.grid
    this.poses.visible = this.layers.cameras
    if (this.shadow) this.shadow.visible = this.layers.shadows && this.mode === "model" && !this.plane
    for (const [obj, material] of this.original) {
      obj.material = this.mode === "wireframe" ? this.wire : material
      for (const m of [obj.material].flat()) {
        m.clippingPlanes = this.plane ? [this.plane] : []
      }
    }
    if (this.points) this.points.material.clippingPlanes = this.plane ? [this.plane] : []
    this.refresh()
  }

  configure(mode: Mode, tool: Tool, layers: Layers, section: Section | null) {
    this.mode = mode
    this.tool = tool
    this.layers = layers
    this.controls.mouseButtons.LEFT = tool === "pan" ? T.MOUSE.PAN : T.MOUSE.ROTATE
    this.controls.touches.ONE = tool === "pan" ? T.TOUCH.PAN : T.TOUCH.ROTATE
    this.plane = null
    if (section) {
      const { axis, flipped, value } = section
      const normal = new T.Vector3()
      normal[axis] = flipped ? 1 : -1
      const offset = T.MathUtils.lerp(this.min[axis], this.max[axis], value)
      this.plane = new T.Plane(normal, -offset * normal[axis])
    }
    this.setDisplay()
  }

  private lens: Pick<Orbit, "fov" | "aspect"> | null = null
  private resize = () => {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight
    if (!w || !h) return
    this.width = w
    this.height = h
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    if (this.lens) this.camera.fov = fittedFov(this.lens, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    if (this.home && this.mesh) this.fit()
    this.refresh()
  }

  private refresh = () => {
    if (this.queue || this.stop.signal.aborted) return
    this.queue = requestAnimationFrame(() => {
      this.queue = 0
      this.draw()
    })
  }

  private draw() {
    if (!this.mesh || !this.width || !this.height) return
    this.camera.updateMatrixWorld()
    if (this.points)
      this.points.material.size = Math.max(1.3, Math.min(5, 48 / this.controls.getDistance()))
    this.renderer.render(this.scene, this.camera)
    this.events.frame(this)
  }

  fit(direction?: Vec) {
    if (!this.mesh || !this.height) return
    this.lens = null
    const dir = direction ? v3(direction).normalize() : this.baseDirection
    const up = new T.Vector3(0, 1, 0)
    const right = new T.Vector3().crossVectors(up, dir).normalize()
    up.crossVectors(dir, right).normalize()
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity
    this.centers.length = 0
    for (const p of this.tracked) {
      const x = right.dot(p),
        y = up.dot(p),
        z = dir.dot(p)
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      this.centers.push(x, y, z)
    }
    const mobile = this.width < 650
    const tanY = Math.tan((this.camera.fov * Math.PI) / 360)
    const tanX = tanY * this.camera.aspect
    const fillY = Math.min(0.755, Math.max(0.45, 1 - (mobile ? 190 : 184) / this.height))
    const fillX = mobile ? 0.94 : 0.86
    let targetX = (minX + maxX) / 2,
      targetY = (minY + maxY) / 2,
      distance = 1
    // Refine for perspective. The closest points need more room than the back.
    for (let iteration = 0; iteration < 3; iteration++) {
      distance = 1
      for (let i = 0; i < this.centers.length; i += 3) {
        const x = Math.abs(this.centers[i] - targetX),
          y = Math.abs(this.centers[i + 1] - targetY),
          z = this.centers[i + 2]
        distance = Math.max(distance, z + Math.max(x / (tanX * fillX), y / (tanY * fillY)))
      }
      minX = minY = Infinity
      maxX = maxY = -Infinity
      for (let i = 0; i < this.centers.length; i += 3) {
        const f = distance / (distance - this.centers[i + 2])
        const x = (this.centers[i] - targetX) * f,
          y = (this.centers[i + 1] - targetY) * f
        minX = Math.min(minX, x)
        maxX = Math.max(maxX, x)
        minY = Math.min(minY, y)
        maxY = Math.max(maxY, y)
      }
      targetX += (minX + maxX) / 2
      targetY += (minY + maxY) / 2
    }
    const target = right
      .multiplyScalar(targetX)
      .addScaledVector(up, targetY - (distance * tanY * (mobile ? 18 : 54)) / this.height)
    this.controls.target.copy(target)
    this.camera.position.copy(target).addScaledVector(dir, distance)
    this.camera.up.set(0, 1, 0)
    this.controls.maxDistance = Math.max(120, distance * 2)
    this.controls.update()
    this.home = !direction
    this.refresh()
  }

  orbit(): Orbit {
    return {
      position: this.camera.position.toArray(),
      target: this.controls.target.toArray(),
      up: this.camera.up.clone().normalize().toArray(),
      fov: this.camera.fov,
      aspect: this.camera.aspect,
    }
  }
  restore(camera: Orbit) {
    this.lens = { fov: camera.fov, aspect: camera.aspect }
    this.home = false
    this.camera.position.copy(v3(camera.position))
    this.camera.up.copy(v3(camera.up)).normalize()
    this.controls.target.copy(v3(camera.target))
    this.controls.maxDistance = Math.max(this.controls.maxDistance, this.controls.getDistance())
    this.camera.fov = fittedFov(camera, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.refresh()
  }
  pose(pose: Pose) {
    const position = v3(pose.position),
      direction = v3(pose.direction)
    this.camera.position.copy(position)
    this.camera.up.copy(v3(pose.up)).normalize()
    this.controls.target
      .copy(position)
      .addScaledVector(direction, Math.max(0.8, -position.dot(direction)))
    this.lens = { fov: pose.fov, aspect: pose.aspect }
    this.camera.fov = fittedFov(pose, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.home = false
    this.controls.update()
    this.refresh()
  }

  reset() {
    this.lens = null
    this.camera.fov = this.twin.result?.mode === "depth" ? 41 : this.twin.sample ? 16 : 26
    this.camera.updateProjectionMatrix()
    this.fit()
  }

  zoom(multiplier: number) {
    const offset = this.camera.position.clone().sub(this.controls.target)
    this.camera.position.copy(this.controls.target).addScaledVector(offset, multiplier)
    this.controls.update()
    this.home = false
    this.refresh()
  }

  focus(point: Vec) {
    const target = v3(point)
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    const dist = this.controls.getDistance()
    this.controls.target.copy(target)
    this.camera.position.copy(target).addScaledVector(dir, dist)
    this.controls.update()
    this.home = false
    this.refresh()
  }

  spin(dx: number, dy: number) {
    const v = this.camera.position.clone().sub(this.controls.target)
    const spherical = new T.Spherical().setFromVector3(v)
    spherical.theta += dx
    spherical.phi += dy
    spherical.makeSafe()
    this.camera.position.setFromSpherical(spherical).add(this.controls.target)
    this.controls.update()
    this.home = false
    this.refresh()
  }

  project(point: Vec) {
    const v = v3(point)
    const cut = this.plane && this.plane.distanceToPoint(v) < -0.001
    v.project(this.camera)
    return {
      x: ((1 + v.x) * this.width) / 2,
      y: ((1 - v.y) * this.height) / 2,
      visible: !cut && v.z < 1 && v.z > -1,
    }
  }

  private hit(event: MouseEvent): Vec | null {
    if (!this.mesh) return null
    const rect = this.canvas.getBoundingClientRect()
    const mouse = new T.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((event.clientY - rect.top) / rect.height) * 2,
    )
    this.ray.setFromCamera(mouse, this.camera)
    const hit = this.ray
      .intersectObject(this.mesh, true)
      .find((h) => !this.plane || this.plane.distanceToPoint(h.point) >= 0)
    return hit ? hit.point.toArray() : null
  }

  private down = (e: PointerEvent) => {
    this.pointer =
      e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : undefined
  }
  private up = (e: PointerEvent) => {
    const a = this.pointer
    this.pointer = undefined
    if (!a || a.id !== e.pointerId || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 5) return
    if (this.tool !== "orbit" && this.tool !== "pan") this.events.pick(this.hit(e))
  }
  private recenter = (event: MouseEvent) => {
    if (this.tool !== "orbit" && this.tool !== "pan") return
    const point = this.hit(event)
    if (point) this.focus(point)
  }

  async snapshot() {
    this.draw()
    const out = document.createElement("canvas")
    out.width = this.canvas.width
    out.height = this.canvas.height
    const ctx = out.getContext("2d")!
    ctx.fillStyle = "#f5f6fa"
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(this.canvas, 0, 0)
    return new Promise<Blob>((resolve, reject) =>
      out.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Snapshot failed."))), "image/png"),
    )
  }

  dispose() {
    this.stop.abort()
    this.observer.disconnect()
    this.controls.dispose()
    cancelAnimationFrame(this.queue)
    for (const [mesh, mat] of this.original) mesh.material = mat
    destroy(this.scene)
    this.wire.dispose()
    this.renderer.dispose()
  }
}
