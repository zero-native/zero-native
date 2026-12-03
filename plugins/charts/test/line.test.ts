import { describe, expect, test } from "bun:test"
import type { CanvasCommand, CanvasEntry } from "@zeronative/core"
import { toArgb } from "../src/config"
import { describeLine, lineCommands, lineLayout, nearestIndex, pointsAt, xLabelIndexes, yLabel, type LineChartSpec } from "../src/line"

const cmds = (list: CanvasEntry[]) => list.filter(Boolean) as CanvasCommand[]
const paths = (list: CanvasEntry[]) => cmds(list).filter((c) => c.type === "path") as Extract<CanvasCommand, { type: "path" }>[]
const texts = (list: CanvasEntry[]) => (cmds(list).filter((c) => c.type === "text") as Extract<CanvasCommand, { type: "text" }>[]).map((t) => t.text)

// The old app's sales chart: solid past months, and a dashed line over them that ends at this month's projection.
const sales: LineChartSpec = {
  data: {
    labels: ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    datasets: [
      { data: [42000, 51000, 38000, 61000, 72000], color: (o = 1) => `rgba(37, 99, 235, ${o})`, strokeWidth: 3, withDots: false },
      { data: [42000, 51000, 38000, 61000, 72000, 90000], color: (o = 1) => `rgba(14, 165, 233, ${o * 0.9})`, strokeWidth: 2.2, strokeDashArray: [5, 5] },
    ],
  },
  bezier: true,
  yAxisLabel: "₹",
  formatYLabel: (v) => `${Math.round(Number(v) / 1000)}k`,
  getDotColor: (_v, i) => (i === 5 ? "#16a34a" : "#2563eb"),
  chartConfig: { propsForBackgroundLines: { strokeDasharray: "4 4", stroke: "rgba(226, 232, 240, 0.7)" } },
}

describe("layout", () => {
  test("point j of every dataset sits at label j", () => {
    const l = lineLayout(sales, 320, 210)
    expect(l.xs).toHaveLength(6)
    expect(l.points[0][4]!.x).toBe(l.points[1][4]!.x)
    expect(l.points[0][5]).toBeNull()
    expect(l.points[1][5]!.value).toBe(90000)
    // Higher value, higher on screen; everything inside the plot.
    expect(l.points[1][5]!.y).toBeLessThan(l.points[1][4]!.y)
    for (const ds of l.points) for (const p of ds) if (p) expect(p.y).toBeGreaterThanOrEqual(l.plotTop - 0.01)
    expect(l.xs[0]).toBeGreaterThan(l.plotLeft)
    expect(l.xs[5]).toBeLessThan(l.plotRight)
  })

  test("y labels as react-native-chart-kit writes them", () => {
    const l = lineLayout(sales, 320, 210)
    expect(l.scale.max).toBe(90000)
    expect(yLabel(sales, l.scale.max, 0)).toBe("₹90k")
    expect(texts(lineCommands(sales, l))).toContain("₹90k")
    const zero = lineLayout({ ...sales, fromZero: true }, 320, 210)
    expect(texts(lineCommands({ ...sales, fromZero: true }, zero))).toContain("₹0k")
  })

  test("nearestIndex picks the closest label", () => {
    const l = lineLayout(sales, 320, 210)
    expect(nearestIndex(l, -50)).toBe(0)
    expect(nearestIndex(l, l.xs[3] + 3)).toBe(3)
    expect(nearestIndex(l, 9999)).toBe(5)
    expect(pointsAt(l, 5).map((p) => p.dataset)).toEqual([1])
  })

  test("one label, no data, gaps", () => {
    const one = lineLayout({ data: { labels: ["Today"], datasets: [{ data: [5] }] } }, 300, 200)
    expect(one.xs[0]).toBeCloseTo((one.plotLeft + one.plotRight) / 2)
    const none = lineLayout({ data: { labels: [], datasets: [] } }, 300, 200)
    expect(none.xs).toEqual([])
    expect(cmds(lineCommands({ data: { labels: [], datasets: [] } }, none)).length).toBeGreaterThan(0) // the grid
    const gap = { data: { labels: ["a", "b", "c", "d", "e"], datasets: [{ data: [1, 2, null, 4, 5] }] } }
    const lines = paths(lineCommands(gap, lineLayout(gap, 300, 200))).filter((p) => p.paint?.style === "stroke")
    expect(lines).toHaveLength(2)
  })
})

