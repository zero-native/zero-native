// BarChart's maths and drawing (react-native-chart-kit's BarChart props): where each bar goes, and the <Canvas>
// commands for a size. No components here, so it is tested without a phone (test/bar.test.ts).
import { draw, type CanvasEntry, type CanvasNum, type MotionSource } from "@zeronative/core"
import { colorAt, dashOf, num, textWidth, toArgb, weightOf, type ChartColor, type ChartConfig } from "./config"
import { yLabel, type LineChartSpec } from "./line"
import { niceScale, scaleTicks, type NiceScale } from "./scale"

export interface BarDataset {
  /** One value per label. `null` draws no bar. */
  data: readonly (number | null | undefined)[]
  /** The bars' colour. Default: chartConfig.color. */
  color?: ChartColor
  /** One colour per bar, used with `withCustomBarColorFromData` (react-native-chart-kit's way). */
  colors?: readonly ChartColor[]
}

export interface BarChartData {
  labels: readonly string[]
  /** react-native-chart-kit draws the first dataset only; so does this. */
  datasets: readonly BarDataset[]
}

export interface BarChartSpec
  extends Pick<
    LineChartSpec,
    | "fromZero"
    | "segments"
    | "yAxisLabel"
    | "yAxisSuffix"
    | "formatYLabel"
    | "formatXLabel"
    | "withInnerLines"
    | "withHorizontalLabels"
    | "withVerticalLabels"
    | "radius"
  > {
  data: BarChartData
  chartConfig?: ChartConfig
  /** The value written over each bar (as the y labels write it). */
  showValuesOnTopOfBars?: boolean
  /** A darker line on top of each bar. Default false. */
  showBarTops?: boolean
  /** Each bar in its own colour from `datasets[0].colors`. */
  withCustomBarColorFromData?: boolean
  /** One solid colour per bar; without it, bars fade a little towards the bottom when chartConfig has fill colours. */
  flatColor?: boolean
}

export interface Bar {
  index: number
  value: number
  /** The bar's centre x. */
  x: number
  /** Its left edge and width. */
  left: number
  width: number
  /** The value end (top for a value over the base, bottom for one under it) and the base (the 0 line, or the bottom). */
  end: number
  base: number
}

export interface BarLayout {
  width: number
  height: number
  plotLeft: number
  plotRight: number
  plotTop: number
  plotBottom: number
  scale: NiceScale
  /** The centre x of each slot (label). */
  xs: number[]
  /** One per slot; null where there is no value. */
  bars: (Bar | null)[]
  labelSize: number
}

const FONT = 11
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

function yDecimals(cfg: ChartConfig, scale: NiceScale): number {
  const d = cfg.decimalPlaces
  return isNum(d) ? Math.max(0, Math.min(6, Math.round(d))) : scale.decimals
}

