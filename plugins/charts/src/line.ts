// LineChart's maths and drawing: where every point goes, and the <Canvas> commands for a size. No components here, so
// it is tested without a phone (test/line.test.ts). LineChart.tsx measures the width, handles touch and animation.
import { draw, smoothPath, type CanvasEntry, type CanvasNum } from "@zeronative/core"
import { colorAt, dashOf, num, textWidth, toArgb, weightOf, type ChartColor, type ChartConfig, type DotProps } from "./config"
import { niceScale, scaleTicks, type NiceScale } from "./scale"

export interface LineDataset {
  /** One value per label. `null` (or a value that isn't a number) leaves a gap in the line. */
  data: readonly (number | null | undefined)[]
  /** The line's colour. Default: chartConfig.color. */
  color?: ChartColor
  /** Default: chartConfig.strokeWidth, else 2.5. */
  strokeWidth?: number
  /** A dashed line: [5, 5]. */
  strokeDashArray?: readonly number[]
  /** Default true (and the chart's withDots). */
  withDots?: boolean
  /** "hollow": a ring with the background inside (a period still running). Default "filled". */
  dotStyle?: "filled" | "hollow"
  /** The fill under this line. Default: the chart's withShadow. */
  withFill?: boolean
}

export interface LineChartData {
  labels: readonly string[]
  datasets: readonly LineDataset[]
}

/** What decides the drawing (LineChart's props without the component-only ones). */
export interface LineChartSpec {
  data: LineChartData
  /** A smooth line. It never goes above the highest point or below the lowest (a monotone curve). */
  bezier?: boolean
  /** The y axis starts at 0 (or ends at 0 when every value is below it). */
  fromZero?: boolean
  /** Horizontal steps on the y axis. Default 4 (5 lines). */
  segments?: number
  /** Written before each y label ("₹"). */
  yAxisLabel?: string
  /** Written after each y label. */
  yAxisSuffix?: string
  /** A y label from its value, as text with chartConfig.decimalPlaces (react-native-chart-kit's way). */
  formatYLabel?: (value: string) => string
  formatXLabel?: (label: string) => string
  /** A dot's fill, per value. */
  getDotColor?: (value: number, index: number) => string
  /** A dot's look, per value (over chartConfig.propsForDots). */
  getDotProps?: (value: number, index: number) => DotProps
  /** Points whose dots are not drawn. */
  hidePointsAtIndex?: readonly number[]
  chartConfig?: ChartConfig
  withDots?: boolean
  /** The fill under the lines. Default true. */
  withShadow?: boolean
  /** The grid lines inside the chart. Default true. */
  withInnerLines?: boolean
  /** The top and bottom grid lines and the outer vertical ones. Default true. */
  withOuterLines?: boolean
  /** Vertical grid lines at each label. Default true. */
  withVerticalLines?: boolean
  /** Horizontal grid lines. Default true. */
  withHorizontalLines?: boolean
  /** The y labels. Default true. */
  withHorizontalLabels?: boolean
  /** The x labels. Default true. */
  withVerticalLabels?: boolean
  /** Corner radius of the background (chartConfig background colours only). */
  radius?: number
}

export interface LinePoint {
  dataset: number
  index: number
  value: number
  x: number
  y: number
}

/** Where everything goes for one size. */
export interface LineLayout {
  width: number
  height: number
  plotLeft: number
  plotRight: number
  plotTop: number
  plotBottom: number
  scale: NiceScale
  /** The x of each slot (label). */
  xs: number[]
  /** Each dataset's points; a gap is null. */
  points: (LinePoint | null)[][]
  labelSize: number
}

const FONT = 11
const DEFAULT_STROKE = 2.5

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

/** How many slots: the labels, or the longest dataset if it has more values. */
export function slotCount(data: LineChartData): number {
  let n = data.labels?.length ?? 0
  for (const d of data.datasets ?? []) n = Math.max(n, d.data?.length ?? 0)
  return n
}

