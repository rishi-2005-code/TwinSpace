export type Item = { id: number; file: File | string; retained?: number }
const hashes = new WeakMap<Blob, Promise<string>>()

async function digest(file: Blob) {
  const existing = hashes.get(file)
  if (existing) return existing
  const pending = (async () => {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))
    return Array.from(bytes).join(".")
  })()
  hashes.set(file, pending)
  try {
    return await pending
  } catch (e) {
    hashes.delete(file)
    throw e
  }
}

// Only files that share a length need a content check. Retained items are already
// validated by the project store. A read failure never drops an input.
export async function exactCopies(items: Item[], signal?: AbortSignal) {
  const copies = new Map<number, number>()
  const sizes = new Map<number, number>()
  for (const { file } of items)
    if (typeof file !== "string") sizes.set(file.size, (sizes.get(file.size) ?? 0) + 1)
  const first = new Map<string, number>()
  for (const { id, file } of items) {
    if (signal?.aborted) break
    if (typeof file === "string" || sizes.get(file.size) === 1) continue
    try {
      const key = await digest(file)
      const seen = first.get(key)
      if (seen === undefined) first.set(key, id)
      else copies.set(id, seen)
    } catch {
      /* The reconstruction decoder reports unsupported inputs. */
    }
  }
  return copies
}
