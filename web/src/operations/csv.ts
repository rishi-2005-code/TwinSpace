// Strict UTF-8, comma-delimited CSV with doubled quotes. Physical line numbers
// survive quoted line breaks so a reviewer can locate a bad record in a file.
export const maxBytes = 2 * 1024 * 1024
export type Row = { line: number; fields: string[] }
export async function readSheet(file: Blob) {
  if (file.size > maxBytes) throw new Error("Choose a CSV file up to 2 MiB.")
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error("Save your spreadsheet as UTF-8 CSV and try again.")
  }
}

export function parseSheet(source: string, kind: "register" | "readings" = "register"): Row[] {
  if (source.length > maxBytes || new TextEncoder().encode(source).length > maxBytes)
    throw new Error("Choose a CSV file up to 2 MiB.")
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(source))
    throw new Error("Use plain text CSV without control characters.")
  const input = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
  const rows: Row[] = []
  let fields: string[] = [],
    field = "",
    line = 1,
    start = 1,
    quoted = false,
    ended = false
  const fail = (message: string) => new Error("Line " + start + " · " + message)
  function push() {
    if (fields.length >= 20) throw fail("Too many columns.")
    fields.push(field)
    field = ""
    ended = false
  }
  function flush() {
    push()
    if (fields.length > 1 || fields[0].trim()) {
      if (kind === "readings" && rows.length >= 1001) throw fail("Choose at most 1,000 observations.")
      if (kind === "register" && rows.length >= 251)
        throw fail("A register can contain up to 250 assets.")
      rows.push({ line: start, fields })
    }
    fields = []
  }
  for (let i = 0; i < input.length; i++) {
    if (field.length > 4096) throw fail("Cell exceeds 4,096 characters.")
    const c = input[i]
    if (quoted) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
          ended = true
        }
      } else {
        field += c
        if (c === "\n") line++
      }
      continue
    }
    if (c === ",") {
      push()
      continue
    }
    if (c === "\n") {
      flush()
      start = ++line
      continue
    }
    if (ended) throw fail("Unexpected text after a quoted value.")
    if (c === '"') {
      if (field) throw fail("A quote must start a cell.")
      quoted = true
    } else field += c
  }
  if (quoted) throw fail("Close the quoted value.")
  if (field.length > 4096) throw fail("Cell exceeds 4,096 characters.")
  if (fields.length || field || ended) flush()
  if (rows.length < 2)
    throw new Error(
      kind === "readings"
        ? "Include column headers and at least one observation."
        : "Include column headers and at least one asset.",
    )
  return rows
}

// Also escape already-prefixed formula-like text so a round trip preserves apostrophes.
const needsPrefix = /^'*(?:[\s\u0000-\u001f]*[=+@-]|[\t\r\n])/u
export const spreadsheetText = (s: string) => (needsPrefix.test(s) ? "'" + s : s)
export const unprefix = (s: string) => (s.startsWith("'") && needsPrefix.test(s) ? s.slice(1) : s)
