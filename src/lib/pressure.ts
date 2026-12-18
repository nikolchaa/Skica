/** How a pen's pressure becomes brush size. */
export interface PressureSettings {
  /** The curve's two handles, as a cubic Bézier from (0, 0) to (1, 1). */
  curve: [number, number, number, number]
  /** The brush at the lightest and the firmest press, as shares of its size. */
  min: number
  max: number
  /** Pressure below this counts as none, so resting the pen lightly stays at the smallest size. */
  threshold: number
  /** Pressure at or above this counts as full, so the largest size comes without pressing as hard as you can. */
  ceiling: number
  /** 0 follows the pen exactly; towards 1 evens out a shaky hand. */
  smoothing: number
}

export const PRESETS = {
  Linear: [1 / 3, 1 / 3, 2 / 3, 2 / 3],
  Soft: [0.15, 0.55, 0.45, 0.95],
  Firm: [0.55, 0.05, 0.85, 0.45],
  'S-curve': [0.5, 0, 0.5, 1],
} satisfies Record<string, PressureSettings['curve']>

export const DEFAULT_PRESSURE: PressureSettings = {
  curve: [...PRESETS.Linear],
  min: 0,
  max: 1,
  threshold: 0,
  ceiling: 1,
  smoothing: 0,
}

const clamp = (v: number) => Math.min(1, Math.max(0, v))

/** The curve's height at `x`, finding the point along the Bézier whose x matches. */
export function curveAt(x: number, [x1, y1, x2, y2]: PressureSettings['curve']) {
  const at = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3
  let lo = 0
  let hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (at(mid, x1, x2) < x) lo = mid
    else hi = mid
  }
  return clamp(at((lo + hi) / 2, y1, y2))
}

/** The brush size in pixels for a press, never smaller than one pixel. */
export function stampSize(pressure: number, brush: number, s: PressureSettings) {
  const span = s.ceiling - s.threshold
  const p = span > 0 ? clamp((pressure - s.threshold) / span) : pressure >= s.ceiling ? 1 : 0
  const share = s.min + (s.max - s.min) * curveAt(p, s.curve)
  return Math.max(1, Math.round(brush * share))
}

/** Settings read back from storage, with anything missing or out of range put right. */
export function sanitize(value: unknown): PressureSettings {
  const v = (value ?? {}) as Partial<PressureSettings>
  const num = (n: unknown, fallback: number) =>
    typeof n === 'number' && Number.isFinite(n) ? clamp(n) : fallback
  const curve =
    Array.isArray(v.curve) && v.curve.length === 4 && v.curve.every((n) => typeof n === 'number')
      ? (v.curve.map(clamp) as PressureSettings['curve'])
      : [...DEFAULT_PRESSURE.curve]
  const min = num(v.min, DEFAULT_PRESSURE.min)
  const threshold = Math.min(0.9, num(v.threshold, 0))
  return {
    curve: curve as PressureSettings['curve'],
    min,
    max: Math.max(min, num(v.max, DEFAULT_PRESSURE.max)),
    threshold,
    ceiling: Math.max(threshold + 0.05, num(v.ceiling, 1)),
    smoothing: Math.min(0.9, num(v.smoothing, 0)),
  }
}
