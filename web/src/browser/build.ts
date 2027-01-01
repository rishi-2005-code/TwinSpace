import { align } from "./align.ts"
import { openDepth, single } from "./depth.ts"
import { orient, estimateViews } from "./views.ts"
import { fuse } from "./volume.ts"
import { paint } from "./texture.ts"
import { pack } from "./formats.ts"
import type { Build, Mesh, Progress } from "./common.ts"

export async function reconstruct(images: Blob[], report: Progress): Promise<Build> {
  if (!images.length) throw new Error("Add at least one photo.")
  const start = performance.now()
  const aligned = await align(images, report)
  const scene = aligned && orient(aligned.scene)
  const model = await openDepth(report, images.length > 1 ? 40 : 5)
  let mesh: Mesh | null = null
  let note: string | null = null
  try {
    if (scene && aligned) {
      const views = await estimateViews(scene, aligned.photos, model, report)
      const geometry = fuse(scene.landmarks, views, report)
      if (geometry) mesh = paint(geometry, scene, views, report)
    }
    if (!mesh) {
      note =
        images.length === 1
          ? "One photo estimates the visible surface. Add overlapping photos for a multi-view reconstruction."
          : "Too little shared geometry for a multi-view model. Showing estimated depth from photo 1. Try more overlapping angles."
      mesh = await single(model, images[0], scene ? (_, s) => report(95, s) : report)
    } else if (mesh.poses.length < images.length) {
      note = `${mesh.poses.length} of ${images.length} photos aligned. Add views between camera positions to capture more of the site.`
    }
  } finally {
    await model.release()
  }
  report(97, "Writing the model and point cloud")
  return pack(mesh, note, start)
}
