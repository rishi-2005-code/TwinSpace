function check(ok: unknown, message: string) {
  if (!ok) throw new Error(message)
}
// Read dimensions before handing the bytes to an image decoder. The browser
// and server encoders generate 8-bit baseline or progressive JPEG.
export function jpegSize(bytes: Uint8Array) {
  const bad = "The backup contains an invalid or oversized JPEG."
  check(bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217, bad)
  let p = 2
  while (p + 8 < bytes.length) {
    check(bytes[p++] === 255, bad)
    while (bytes[p] === 255) p++
    const marker = bytes[p++],
      length = bytes[p] * 256 + bytes[p + 1]
    check(length >= 2 && p + length <= bytes.length && marker !== 218, bad)
    if (marker === 192 || marker === 193 || marker === 194) {
      check(length >= 8 && bytes[p + 2] === 8, bad)
      const width = bytes[p + 5] * 256 + bytes[p + 6],
        height = bytes[p + 3] * 256 + bytes[p + 4]
      check(width > 0 && width <= 2048 && height > 0 && height <= 2048, bad)
      return { width, height }
    }
    p += length
  }
  throw new Error(bad)
}
