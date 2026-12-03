// <LineChart>: react-native-chart-kit's LineChart props, drawn on one <Canvas> (no SVG, no native code of its own).
// Without `width` it fills its parent's width: it measures itself (onLayout) and draws one frame later.
// A tap or a sideways drag picks the nearest label: a line, rings on its points and a bubble with the values.
// The first draw animates: the lines draw themselves, then the fill and dots fade in.
import { Gesture, Os, computed, effect, signal, untrack, useMotion, usePan, useTap } from "@zeronative/core"
import { Box, Canvas, Stack, Text } from "@zeronative/ui"
import type { ChartColor } from "./config"
import { describeLine, lineCommands, lineLayout, nearestIndex, pointsAt, type LineChartSpec, type LineLayout, type LinePoint } from "./line"
import { formatIndian } from "./scale"

/** What onDataPointClick gets (react-native-chart-kit's shape). */
export interface DataPointClick {
  index: number
  value: number
  /** The dataset the point belongs to. */
  dataset: LineChartSpec["data"]["datasets"][number]
  /** The point's place in the chart, in dp. */
  x: number
  y: number
  /** The dataset's colour at an opacity. */
  getColor: (opacity?: number) => string
}

export interface LineChartProps extends LineChartSpec {
  /** dp. Default: the parent's width. */
  width?: number
  /** dp. Default 220. */
  height?: number
  /** A tap on a point: the dataset whose point is nearest to the finger. */
  onDataPointClick?: (point: DataPointClick) => void
  /** The picked label changes (a tap, a drag), or is cleared (null). */
  onSelectionChange?: (index: number | null) => void
  /** Tap or drag to pick a label and see its values. Default true. Turn it off inside a sideways pager. */
  interactive?: boolean
  /** The bubble's text for a picked label. Default: "Mar · ₹1,250" (one value per dataset that has one). */
  formatTooltip?: (label: string, points: readonly { value: number; dataset: number }[]) => string
  /** The bubble's colours. Default dark grey with white text. */
  tooltipBackground?: string
  tooltipColor?: string
  /** The first draw animates. Default true (off with the phone's "Remove animations"). */
  animate?: boolean
  /** Read by TalkBack / VoiceOver. Default: the labels and values of the first dataset. */
  accessibilityLabel?: string
}

const TIP_W = 200
const TIP_H = 28

function colorText(c: ChartColor | undefined, opacity = 1): string {
  if (typeof c === "function") return c(opacity)
  return c ?? "#2563EB"
}

/** The default bubble text: the label, then each value as the y labels write it, with Indian grouping. */
function defaultTip(p: LineChartProps, label: string, pts: readonly LinePoint[], decimals: number): string {
  // Lines that meet at a point (a projection drawn over the past months) show their value once.
  const values = [...new Set(pts.map((pt) => `${p.yAxisLabel ?? ""}${formatIndian(pt.value, decimals)}${p.yAxisSuffix ?? ""}`))]
  return label ? `${label} · ${values.join(" · ")}` : values.join(" · ")
}

