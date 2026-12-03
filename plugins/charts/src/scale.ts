// Numbers for chart axes: round steps for the y axis, and labels written the Indian way (1,25,000 / 1.2L / 3.4Cr).
// Plain maths, no zero-native imports, so it is tested on its own (test/scale.test.ts).

export interface NiceScale {
  /** The value at the bottom line. */
  min: number
  /** The value at the top line. */
  max: number
  /** The value between two lines. */
  step: number
  /** Decimals a label needs to show the step exactly (0 for 250, 1 for 2.5). */
  decimals: number
}

// Round steps: each is this times a power of 10.
const STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8]

function decimalsOf(step: number): number {
  for (let d = 0; d <= 6; d++) {
    const scaled = step * 10 ** d
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6 * Math.max(1, scaled)) return d
  }
  return 6
}

/**
 * A y axis of [segments] equal steps that holds every value from [lo] to [hi], with round numbers (0, 250, 500...).
 * [maxDecimals]: only steps a label can show exactly with that many decimals (0: whole numbers, for counts), so a
 * label never reads 4.2 for 4.15. The bottom is 0 when every value is 0 or more and [fromZero] is set; otherwise it
 * is the round number just under [lo].
 */
export function niceScale(lo: number, hi: number, segments = 4, options: { fromZero?: boolean; maxDecimals?: number } = {}): NiceScale {
  const maxD = options.maxDecimals === undefined || !Number.isFinite(options.maxDecimals) ? undefined : Math.max(0, Math.round(options.maxDecimals))
  const n = Math.max(1, Math.round(Number.isFinite(segments) ? segments : 4))
  let a = Number.isFinite(lo) ? lo : 0
  let b = Number.isFinite(hi) ? hi : 0
  if (a > b) [a, b] = [b, a]
  if (options.fromZero) {
    a = Math.min(a, 0)
    b = Math.max(b, 0)
  }
  if (a === b) {
    // One value (or none): give it room above, and below when it isn't 0.
    if (a === 0) b = n
    else if (a > 0) a = options.fromZero ? 0 : Math.max(0, a - Math.abs(a) * 0.5)
    else b = options.fromZero ? 0 : a + Math.abs(a) * 0.5
    if (a === b) b = a + n
  }
  const raw = (b - a) / n
  let pow = 10 ** Math.floor(Math.log10(raw))
  // Walk the round steps upward until [segments] of them, from a round bottom, reach the top.
  for (let guard = 0; guard < 40; guard++) {
    for (const s of STEPS) {
      let step = Math.round(s * pow * 1e9) / 1e9
      if (maxD !== undefined) {
        if (step < 10 ** -maxD - 1e-12 || decimalsOf(step) > maxD) continue
        step = Number(step.toFixed(maxD))
      }
      if (step < raw * 0.999999) continue
      const min = Math.floor(a / step + 1e-9) * step
      const max = min + step * n
      if (max >= b - 1e-9 * Math.abs(b)) {
        const clean = (v: number) => Math.round(v * 1e9) / 1e9
        return { min: clean(min), max: clean(max), step: clean(step), decimals: decimalsOf(clean(step)) }
      }
    }
    pow *= 10
  }
  return { min: a, max: b, step: (b - a) / n, decimals: 2 }
}

/** The values of the lines, bottom first: segments + 1 of them. */
export function scaleTicks(s: NiceScale): number[] {
  const out: number[] = []
  const n = Math.round((s.max - s.min) / s.step)
  for (let i = 0; i <= n; i++) out.push(Math.round((s.min + s.step * i) * 1e9) / 1e9)
  return out
}

/**
 * [value] with Indian digit grouping: 1,25,000 and 12,34,56,789. [decimals] are fixed (1,250.50). The minus goes
 * first.
 */
export function formatIndian(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return String(value)
  const d = Math.max(0, Math.min(6, Math.round(decimals)))
  const fixed = Math.abs(value).toFixed(d)
  const [whole, frac] = fixed.split(".")
  let grouped = whole
  if (whole.length > 3) {
    const last3 = whole.slice(-3)
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")
    grouped = `${rest},${last3}`
  }
  const negative = value < 0 && Number(fixed) !== 0
  return `${negative ? "-" : ""}${grouped}${frac !== undefined ? `.${frac}` : ""}`
}

/** One decimal, without a trailing ".0": 1.5, 2. */
function short(v: number): string {
  const r = Math.round(v * 10) / 10
  return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

/**
 * A short label for an amount, the Indian way: 950, 12k, 1.5L (lakh), 3.4Cr (crore). For an axis or a tight
 * tooltip. Below 1,000 it is the whole number.
 */
export function compactIndian(value: number): string {
  if (!Number.isFinite(value)) return String(value)
  const sign = value < 0 ? "-" : ""
  const v = Math.abs(value)
  if (v >= 1e7) return `${sign}${short(v / 1e7)}Cr`
  if (v >= 1e5) return `${sign}${short(v / 1e5)}L`
  if (v >= 1e3) return `${sign}${short(v / 1e3)}k`
  return `${sign}${Math.round(v)}`
}
