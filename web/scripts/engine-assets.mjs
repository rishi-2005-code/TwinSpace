// Build the on-device edition with locally served, integrity-checked runtime files.
// No user-supplied file is ever passed to this build step.
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile, copyFile, readdir } from "node:fs/promises"
import { join, resolve } from "node:path"

const root = resolve(import.meta.dirname, "..")
const target = resolve(root, "site-dist/engine")
const packages = resolve(root, "node_modules")
const sfm = join(packages, "colmap-wasm")
const revision = "4472b7362082ad9968fee890ca0f1e5aca36b93d"
const digest = "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d"
const local = resolve(
  process.env.TWINSPACE_MODELS || resolve(root, "../.data/models"),
  "depth-anything-v2-small-q8.onnx",
)
let model
try {
  model = await readFile(local)
} catch (e) {
  if (e.code !== "ENOENT" || process.env.TWINSPACE_OFFLINE === "1") throw e
  const url =
    "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/" +
    revision +
    "/onnx/model_quantized.onnx"
  const response = await fetch(url)
  if (!response.ok) throw new Error("Could not fetch the depth model. HTTP " + response.status)
  model = Buffer.from(await response.arrayBuffer())
}
if (createHash("sha256").update(model).digest("hex") !== digest)
  throw new Error("Unexpected Q8 depth model checksum")
await mkdir(join(target, "sfm/dist"), { recursive: true })
await mkdir(join(target, "sfm/wasm"), { recursive: true })
// Keep downloads within individual static asset size limits.
for (let n = 0; n < 4; n++) {
  const part = Math.ceil(model.length / 4)
  await writeFile(join(target, "depth-v2-q8-" + n + ".bin"), model.subarray(n * part, (n + 1) * part))
}
await copyFile(join(root, "src/browser/match.wasm"), join(target, "match.wasm"))
for (const sub of ["dist", "wasm"]) {
  for (const name of await readdir(join(sfm, sub))) {
    if (!/\.(m?js|wasm)$/.test(name)) continue
    await copyFile(join(sfm, sub, name), join(target, "sfm", sub, name))
  }
}
const licenses = [
  ["COLMAP WebAssembly", join(sfm, "LICENSE")],
  ["COLMAP dependencies", join(sfm, "THIRD_PARTY_NOTICES.md")],
  ["Delaunator", join(packages, "delaunator/LICENSE")],
  ["robust-predicates", join(packages, "robust-predicates/LICENSE")],
  ["idb", join(packages, "idb/LICENSE")],
  ["ONNX Runtime", join(root, "scripts/onnx-license.txt")],
  [
    "Depth Anything V2 Small, Q8 ONNX Community conversion, revision " + revision,
    join(root, "scripts/apache-license.txt"),
  ],
]
const lines = await Promise.all(
  licenses.map(async ([label, path]) => label + "\n\n" + (await readFile(path, "utf8")).trim()),
)
await writeFile(join(target, "licenses.txt"), lines.join("\n\n") + "\n")
console.log("Verified and packaged the browser reconstruction engines.")
