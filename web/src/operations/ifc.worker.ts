import { ifc } from "./ifc"
import { niceError, type Twin } from "../types"

// Tessellation can contain hundreds of thousands of triangles. Keep STEP
// formatting out of the renderer and transfer the source buffer once.
self.onmessage = async (event: MessageEvent<{ twin: Twin; bytes: ArrayBuffer }>) => {
  try {
    self.postMessage({ blob: await ifc(event.data.twin, event.data.bytes) })
  } catch (error) {
    self.postMessage({ error: niceError(error) })
  }
}
