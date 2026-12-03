import { describe, expect, test } from "bun:test"
import type { CanvasCommand, CanvasEntry } from "@zeronative/core"
import { barCommands, barLayout, describeBars, type BarChartSpec } from "../src/bar"
import { toArgb } from "../src/config"
import { bubblePlace, nearestSlot } from "../src/touch"

const cmds = (list: CanvasEntry[]) => list.filter(Boolean) as CanvasCommand[]
const of = <T extends CanvasCommand["type"]>(list: CanvasEntry[], type: T) => cmds(list).filter((c) => c.type === type) as Extract<CanvasCommand, { type: T }>[]

const week: BarChartSpec = {
  data: { labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], datasets: [{ data: [12, 18, 9, 22, 30, 41, 27], color: "#2563EB" }] },
  yAxisLabel: "₹",
  chartConfig: { decimalPlaces: 0 },
}

describe("bar layout", () => {
  test("bars from 0, centred in their slots, taller for bigger values", () => {
    const l = barLayout(week, 320, 200)
    expect(l.scale.min).toBe(0)
    expect(l.bars).toHaveLength(7)
    const [mon, , , , , sat] = l.bars
    expect(mon!.base).toBeCloseTo(l.plotBottom)
    expect(sat!.end).toBeLessThan(mon!.end)
    expect(mon!.x).toBeCloseTo(l.plotLeft + (l.plotRight - l.plotLeft) / 14)
    expect(mon!.width).toBeCloseTo(((l.plotRight - l.plotLeft) / 7) * 0.6)
  })

  test("negative values hang under the 0 line; null draws no bar", () => {
    const spec: BarChartSpec = { data: { labels: ["a", "b", "c"], datasets: [{ data: [5, -3, null] }] } }
    const l = barLayout(spec, 300, 200)
    expect(l.scale.min).toBeLessThan(0)
    expect(l.bars[1]!.end).toBeGreaterThan(l.bars[1]!.base)
    expect(l.bars[0]!.base).toBe(l.bars[1]!.base)
    expect(l.bars[2]).toBeNull()
    const labels = of(barCommands({ ...spec, yAxisLabel: "₹" }, l), "text").map((t) => t.text)
    expect(labels.some((t) => t.startsWith("-₹"))).toBe(true)
    expect(labels.some((t) => t.includes("₹-"))).toBe(false)
  })

  test("bars are at most 48 dp wide", () => {
    const l = barLayout({ data: { labels: ["a"], datasets: [{ data: [1] }] } }, 400, 200)
    expect(l.bars[0]!.width).toBe(48)
  })
})

describe("bar drawing", () => {
  test("each bar: one rounded shape clipped at its base, in its colour", () => {
    const list = barCommands(week, barLayout(week, 320, 200))
    expect(of(list, "roundRect")).toHaveLength(7)
    expect(of(list, "clipRect")).toHaveLength(7)
    expect(of(list, "save")).toHaveLength(7)
    expect(of(list, "restore")).toHaveLength(7)
    expect(of(list, "roundRect")[0].paint?.color).toBe(toArgb("#2563EB"))
  })

  test("custom colours per bar, values on top", () => {
    const spec: BarChartSpec = { ...week, withCustomBarColorFromData: true, showValuesOnTopOfBars: true, data: { ...week.data, datasets: [{ data: [1, 2], colors: ["#16A34A", (o = 1) => `rgba(220, 38, 38, ${o})`] }] } }
    const list = barCommands(spec, barLayout(spec, 320, 200))
    const bars = of(list, "roundRect")
    expect(bars[0].paint?.color).toBe(toArgb("#16A34A"))
    expect(bars[1].paint?.color).toBe(toArgb("#DC2626"))
    expect(of(list, "text").map((t) => t.text)).toContain("₹2")
  })

  test("a picked bar keeps its colour, the others dim", () => {
    const list = barCommands(week, barLayout(week, 320, 200), 2)
    const bars = of(list, "roundRect")
    expect(bars[2].paint?.opacity).toBe(1)
    expect(bars[0].paint?.opacity).toBe(0.35)
  })

  test("the first draw: bar tops and heights follow the motion value", () => {
    const maps: unknown[] = []
    const grow = { __znMotion: 7, map: (i: number[], o: number[]) => (maps.push([i, o]), { __znMotion: 8 }) } as never
    const list = barCommands(week, barLayout(week, 320, 200), null, { grow })
    expect((of(list, "roundRect")[0].h as { __znMotion: number }).__znMotion).toBe(8)
    expect(maps.length).toBeGreaterThan(7)
  })

  test("TalkBack summary", () => {
    expect(describeBars(week)).toBe("Bar chart: Mon ₹12, Tue ₹18, Wed ₹9, Thu ₹22, Fri ₹30, Sat ₹41, Sun ₹27")
  })
})

describe("touch and bubble", () => {
  test("nearestSlot", () => {
    expect(nearestSlot([10, 50, 90], 62)).toBe(1)
    expect(nearestSlot([], 5)).toBeNull()
  })

  test("the bubble is as wide as its text, centred, kept inside, above the point when there is room", () => {
    const short = bubblePlace("Oct · ₹61,000", 160, 120, 120, 320, 200)
    const long = bubblePlace("Oct · ₹4.1L so far · on track ₹45L", 160, 120, 120, 320, 200)
    expect(long.start).toBeLessThan(short.start)
    expect(short.y).toBe(120 - 28 - 12)
    const edge = bubblePlace("Dec · ₹90,000", 315, 20, 20, 320, 200)
    expect(edge.y).toBe(32)
    expect(edge.start).toBeGreaterThan(200)
    expect(bubblePlace("x".repeat(200), 100, 100, 100, 320, 200).start).toBe(0)
  })
})
