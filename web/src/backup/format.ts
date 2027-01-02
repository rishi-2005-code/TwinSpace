import type { Shift } from "../operations/shifts"
import { asset, picture, type Twin, type Sensors } from "../types"
import { check, histories, projectData, shiftHistory } from "./schema"
import { jpegSize, verifyGLB, verifyPLY } from "./geometry"

// TWINSP01 | uint32 LE manifest length | 32 bytes SHA-256(manifest) |
// UTF-8 JSON with ordered lengths and digests | GLB | PLY | JPEGs.
// Digests detect accidental damage. The archive is neither signed nor encrypted.
const signature = "TWINSP01"
const headerSize = 44,
  mb = 1024 * 1024,
  maxArchive = 768 * mb,
  maxJSON = 20 * mb
const tooBig = "This project exceeds the portable backup limits."
const invalid = "Choose a complete .twinspace backup made by this version of TwinSpace."
const damaged = "Backup integrity check failed. Use the original download."
async function digest(blob: Blob) {
  check(crypto.subtle, "Open TwinSpace over HTTPS or localhost to use backups.")
  return new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))
}
const hex = (bytes: Uint8Array) => Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("")
export async function createArchive(twin: Twin, readings: Sensors, entries: Shift[] = []) {
  check(
    !twin.sample && (!twin.role || twin.role === "owner") && twin.status === "ready",
    "Only the owner of a completed twin can create a backup.",
  )
  const project = projectData(twin)
  const shifts = shiftHistory(entries)
  const sensors = histories(readings, project.studio)
  const urls = [
    asset(twin, "model.glb"),
    asset(twin, "cloud.ply"),
    ...project.photos.map((p) => picture(twin, p.id, true)),
  ]
  const files: Blob[] = [],
    parts: { size: number; sha256: string }[] = []
  let total = headerSize
  for (const url of urls) {
    check(url, "Project files are unavailable. Reopen the project and try again.")
    const response = await fetch(url)
    check(response.ok, "Some project files could not be read. Reopen the project and try again.")
    const blob = await response.blob()
    total += blob.size
    check(total <= maxArchive, tooBig)
    files.push(blob)
    parts.push({ size: blob.size, sha256: hex(await digest(blob)) })
  }
  const manifest = new Blob([JSON.stringify({ project, sensors, shifts, parts })])
  check(manifest.size <= maxJSON && total + manifest.size <= maxArchive, tooBig)
  const header = new Uint8Array(headerSize)
  header.set(new TextEncoder().encode(signature))
  new DataView(header.buffer).setUint32(8, manifest.size, true)
  header.set(await digest(manifest), 12)
  return new Blob([header, manifest, ...files], { type: "application/octet-stream" })
}

export async function readArchive(file: Blob) {
  check(file.size > headerSize && file.size <= maxArchive, invalid)
  const header = await file.slice(0, headerSize).arrayBuffer()
  check(new TextDecoder().decode(new Uint8Array(header, 0, 8)) === signature, invalid)
  const length = new DataView(header).getUint32(8, true)
  let offset = headerSize + length
  check(length > 0 && length <= maxJSON && offset < file.size, invalid)
  const manifest = file.slice(headerSize, offset)
  check(hex(await digest(manifest)) === hex(new Uint8Array(header, 12)), damaged)
  const data = JSON.parse(await manifest.text())
  const project = projectData(data?.project)
  const sensors = histories(data.sensors, project.studio)
  const shifts = shiftHistory(data.shifts)
  const parts = data.parts
  check(Array.isArray(parts) && parts.length === project.photos.length + 2, invalid)
  const files: Blob[] = []
  for (const [i, p] of parts.entries()) {
    const max = i === 0 ? 256 * mb : i === 1 ? 120 * mb : 32 * mb
    check(
      Number.isSafeInteger(p?.size) && p.size > 0 && p.size <= max && offset + p.size <= file.size,
      invalid,
    )
    const mime = i === 0 ? "model/gltf-binary" : i === 1 ? "application/octet-stream" : "image/jpeg"
    const blob = file.slice(offset, offset + p.size, mime)
    check(hex(await digest(blob)) === p.sha256, damaged)
    files.push(blob)
    offset += p.size
  }
  check(offset === file.size, invalid)
  const [glb, ply, ...photos] = files
  try {
    await verifyGLB(glb, project.result)
    await verifyPLY(ply, project.result)
  } catch {
    throw new Error("Invalid geometry. Restore a self-contained TwinSpace model.")
  }
  for (const [i, photo] of photos.entries()) {
    const { width, height } = jpegSize(new Uint8Array(await photo.arrayBuffer()))
    check(width === project.photos[i].width && height === project.photos[i].height, invalid)
  }
  return { project, sensors, shifts, glb, ply, photos }
}
