import { describe, expect, test } from "bun:test"
import { compactIndian, formatIndian, niceScale, scaleTicks } from "../src/scale"

describe("niceScale", () => {
  test("round steps that hold every value", () => {
    expect(niceScale(0, 92000, 4, { fromZero: true })).toEqual({ min: 0, max: 100000, step: 25000, decimals: 0 })
    expect(niceScale(0, 7, 4, { fromZero: true })).toEqual({ min: 0, max: 8, step: 2, decimals: 0 })
    expect(niceScale(0, 1, 4, { fromZero: true })).toEqual({ min: 0, max: 1, step: 0.25, decimals: 2 })
  })

  test("without fromZero the bottom is the round number under the lowest value", () => {
    const s = niceScale(4.1, 4.8, 4)
    expect(s.min).toBeLessThanOrEqual(4.1)
    expect(s.max).toBeGreaterThanOrEqual(4.8)
    expect(s.min).toBeGreaterThan(3)
    expect(scaleTicks(s)).toHaveLength(5)
  })

  test("maxDecimals: labels show the steps exactly", () => {
    const r = niceScale(4.1, 4.6, 4, { maxDecimals: 1 })
    expect(scaleTicks(r)).toEqual([4, 4.2, 4.4, 4.6, 4.8])
    expect(r.decimals).toBe(1)
    const s = niceScale(0, 3, 4, { fromZero: true, maxDecimals: 0 })
    expect(s.step).toBe(1)
    expect(s.decimals).toBe(0)
    expect(scaleTicks(s)).toEqual([0, 1, 2, 3, 4])
  })

  test("all zero, one value, negatives, nothing finite", () => {
    expect(niceScale(0, 0, 4, { fromZero: true })).toEqual({ min: 0, max: 4, step: 1, decimals: 0 })
    const one = niceScale(500, 500, 4, { fromZero: true })
    expect(one.min).toBe(0)
    expect(one.max).toBeGreaterThanOrEqual(500)
    const neg = niceScale(-120, 80, 4)
    expect(neg.min).toBeLessThanOrEqual(-120)
    expect(neg.max).toBeGreaterThanOrEqual(80)
    expect(niceScale(NaN, Infinity, 4).max).toBeGreaterThan(0)
  })

  test("the lines are exactly segments + 1, with clean numbers", () => {
    for (const hi of [3, 17, 99, 1234, 56789, 0.37, 2.2e7]) {
      const s = niceScale(0, hi, 4, { fromZero: true })
      const t = scaleTicks(s)
      expect(t).toHaveLength(5)
      expect(t[4]).toBeGreaterThanOrEqual(hi)
      // At most about twice the room the values need.
      expect(t[4]).toBeLessThanOrEqual(hi * 2.1)
      for (const v of t) expect(String(v).length).toBeLessThan(12)
    }
  })
})

describe("Indian numbers", () => {
  test("formatIndian groups lakhs and crores", () => {
    expect(formatIndian(0)).toBe("0")
    expect(formatIndian(999)).toBe("999")
    expect(formatIndian(1000)).toBe("1,000")
    expect(formatIndian(125000)).toBe("1,25,000")
    expect(formatIndian(123456789)).toBe("12,34,56,789")
    expect(formatIndian(1250.5, 2)).toBe("1,250.50")
    expect(formatIndian(-125000)).toBe("-1,25,000")
    expect(formatIndian(-0.001, 0)).toBe("0")
  })

  test("compactIndian: k, L, Cr", () => {
    expect(compactIndian(950)).toBe("950")
    expect(compactIndian(12000)).toBe("12k")
    expect(compactIndian(12500)).toBe("12.5k")
    expect(compactIndian(150000)).toBe("1.5L")
    expect(compactIndian(3400000)).toBe("34L")
    expect(compactIndian(34000000)).toBe("3.4Cr")
    expect(compactIndian(-12000)).toBe("-12k")
  })
})