describe("drawing", () => {
  test("fills before lines, dashed second line, dots with their colours", () => {
    const list = lineCommands(sales, lineLayout(sales, 320, 210))
    const ps = paths(list)
    const firstLine = ps.findIndex((p) => p.paint?.style === "stroke")
    const lastFill = ps.map((p) => p.paint?.style).lastIndexOf("fill")
    expect(lastFill).toBeLessThan(firstLine)
    const strokes = ps.filter((p) => p.paint?.style === "stroke")
    expect(strokes[0].paint?.dash).toBeUndefined()
    expect(strokes[1].paint?.dash).toEqual([5, 5])
    expect(strokes[0].d).toContain("C") // bezier
    const dots = cmds(list).filter((c) => c.type === "circle") as Extract<CanvasCommand, { type: "circle" }>[]
    // Only the second dataset has dots: 6 of them; the last is green.
    expect(dots).toHaveLength(6)
    expect(dots[5].paint?.color).toBe(toArgb("#16a34a"))
  })

  test("the colour function gets the opacity (react-native-chart-kit's way)", () => {
    const list = lineCommands(sales, lineLayout(sales, 320, 210))
    const fill = paths(list).find((p) => p.paint?.style === "fill")!
    const [top, bottom] = fill.paint!.linearGradient!.colors as number[]
    expect(top >>> 24).toBe(Math.round(255 * 0.2))
    expect(bottom >>> 24).toBe(0)
  })

  test("a selected label adds a marker line and rings", () => {
    const l = lineLayout(sales, 320, 210)
    const plain = cmds(lineCommands(sales, l)).length
    const picked = cmds(lineCommands(sales, l, 4))
    // A line, and 3 circles for each of the 2 datasets with a value there.
    expect(picked.length).toBe(plain + 1 + 6)
  })

  test("hollow dots: background inside, ring in the line's colour", () => {
    const spec: LineChartSpec = { data: { labels: ["a", "b"], datasets: [{ data: [1, 2], color: "#9333EA", dotStyle: "hollow" }] } }
    const dots = cmds(lineCommands(spec, lineLayout(spec, 300, 200))).filter((c) => c.type === "circle") as Extract<CanvasCommand, { type: "circle" }>[]
    expect(dots).toHaveLength(4)
    expect(dots[0].paint?.color).toBe(0xffffffff)
    expect(dots[1].paint?.style).toBe("stroke")
    expect(dots[1].paint?.color).toBe(toArgb("#9333EA"))
  })

  test("motion values go to the line trim and the fade", () => {
    const trim = { __znMotion: 101 } as never
    const fade = { __znMotion: 102 } as never
    const list = lineCommands(sales, lineLayout(sales, 320, 210), null, { line: trim, fade })
    const ps = paths(list)
    expect(ps.find((p) => p.paint?.style === "stroke")!.trimEnd).toBe(trim)
    expect(ps.find((p) => p.paint?.style === "fill")!.paint!.opacity).toBe(fade)
  })

  test("x labels thin out so they don't overlap, the last always shows", () => {
    const labels = Array.from({ length: 31 }, (_, i) => `${i + 1} Dec`)
    const spec: LineChartSpec = { data: { labels, datasets: [{ data: labels.map((_, i) => i) }] } }
    const l = lineLayout(spec, 320, 200)
    const shown = xLabelIndexes(l, labels)
    expect(shown[0]).toBe(0)
    expect(shown[shown.length - 1]).toBe(30)
    expect(shown.length).toBeLessThan(12)
  })

  test("TalkBack summary", () => {
    expect(describeLine(sales)).toBe("Line chart: Jul ₹42000, Aug ₹51000, Sep ₹38000, Oct ₹61000, Nov ₹72000")
  })
})
