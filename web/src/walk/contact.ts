import * as T from "three"
import { MeshBVH } from "three-mesh-bvh"
import type { Body } from "./motion"
import type { Box, Position } from "./plan"

// Make a positions-only copy in metre space. The acceleration structure may
// reorder triangles, so it must never own the viewer's shared GLB indices.
function positions(source: T.Object3D) {
  const meshes: T.Mesh[] = []
  let points = 0,
    indices = 0
  source.updateWorldMatrix(true, true)
  source.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const attr = obj.geometry.getAttribute("position")
    if (!attr) return
    points += attr.count
    indices += obj.geometry.index?.count ?? attr.count
    meshes.push(obj)
  })
  if (!points || !indices) throw new Error("The scan contains no walkable surfaces.")
  const array = new Float32Array(points * 3),
    triangles = new Uint32Array(indices)
  const v = new T.Vector3()
  let offset = 0,
    cursor = 0
  for (const m of meshes) {
    const pos = m.geometry.getAttribute("position"),
      index = m.geometry.index
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k)
        .applyMatrix4(m.matrixWorld)
        .toArray(array, (offset + k) * 3)
    }
    for (let i = 0; i < (index?.count ?? pos.count); i++)
      triangles[cursor++] = offset + (index ? index.getX(i) : i)
    offset += pos.count
  }
  const shape = new T.BufferGeometry()
  shape.setAttribute("position", new T.BufferAttribute(array, 3))
  shape.setIndex(new T.BufferAttribute(triangles, 1))
  return shape
}

const radius = 0.235
export function contact(source: T.Object3D) {
  const shape = positions(source)
  const tree = new MeshBVH(shape)
  const ray = new T.Ray(),
    near = new T.Vector3(),
    center = new T.Vector3(),
    normal = new T.Vector3()
  const segment = new T.Line3(),
    bounds = new T.Box3()
  const hit = (from: T.Vector3, direction: T.Vector3, distance: number) =>
    tree.raycastFirst(ray.set(from, direction), T.DoubleSide, 0.001, distance)

  function walk(p: Body, delta: Position) {
    const at = segment.start.set(p.x + delta.x, p.y + 0.54, p.z + delta.z)
    segment.end.set(at.x, p.y + 1.48, at.z)
    // Keep the feet clear of shallow steps. Resolve the shortest horizontal
    // separation between the character capsule and each nearby steep face.
    for (let pass = 0; pass < 3; pass++) {
      bounds.min.copy(at).addScalar(-radius)
      bounds.max.copy(segment.end).addScalar(radius)
      let touched = false
      tree.shapecast({
        intersectsBounds: (box) => box.intersectsBox(bounds),
        intersectsTriangle: (tri) => {
          if (Math.abs(tri.getNormal(normal).y) > 0.68) return
          const distance = tri.closestPointToSegment(segment, near, center)
          if (distance >= radius - 1e-6) return
          const dx = center.x - near.x,
            dz = center.z - near.z,
            d = Math.hypot(dx, dz)
          if (d < 1e-6) return
          const push = (radius - distance) / d
          segment.end.x = at.x += dx * push
          segment.end.z = at.z += dz * push
          touched = true
        },
      })
      if (!touched) break
    }
    // A downwards ray allows stairs and ramps. Gaps in a sparse mesh fall
    // back to the site datum instead of dropping the visitor below the scene.
    ray.origin.set(at.x, p.y + 0.31, at.z)
    ray.direction.set(0, -1, 0)
    const floor = tree.raycastFirst(ray, T.DoubleSide, 0, Math.max(0, p.y + 0.36))
    const height = floor && Math.abs(floor.face?.normal.y ?? 0) > 0.58 ? Math.max(0, floor.point.y) : 0
    const drop = Math.hypot(delta.x, delta.z) * 1.3
    return { x: at.x, z: at.z, y: Math.max(height, p.y - drop) }
  }
  // Project only the pedestrian band of an authored campus. High lintels,
  // arcades, elevated bridges and roofs must remain passable underneath.
  function groundObstacles() {
    const result: Box[] = []
    const attribute = shape.getAttribute("position")
    const index = shape.getIndex()!
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3()
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(attribute, index.getX(i))
      b.fromBufferAttribute(attribute, index.getX(i + 1))
      c.fromBufferAttribute(attribute, index.getX(i + 2))
      if (Math.min(a.y, b.y, c.y) > 2.06 || Math.max(a.y, b.y, c.y) < 0.59) continue
      const left = Math.min(a.x, b.x, c.x),
        right = Math.max(a.x, b.x, c.x)
      const top = Math.min(a.z, b.z, c.z),
        bottom = Math.max(a.z, b.z, c.z)
      result.push({ x: (left + right) * 0.5, z: (top + bottom) * 0.5, w: right - left, d: bottom - top })
    }
    return result
  }
  return { walk, hit, groundObstacles, dispose: () => shape.dispose() }
}