/** Every bar's place for a chart of [width] × [height] dp. Bars start from 0 (or the bottom, when 0 isn't shown). */
export function barLayout(spec: BarChartSpec, width: number, height: number): BarLayout {
  const cfg = spec.chartConfig ?? {}
  const labelSize = num(cfg.propsForLabels?.fontSize, FONT)
  const data = spec.data?.datasets?.[0]?.data ?? []
  const n = Math.max(spec.data?.labels?.length ?? 0, data.length)
  let lo = Infinity
  let hi = -Infinity
  for (const v of data) {
    if (!isNum(v)) continue
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  if (lo === Infinity) lo = hi = 0
  const maxDecimals = isNum(cfg.decimalPlaces) ? cfg.decimalPlaces : undefined
  // Bars measure from 0, so 0 is on the axis unless the app says otherwise (fromZero={false}).
  const scale = niceScale(lo, hi, spec.segments ?? 4, { fromZero: spec.fromZero !== false, maxDecimals })

  let yRoom = 8
  if (spec.withHorizontalLabels !== false) {
    const decimals = yDecimals(cfg, scale)
    let widest = 0
    for (const t of scaleTicks(scale)) widest = Math.max(widest, textWidth(yLabel(spec as LineChartSpec, t, decimals), labelSize))
    yRoom = Math.ceil(widest) + 10
  }
  const showX = spec.withVerticalLabels !== false
  const plotLeft = yRoom
  const plotRight = Math.max(plotLeft + 1, width - 8)
  // Room above the tallest bar for its value.
  const plotTop = spec.showValuesOnTopOfBars ? labelSize + 10 : 8
  const plotBottom = Math.max(plotTop + 1, height - (showX ? labelSize + 14 : 4))

  const slot = n > 0 ? (plotRight - plotLeft) / n : 0
  const part = Math.max(0.05, Math.min(1, cfg.barPercentage ?? 0.6))
  const barW = Math.max(1, Math.min(slot * part, 48))
  const span = scale.max - scale.min || 1
  const yOf = (v: number) => plotBottom - ((v - scale.min) / span) * (plotBottom - plotTop)
  const base = yOf(Math.min(Math.max(0, scale.min), scale.max))
  const xs: number[] = []
  const bars: (Bar | null)[] = []
  for (let i = 0; i < n; i++) {
    const x = plotLeft + slot * (i + 0.5)
    xs.push(x)
    const v = data[i]
    bars.push(isNum(v) ? { index: i, value: v, x, left: x - barW / 2, width: barW, end: yOf(v), base } : null)
  }
  return { width, height, plotLeft, plotRight, plotTop, plotBottom, scale, xs, bars, labelSize }
}

/** The first draw: [grow] goes 0 → 1 and the bars rise from their base (the values over them ride along). */
export interface BarMotion {
  grow?: MotionSource
}

/** A number, or a motion value mapped from [from] to [to] as [grow] goes 0 → 1. */
function moving(grow: MotionSource | undefined, from: number, to: number): CanvasNum {
  return grow ? grow.map([0, 1], [from, to]) : to
}

/** The bar's colour (ARGB) at [opacity]. */
function barColor(spec: BarChartSpec, i: number, opacity = 1): number {
  const d = spec.data?.datasets?.[0]
  const own = spec.withCustomBarColorFromData ? d?.colors?.[i] : undefined
  return colorAt(own, opacity) ?? colorAt(d?.color, opacity) ?? colorAt(spec.chartConfig?.color, opacity) ?? toArgb("#2563EB", opacity)
}

/** The <Canvas> commands for [layout]. [selected]: the picked bar (the others dim), or null. */
export function barCommands(spec: BarChartSpec, layout: BarLayout, selected: number | null = null, motion: BarMotion = {}): CanvasEntry[] {
  const cfg = spec.chartConfig ?? {}
  const out: CanvasEntry[] = []
  const { width, height, plotLeft, plotRight, plotTop, plotBottom, scale, xs, bars, labelSize } = layout
  const labelColor = colorAt(cfg.labelColor, 1) ?? toArgb("#64748B")
  const labelWeight = weightOf(cfg.propsForLabels?.fontWeight)

  // Background.
  const radius = spec.radius ?? 0
  if (cfg.backgroundGradientFrom || cfg.backgroundGradientTo) {
    const from = toArgb(cfg.backgroundGradientFrom ?? cfg.backgroundGradientTo!, cfg.backgroundGradientFromOpacity ?? 1)
    const to = toArgb(cfg.backgroundGradientTo ?? cfg.backgroundGradientFrom!, cfg.backgroundGradientToOpacity ?? 1)
    out.push(draw.roundRect(0, 0, width, height, radius, { linearGradient: { x0: 0, y0: 0, x1: 0, y1: height, colors: [from, to] } }))
  } else if (cfg.backgroundColor) {
    out.push(draw.roundRect(0, 0, width, height, radius, { color: cfg.backgroundColor }))
  }

  // Grid lines and y labels.
  const bg = cfg.propsForBackgroundLines ?? {}
  const gridPaint = {
    color: bg.stroke ? toArgb(bg.stroke) : toArgb("#E2E8F0"),
    style: "stroke" as const,
    strokeWidth: num(bg.strokeWidth, 1),
    dash: bg.strokeDasharray === undefined ? [4, 4] : dashOf(bg.strokeDasharray),
  }
  const ticks = scaleTicks(scale)
  const span = scale.max - scale.min || 1
  const tickY = (v: number) => plotBottom - ((v - scale.min) / span) * (plotBottom - plotTop)
  if (spec.withInnerLines !== false) for (const t of ticks) out.push(draw.line(plotLeft, tickY(t), plotRight, tickY(t), gridPaint))
  const decimals = yDecimals(cfg, scale)
  if (spec.withHorizontalLabels !== false) {
    for (const t of ticks) {
      out.push(draw.text(yLabel(spec as LineChartSpec, t, decimals), plotLeft - 8, tickY(t) + labelSize * 0.35, { fontSize: labelSize, fontWeight: labelWeight, color: labelColor, align: "right" }))
    }
  }

  // X labels: thinned so they don't overlap, the last always shown.
  const labels = (spec.data?.labels ?? []).map((l) => (spec.formatXLabel ? spec.formatXLabel(String(l ?? "")) : String(l ?? "")))
  if (spec.withVerticalLabels !== false && xs.length > 0) {
    const gap = xs.length > 1 ? xs[1] - xs[0] : Infinity
    let widest = 0
    for (const l of labels) widest = Math.max(widest, textWidth(l, labelSize))
    const stride = Math.max(1, Math.ceil((widest + 6) / gap))
    const shown: number[] = []
    for (let i = 0; i < xs.length; i += stride) shown.push(i)
    if (shown[shown.length - 1] !== xs.length - 1) {
      if (shown.length > 1 && xs.length - 1 - shown[shown.length - 1] < stride) shown.pop()
      shown.push(xs.length - 1)
    }
    for (const i of shown) if (labels[i]) out.push(draw.text(labels[i], xs[i], height - 6, { fontSize: labelSize, fontWeight: labelWeight, color: labelColor, align: "center" }))
  }

  // Bars: a rounded end on the value side, square at the base. They rise from the base on the first draw.
  const r = Math.max(0, cfg.barRadius ?? 6)
  const gradient = !spec.flatColor && (cfg.fillShadowGradientFrom !== undefined || cfg.fillShadowGradient !== undefined)
  for (const b of bars) {
    if (!b) continue
    const dim = selected !== null && selected !== b.index ? 0.35 : 1
    const h = Math.abs(b.base - b.end)
    if (h < 0.5) continue
    const up = b.end <= b.base
    const top = Math.min(b.end, b.base)
    const corner = Math.min(r, b.width / 2, h)
    let paint: Parameters<typeof draw.rect>[4]
    if (gradient) {
      const from = toArgb(cfg.fillShadowGradientFrom ?? cfg.fillShadowGradient!, cfg.fillShadowGradientFromOpacity ?? cfg.fillShadowGradientOpacity ?? 1)
      const toColor = cfg.fillShadowGradientTo ?? cfg.fillShadowGradientFrom ?? cfg.fillShadowGradient!
      const to = toArgb(toColor, cfg.fillShadowGradientToOpacity ?? 0.6)
      paint = { opacity: dim, linearGradient: { x0: 0, y0: top, x1: 0, y1: top + h, colors: up ? [from, to] : [to, from] } }
    } else paint = { color: barColor(spec, b.index), opacity: dim }
    const g = motion.grow
    // One rounded shape that runs [corner] past the base, clipped at the base: a rounded value end and a square base
    // (one shape, so a see-through colour has no seam). It grows from the base on the first draw.
    out.push(draw.save())
    out.push(up ? draw.clipRect(b.left, 0, b.width, b.base) : draw.clipRect(b.left, b.base, b.width, height - b.base))
    if (up) out.push(draw.roundRect(b.left, moving(g, b.base, b.end), b.width, moving(g, corner, h + corner), corner, paint))
    else out.push(draw.roundRect(b.left, b.base - corner, b.width, moving(g, corner, h + corner), corner, paint))
    out.push(draw.restore())
    if (spec.showBarTops) {
      const edge = moving(g, b.base, b.end)
      out.push(draw.line(b.left + corner, edge, b.left + b.width - corner, edge, { color: barColor(spec, b.index, 1), style: "stroke", strokeWidth: 2, opacity: dim }))
    }
    if (spec.showValuesOnTopOfBars) {
      const ty = up ? moving(g, b.base - 5, b.end - 5) : moving(g, b.base + labelSize + 3, b.end + labelSize + 3)
      out.push(draw.text(yLabel(spec as LineChartSpec, b.value, decimals), b.x, ty, { fontSize: labelSize, fontWeight: 600, color: labelColor, align: "center" }))
    }
  }
  return out
}

/** "Bar chart: Mon 12, Tue 18, ..." for TalkBack / VoiceOver (at most 12 bars). */
export function describeBars(spec: BarChartSpec): string {
  const labels = spec.data?.labels ?? []
  const data = spec.data?.datasets?.[0]?.data ?? []
  const parts: string[] = []
  for (let i = 0; i < data.length && parts.length < 12; i++) {
    const v = data[i]
    if (isNum(v)) parts.push(`${labels[i] ?? i + 1} ${spec.yAxisLabel ?? ""}${v}${spec.yAxisSuffix ?? ""}`)
  }
  return parts.length ? `Bar chart: ${parts.join(", ")}` : "Bar chart, no data"
}
