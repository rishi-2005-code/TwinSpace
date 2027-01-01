import { registerHooks, stripTypeScriptTypes } from "node:module"
import { readFileSync } from "node:fs"
import { resolve as resolvePath } from "node:path"
import { pathToFileURL } from "node:url"
import { extname } from "node:path"
const src = pathToFileURL(resolvePath(import.meta.dirname, "../src") + "/").href
registerHooks({
  resolve(id, context, next) {
    if (context.parentURL?.startsWith(src) && id.startsWith(".") && !extname(id)) id += ".ts"
    if (id.endsWith(".json") && context.parentURL?.startsWith(src))
      return { ...next(id, context), importAttributes: { type: "json" } }
    return next(id, context)
  },
  load(url, context, next) {
    if (!url.startsWith(src) || !url.endsWith(".ts")) return next(url, context)
    const source = readFileSync(new URL(url), "utf8").replaceAll("import.meta.env.MODE", '"browser"')
    return {
      format: "module",
      source: stripTypeScriptTypes(source, { mode: "transform" }),
      shortCircuit: true,
    }
  },
})
