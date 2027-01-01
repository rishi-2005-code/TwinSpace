// Object URLs stay scoped to this page. Never save them to IndexedDB or share
// them with another user. Reopening a project creates fresh URLs from its blobs.
export const onDevice = import.meta.env.MODE === "browser"

type ImagePair = { full: Blob; thumb: Blob }
type Files = { images: ImagePair[]; glb?: Blob; ply?: Blob }
type LocalLinks = { images: { full: string; thumb: string }[]; glb?: string; ply?: string }
const links = new Map<string, LocalLinks>()
export const localLinks = (id: string) => links.get(id)
export function attach(id: string, files: Files) {
  const value = links.get(id) ?? {
    images: files.images.map(({ full, thumb }) => ({
      full: URL.createObjectURL(full),
      thumb: URL.createObjectURL(thumb),
    })),
  }
  if (files.glb && !value.glb) value.glb = URL.createObjectURL(files.glb)
  if (files.ply && !value.ply) value.ply = URL.createObjectURL(files.ply)
  links.set(id, value)
}
export function release(id: string) {
  const current = links.get(id)
  if (!current) return
  for (const pair of current.images) {
    URL.revokeObjectURL(pair.full)
    URL.revokeObjectURL(pair.thumb)
  }
  if (current.glb) URL.revokeObjectURL(current.glb)
  if (current.ply) URL.revokeObjectURL(current.ply)
  links.delete(id)
}
