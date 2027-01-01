import { reconstruct } from "./build.ts"
import type { Message } from "./common.ts"

const reply = (value: Message) => self.postMessage(value)
self.onmessage = async (event: MessageEvent<Blob[]>) => {
  try {
    const done = await reconstruct(event.data, (progress, stage) => reply({ progress, stage }))
    reply({ done })
  } catch (e) {
    console.error("Reconstruction stopped", e)
    const message = e instanceof Error ? e.message : ""
    const usable =
      /^(A reconstruction file|The depth model|Depth could|No visible|The reconstructed)/.test(message)
    reply({
      error: usable
        ? message
        : "The browser could not finish this build. Use a recent browser, check your connection, or try fewer photos.",
    })
  }
}