/** The decimals a y label shows. */
function yDecimals(spec: LineChartSpec, scale: NiceScale): number {
  const d = spec.chartConfig?.decimalPlaces
  return isNum(d) ? Math.max(0, Math.min(6, Math.round(d))) : scale.decimals
}

/** A y label's text, as react-native-chart-kit writes it: yAxisLabel + formatYLabel(value text) + yAxisSuffix. */
export function yLabel(spec: LineChartSpec, value: number, decimals: number): string {
  const text = value.toFixed(decimals)
  const body = spec.formatYLabel ? spec.formatYLabel(text) : text
  // The minus goes before the prefix: -₹2k, not ₹-2k.
  if (spec.yAxisLabel && body.startsWith("-")) return `-${spec.yAxisLabel}${body.slice(1)}${spec.yAxisSuffix ?? ""}`
  return `${spec.yAxisLabel ?? ""}${body}${spec.yAxisSuffix ?? ""}`
}

/** Every point's place for a chart of [width] × [height] dp. */
export function lineLayout(spec: LineChartSpec, width: number, height: number): LineLayout {
  const cfg = spec.chartConfig ?? {}
  const labelSize = num(cfg.propsForLabels?.fontSize, FONT)
  const datasets = spec.data?.datasets ?? []
  const n = slotCount(spec.data)

  let lo = Infinity
  let hi = -Infinity
  for (const d of datasets) {
    for (const v of d.data ?? []) {
      if (!isNum(v)) continue
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
  }
  if (lo === Infinity) {
    lo = 0
    hi = 0
  }
  const maxDecimals = isNum(cfg.decimalPlaces) ? cfg.decimalPlaces : undefined
  const scale = niceScale(lo, hi, spec.segments ?? 4, { fromZero: spec.fromZero, maxDecimals })

  // Room for the y labels: the widest one, plus a gap.
  const showY = spec.withHorizontalLabels !== false
  let yRoom = 8
  if (showY) {
    const decimals = yDecimals(spec, scale)
    let widest = 0
    for (const t of scaleTicks(scale)) widest = Math.max(widest, textWidth(yLabel(spec, t, decimals), labelSize))
    yRoom = Math.ceil(widest) + 10
  }
  const showX = spec.withVerticalLabels !== false
  const maxDotR = maxDotRadius(spec)
  const plotLeft = yRoom
  const plotRight = Math.max(plotLeft + 1, width - 12)
  const plotTop = Math.max(8, maxDotR + 4)
  const plotBottom = Math.max(plotTop + 1, height - (showX ? labelSize + 14 : maxDotR + 4))

  // The first and last points sit a little inside the plot, so their dots and the x labels under them aren't cut.
  const inset = Math.max(maxDotR + 2, 6)
  const xs: number[] = []
  for (let i = 0; i < n; i++) {
    xs.push(n === 1 ? (plotLeft + plotRight) / 2 : plotLeft + inset + ((plotRight - plotLeft - 2 * inset) * i) / (n - 1))
  }
  const span = scale.max - scale.min || 1
  const yOf = (v: number) => plotBottom - ((v - scale.min) / span) * (plotBottom - plotTop)
  const points = datasets.map((d, di) =>
    xs.map((x, i) => {
      const v = d.data?.[i]
      return isNum(v) ? { dataset: di, index: i, value: v, x, y: yOf(v) } : null
    }),
  )
  return { width, height, plotLeft, plotRight, plotTop, plotBottom, scale, xs, points, labelSize }
}

function maxDotRadius(spec: LineChartSpec): number {
  const p = spec.chartConfig?.propsForDots
  return num(p?.r, 4) + num(p?.strokeWidth, 0) / 2
}

/** The slot nearest to [x] (dp in the chart), or null when there are none. */
export function nearestIndex(layout: LineLayout, x: number): number | null {
  if (layout.xs.length === 0 || !isNum(x)) return null
  let best = 0
  for (let i = 1; i < layout.xs.length; i++) if (Math.abs(layout.xs[i] - x) < Math.abs(layout.xs[best] - x)) best = i
  return best
}

/** Runs of points with no gap, each of 1 or more points. */
function runsOf(points: readonly (LinePoint | null)[]): LinePoint[][] {
  const out: LinePoint[][] = []
  let run: LinePoint[] = []
  for (const p of points) {
    if (p) run.push(p)
    else if (run.length) {
      out.push(run)
      run = []
    }
  }
  if (run.length) out.push(run)
  return out
}

function linePath(run: readonly LinePoint[], bezier: boolean): string {
  const xy = run.map((p) => [p.x, p.y] as const)
  if (bezier) return smoothPath(xy)
  let d = ""
  for (let i = 0; i < xy.length; i++) d += `${i === 0 ? "M" : " L"} ${r2(xy[i][0])} ${r2(xy[i][1])}`
  return d
}

const r2 = (v: number) => String(Math.round(v * 100) / 100)

/** Moving parts of the first draw: each 0 → 1. A number is a still drawing. */
export interface LineMotion {
  /** How much of each line shows (path trim). */
  line?: CanvasNum
  /** The fill's and the dots' opacity. */
  fade?: CanvasNum
}

/** A dataset's colour at [opacity]. */
function datasetColor(spec: LineChartSpec, d: LineDataset | undefined, opacity = 1): number {
  return colorAt(d?.color, opacity) ?? colorAt(spec.chartConfig?.color, opacity) ?? toArgb("#2563EB", opacity)
}

/** The background colour behind the chart, for hollow dots (white when the chart has none). */
function backgroundArgb(cfg: ChartConfig): number {
  if (cfg.backgroundColor) return toArgb(cfg.backgroundColor)
  if (cfg.backgroundGradientTo) return toArgb(cfg.backgroundGradientTo, cfg.backgroundGradientToOpacity ?? 1)
  return 0xffffffff
}

/** Thins the x labels so none overlap: every 2nd, 3rd... label, always the last one. */
export function xLabelIndexes(layout: LineLayout, labels: readonly string[]): number[] {
  const n = layout.xs.length
  if (n === 0) return []
  const gap = n > 1 ? layout.xs[1] - layout.xs[0] : Infinity
  let widest = 0
  for (const l of labels) widest = Math.max(widest, textWidth(l, layout.labelSize))
  const stride = Math.max(1, Math.ceil((widest + 6) / gap))
  const out: number[] = []
  for (let i = 0; i < n; i += stride) out.push(i)
  // The last label always shows (it is usually "now"); drop the one before it if they'd touch.
  if (out[out.length - 1] !== n - 1) {
    if (out.length > 1 && n - 1 - out[out.length - 1] < stride) out.pop()
    out.push(n - 1)
  }
  return out
}

/** The <Canvas> commands for [layout]. [selected]: the slot a finger picked (a line and rings), or null. */
export function lineCommands(spec: LineChartSpec, layout: LineLayout, selected: number | null = null, motion: LineMotion = {}): CanvasEntry[] {
  const cfg = spec.chartConfig ?? {}
  const out: CanvasEntry[] = []
  const { width, height, plotLeft, plotRight, plotTop, plotBottom, scale, xs, labelSize } = layout
  const labelColor = colorAt(cfg.labelColor, 1) ?? toArgb("#64748B")
  const labelWeight = weightOf(cfg.propsForLabels?.fontWeight)
  const fade = motion.fade ?? 1
  const trim = motion.line

  // Background.
  const radius = spec.radius ?? 0
  if (cfg.backgroundGradientFrom || cfg.backgroundGradientTo) {
    const from = toArgb(cfg.backgroundGradientFrom ?? cfg.backgroundGradientTo!, cfg.backgroundGradientFromOpacity ?? 1)
    const to = toArgb(cfg.backgroundGradientTo ?? cfg.backgroundGradientFrom!, cfg.backgroundGradientToOpacity ?? 1)
    out.push(draw.roundRect(0, 0, width, height, radius, { linearGradient: { x0: 0, y0: 0, x1: 0, y1: height, colors: [from, to] } }))
  } else if (cfg.backgroundColor) {
    out.push(draw.roundRect(0, 0, width, height, radius, { color: cfg.backgroundColor }))
  }

  // Grid.
  const bg = cfg.propsForBackgroundLines ?? {}
  const gridColor = bg.stroke ? toArgb(bg.stroke) : toArgb("#E2E8F0")
  const gridPaint = {
    color: gridColor,
    style: "stroke" as const,
    strokeWidth: num(bg.strokeWidth, 1),
    dash: bg.strokeDasharray === undefined ? [4, 4] : dashOf(bg.strokeDasharray),
  }
  const inner = spec.withInnerLines !== false
  const outer = spec.withOuterLines !== false
  const ticks = scaleTicks(scale)
  const span = scale.max - scale.min || 1
  const tickY = (v: number) => plotBottom - ((v - scale.min) / span) * (plotBottom - plotTop)
  if (spec.withHorizontalLines !== false) {
    ticks.forEach((t, i) => {
      const edge = i === 0 || i === ticks.length - 1
      if (edge ? outer : inner) out.push(draw.line(plotLeft, tickY(t), plotRight, tickY(t), gridPaint))
    })
  }
  if (spec.withVerticalLines !== false) {
    xs.forEach((x, i) => {
      const edge = i === 0 || i === xs.length - 1
      if (edge ? outer : inner) out.push(draw.line(x, plotTop, x, plotBottom, gridPaint))
    })
  }

  // Y labels: right-aligned beside their line. A baseline about a third of the font under the line centres them.
  if (spec.withHorizontalLabels !== false) {
    const decimals = yDecimals(spec, scale)
    for (const t of ticks) {
      out.push(draw.text(yLabel(spec, t, decimals), plotLeft - 8, tickY(t) + labelSize * 0.35, { fontSize: labelSize, fontWeight: labelWeight, color: labelColor, align: "right" }))
    }
  }

  // X labels.
  const labels = spec.data?.labels ?? []
  if (spec.withVerticalLabels !== false) {
    const shown = labels.map((l) => (spec.formatXLabel ? spec.formatXLabel(String(l ?? "")) : String(l ?? "")))
    for (const i of xLabelIndexes(layout, shown)) {
      if (i >= shown.length || !shown[i]) continue
      out.push(draw.text(shown[i], xs[i], height - 6, { fontSize: labelSize, fontWeight: labelWeight, color: labelColor, align: "center" }))
    }
  }

  const datasets = spec.data?.datasets ?? []
  const bezier = spec.bezier === true

  // Fills under the lines, all before any line so a fill never covers another dataset's line.
  datasets.forEach((d, di) => {
    if (!(d.withFill ?? spec.withShadow !== false)) return
    const fromColor = cfg.fillShadowGradientFrom ?? cfg.fillShadowGradient
    const top = fromColor
      ? toArgb(fromColor, cfg.fillShadowGradientFromOpacity ?? cfg.fillShadowGradientOpacity ?? 0.2)
      : datasetColor(spec, d, cfg.fillShadowGradientFromOpacity ?? cfg.fillShadowGradientOpacity ?? 0.2)
    const toColor = cfg.fillShadowGradientTo ?? fromColor
    const bottom = toColor ? toArgb(toColor, cfg.fillShadowGradientToOpacity ?? 0) : datasetColor(spec, d, cfg.fillShadowGradientToOpacity ?? 0)
    for (const run of runsOf(layout.points[di])) {
      if (run.length < 2) continue
      const area = `${linePath(run, bezier)} L ${r2(run[run.length - 1].x)} ${r2(plotBottom)} L ${r2(run[0].x)} ${r2(plotBottom)} Z`
      out.push(draw.path(area, { style: "fill", opacity: fade, linearGradient: { x0: 0, y0: plotTop, x1: 0, y1: plotBottom, colors: [top, bottom] } }))
    }
  })

  // Lines.
  datasets.forEach((d, di) => {
    const paint = {
      style: "stroke" as const,
      color: datasetColor(spec, d),
      strokeWidth: d.strokeWidth ?? cfg.strokeWidth ?? DEFAULT_STROKE,
      strokeCap: "round" as const,
      strokeJoin: "round" as const,
      dash: d.strokeDashArray ? dashOf(d.strokeDashArray) : undefined,
    }
    for (const run of runsOf(layout.points[di])) {
      if (run.length < 2) continue
      out.push(draw.path(linePath(run, bezier), paint, trim === undefined ? undefined : { trimEnd: trim }))
    }
  })

  // The picked slot: a line down the chart, under the dots.
  if (selected !== null && selected >= 0 && selected < xs.length) {
    out.push(draw.line(xs[selected], plotTop, xs[selected], plotBottom, { color: labelColor, style: "stroke", strokeWidth: 1, opacity: 0.5, dash: [3, 3] }))
  }

  // Dots.
  const hidden = new Set(spec.hidePointsAtIndex ?? [])
  const bgColor = backgroundArgb(cfg)
  datasets.forEach((d, di) => {
    const lone = runsOf(layout.points[di]).filter((r) => r.length === 1).map((r) => r[0].index)
    const withDots = spec.withDots !== false && d.withDots !== false
    for (const p of layout.points[di]) {
      if (!p) continue
      // A point with no neighbour has no line, so it always gets a dot (else it wouldn't show at all).
      if ((!withDots || hidden.has(p.index)) && !lone.includes(p.index)) continue
      const own = spec.getDotProps?.(p.value, p.index) ?? {}
      const props = { ...cfg.propsForDots, ...own }
      const r = num(props.r, 4)
      const color = datasetColor(spec, d)
      const fill = spec.getDotColor?.(p.value, p.index) ?? props.fill
      const fillArgb = fill ? toArgb(fill) : color
      if (d.dotStyle === "hollow") {
        const sw = num(props.strokeWidth, 2)
        out.push(draw.circle(p.x, p.y, r, { color: bgColor, opacity: fade }))
        out.push(draw.circle(p.x, p.y, r, { color: fill ? fillArgb : color, style: "stroke", strokeWidth: sw, opacity: fade }))
        continue
      }
      out.push(draw.circle(p.x, p.y, r, { color: fillArgb, opacity: fade }))
      const sw = num(props.strokeWidth, 0)
      if (props.stroke && sw > 0) out.push(draw.circle(p.x, p.y, r, { color: props.stroke, style: "stroke", strokeWidth: sw, opacity: fade }))
    }
  })

  // The picked slot's points: a bigger ring on each.
  if (selected !== null) {
    datasets.forEach((d, di) => {
      const p = layout.points[di]?.[selected]
      if (!p) return
      out.push(draw.circle(p.x, p.y, 7, { color: bgColor }))
      out.push(draw.circle(p.x, p.y, 7, { color: datasetColor(spec, d), style: "stroke", strokeWidth: 2.5 }))
      out.push(draw.circle(p.x, p.y, 3, { color: datasetColor(spec, d) }))
    })
  }
  return out
}

/** The points in slot [index], one per dataset that has a value there. */
export function pointsAt(layout: LineLayout, index: number): LinePoint[] {
  const out: LinePoint[] = []
  for (const ds of layout.points) {
    const p = ds[index]
    if (p) out.push(p)
  }
  return out
}

/** A plain-words summary for TalkBack / VoiceOver: "Jan 1200, Feb 1500, ..." (first dataset, at most 12 points). */
export function describeLine(spec: LineChartSpec): string {
  const labels = spec.data?.labels ?? []
  const first = spec.data?.datasets?.[0]?.data ?? []
  const parts: string[] = []
  for (let i = 0; i < first.length && parts.length < 12; i++) {
    const v = first[i]
    if (isNum(v)) parts.push(`${labels[i] ?? i + 1} ${spec.yAxisLabel ?? ""}${v}${spec.yAxisSuffix ?? ""}`)
  }
  return parts.length ? `Line chart: ${parts.join(", ")}` : "Line chart, no data"
}
