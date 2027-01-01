import * as T from "three"
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js"

export type Finish = string | T.Material

// Geometry and materials belong to the walk session. Meshes may share them,
// including the moving parts of the character and repeated building details.
export class Parts {
  canvas: (w: number, h: number) => HTMLCanvasElement = () => document.createElement("canvas")
  readonly boxShape = new T.BoxGeometry()
  readonly roundShape = new T.SphereGeometry(1, 16, 12)
  readonly tubeShape = new T.CylinderGeometry(1, 1, 1, 20)
  readonly surfaces = new Map<string, T.Material>()
  readonly shapes = new Set<T.BufferGeometry>([this.boxShape, this.roundShape, this.tubeShape])
  readonly textures = new Set<T.Texture>()
  private curves = new Map<string, T.BufferGeometry>()
  material(finish: Finish) {
    if (typeof finish !== "string") return finish
    let surface = this.surfaces.get(finish)
    if (!surface) {
      surface = new T.MeshStandardMaterial({ color: finish, roughness: 0.83, metalness: 0.04 })
      this.surfaces.set(finish, surface)
    }
    return surface
  }
  ink(name: string, make: () => T.Material) {
    let surface = this.surfaces.get(name)
    if (!surface) {
      surface = make()
      this.surfaces.set(name, surface)
    }
    return surface
  }
  group(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const g = new T.Group()
    g.position.set(x, y, z)
    parent.add(g)
    return g
  }
  mesh(parent: T.Object3D, shape: T.BufferGeometry, finish: Finish, x: number, y: number, z: number) {
    const m = new T.Mesh(shape, this.material(finish))
    this.shapes.add(shape)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  box(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    finish: Finish,
    r = 0,
  ) {
    if (r > 0) {
      const key = [w, h, d, r].join("/")
      let geometry = this.curves.get(key)
      if (!geometry) {
        geometry = new RoundedBoxGeometry(w, h, d, 1, r)
        this.curves.set(key, geometry)
      }
      return this.mesh(parent, geometry, finish, x, y, z)
    }
    const m = this.mesh(parent, this.boxShape, finish, x, y, z)
    m.scale.set(w, h, d)
    return m
  }
  oval(
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    finish: Finish,
  ) {
    const m = this.mesh(parent, this.roundShape, finish, x, y, z)
    m.scale.set(rx, ry, rz)
    return m
  }
  tube(parent: T.Object3D, x: number, y: number, z: number, r: number, height: number, finish: Finish) {
    const m = this.mesh(parent, this.tubeShape, finish, x, y, z)
    m.scale.set(r, height, r)
    return m
  }
  // A solid of revolution described as [height, radius] in the object's local frame.
  profile(parent: T.Object3D, outline: [number, number][], depth: number, finish: Finish) {
    const geometry = new T.LatheGeometry(
      outline.map(([y, r]) => new T.Vector2(r, y)),
      20,
    )
    const m = this.mesh(parent, geometry, finish, 0, 0, 0)
    m.scale.z = depth
    return m
  }
  private batches = new Set<T.InstancedMesh>()
  // Batch only static opaque geometry within one visibility group. Movable
  // doors, the actor, photo loads and transparent shadows keep their own draw.
  batch(root: T.Group) {
    const groups = new Map<string, T.Mesh[]>()
    root.updateWorldMatrix(true, true)
    root.traverseVisible((m) => {
      if (
        !(m instanceof T.Mesh) ||
        m instanceof T.InstancedMesh ||
        Array.isArray(m.material) ||
        m.material.transparent
      )
        return
      const key = [m.geometry.id, m.material.id, m.castShadow, m.receiveShadow].join("/")
      const rows = groups.get(key) ?? []
      rows.push(m)
      groups.set(key, rows)
    })
    const transform = root.matrixWorld.clone().invert()
    for (const items of groups.values()) {
      if (items.length < 4) continue
      const first = items[0],
        batch = new T.InstancedMesh(first.geometry, first.material, items.length)
      batch.castShadow = first.castShadow
      batch.receiveShadow = first.receiveShadow
      const m = new T.Matrix4()
      for (let i = 0; i < items.length; i++) {
        batch.setMatrixAt(i, m.multiplyMatrices(transform, items[i].matrixWorld))
        items[i].removeFromParent()
      }
      batch.computeBoundingSphere()
      root.add(batch)
      this.batches.add(batch)
    }
  }
  dispose() {
    for (const batch of this.batches) batch.dispose()
    this.batches.clear()
    for (const shape of this.shapes) shape.dispose()
    for (const material of this.surfaces.values()) material.dispose()
    for (const map of this.textures) map.dispose()
    this.shapes.clear()
    this.surfaces.clear()
    this.curves.clear()
    this.textures.clear()
  }
}