export function LineChart(p: LineChartProps) {
  const measured = signal(0)
  const selected = signal<number | null>(null)
  const scrubbing = signal(false)
  const width = computed(() => (typeof p.width === "number" && p.width > 0 ? p.width : measured()))
  const height = computed(() => (typeof p.height === "number" && p.height > 0 ? p.height : 220))
  const layout = computed<LineLayout | null>(() => (width() > 0 ? lineLayout(p, width(), height()) : null))

  // The first draw: 0 → 1 once the chart has a size.
  const grow = useMotion(p.animate === false ? 1 : 0)
  const fade = grow.map([0.55, 1], [0, 1])
  let started = false
  effect(() => {
    if (started || layout() === null) return
    started = true
    if (untrack(() => p.animate) !== false) void grow.to(1, { duration: 750, easing: "ease-out" })
  })

  const commands = computed(() => {
    const l = layout()
    return l ? lineCommands(p, l, selected(), { line: grow, fade }) : []
  })

  const pick = (index: number | null) => {
    if (index === selected.peek()) return
    selected.set(index)
    if (index !== null && scrubbing.peek()) void Os.haptic("light")
    p.onSelectionChange?.(index)
  }

  const tap = useTap({
    onEnd: (e) => {
      const l = untrack(layout)
      if (!l || e.cancelled || typeof e.x !== "number") return
      const index = nearestIndex(l, e.x)
      // A second tap on the picked label puts the chart back.
      if (index === selected.peek()) return pick(null)
      pick(index)
      if (index === null || !p.onDataPointClick) return
      const pts = pointsAt(l, index)
      if (pts.length === 0) return
      const y = typeof e.y === "number" ? e.y : 0
      const near = pts.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a))
      const dataset = p.data.datasets[near.dataset]
      p.onDataPointClick({
        index,
        value: near.value,
        dataset,
        x: near.x,
        y: near.y,
        getColor: (opacity = 1) => colorText(dataset.color ?? p.chartConfig?.color, opacity),
      })
    },
  })
  const pan = usePan({
    axis: "x",
    onStart: () => scrubbing.set(true),
    onFinalize: () => scrubbing.set(false),
  })
  const gesture = Gesture.simultaneous(tap, pan)
  // While dragging, the picked label follows the finger (touchX is read only then).
  effect(() => {
    if (!scrubbing()) return
    const x = pan.touchX()
    const l = untrack(layout)
    if (l) pick(nearestIndex(l, x))
  })

  // The bubble: centred over the picked label, kept inside the chart, above its highest point (below when no room).
  const tip = computed(() => {
    const l = layout()
    const i = selected()
    if (!l || i === null) return null
    const pts = pointsAt(l, i)
    if (pts.length === 0) return null
    const label = String(p.data.labels?.[i] ?? "")
    const decimals = typeof p.chartConfig?.decimalPlaces === "number" ? p.chartConfig.decimalPlaces : 0
    const text = p.formatTooltip
      ? p.formatTooltip(label, pts.map((pt) => ({ value: pt.value, dataset: pt.dataset })))
      : defaultTip(p, label, pts, decimals)
    const x = l.xs[i]
    const top = Math.min(...pts.map((pt) => pt.y))
    const bottom = Math.max(...pts.map((pt) => pt.y))
    const y = top - TIP_H - 12 >= 0 ? top - TIP_H - 12 : Math.min(l.height - TIP_H, bottom + 12)
    const start = Math.max(0, Math.min(l.width - TIP_W, x - TIP_W / 2))
    return { text, y, start }
  })

  const label = computed(() => p.accessibilityLabel ?? describeLine(p))

  return (
    <Stack style={{ width: p.width ?? "100%", height: height() }}>
      {p.interactive === false ? (
        <Canvas
          style={{ width: "100%", height: height() }}
          commands={commands()}
          accessibilityLabel={label()}
          onLayout={(e) => measured.set(Math.floor(e.nativeEvent.layout.width))}
        />
      ) : (
        <Canvas
          gesture={gesture}
          style={{ width: "100%", height: height() }}
          commands={commands()}
          accessibilityLabel={label()}
          onLayout={(e) => measured.set(Math.floor(e.nativeEvent.layout.width))}
        />
      )}
      <Box
        pointerEvents="none"
        style={{
          position: "absolute",
          top: tip()?.y ?? 0,
          start: tip()?.start ?? 0,
          width: TIP_W,
          alignItems: "center",
          display: tip() ? "flex" : "none",
        }}
      >
        <Box style={{ backgroundColor: p.tooltipBackground ?? "#0F172A", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text numberOfLines={1} style={{ color: p.tooltipColor ?? "#FFFFFF", fontSize: 12, fontWeight: 600 }}>
            {tip()?.text ?? ""}
          </Text>
        </Box>
      </Box>
    </Stack>
  )
}
