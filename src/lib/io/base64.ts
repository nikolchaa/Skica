export function toBase64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export function fromBase64(text: string): Uint8Array {
  const raw = atob(text)
  const out = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/** Pixels as `[run length, colour]` pairs. */
export function encodeRuns(pixels: Uint32Array): Uint8Array {
  const runs: number[] = []
  for (let i = 0; i < pixels.length;) {
    let j = i + 1
    while (j < pixels.length && pixels[j] === pixels[i]) j++
    runs.push(j - i, pixels[i])
    i = j
  }
  return new Uint8Array(new Uint32Array(runs).buffer)
}

export function decodeRuns(bytes: Uint8Array, length: number): Uint32Array<ArrayBuffer> {
  const runs = new Uint32Array(bytes.slice().buffer)
  const out = new Uint32Array(length)
  let at = 0
  for (let i = 0; i + 1 < runs.length && at < length; i += 2) {
    out.fill(runs[i + 1], at, Math.min(length, at + runs[i]))
    at += runs[i]
  }
  return out
}
