// <BarChart>: react-native-chart-kit's BarChart props, drawn on one <Canvas>, like <LineChart>.
// Without `width` it fills its parent's width. A tap or a sideways drag picks a bar: the others dim and a bubble shows
// its value. On the first draw the bars rise from the base.
import { computed, effect, signal, untrack, useMotion } from "@zeronative/core"
import { Box, Canvas, Row, Stack, Text } from "@zeronative/ui"
import { barCommands, barLayout, describeBars, type BarChartSpec, type BarLayout } from "./bar"
import type { ChartColor } from "./config"
import { formatIndian } from "./scale"
import { bubblePlace, useSlotTouch } from "./touch"

/** What onDataPointClick gets for a bar. */
export interface BarClick {
  index: number
  value: number
  /** The bar's centre x and its value end, in dp. */
  x: number
  y: number
  getColor: (opacity?: number) => string
}

export interface BarChartProps extends BarChartSpec {
  /** dp. Default: the parent's width. */
  width?: number
  /** dp. Default 220. */
  height?: number
  /** A tap on a bar. */
  onDataPointClick?: (bar: BarClick) => void
  /** The picked bar changes (a tap, a drag), or is cleared (null). */
  onSelectionChange?: (index: number | null) => void
  /** Tap or drag to pick a bar and see its value. Default true. Turn it off inside a sideways pager. */
  interactive?: boolean
  /** The bubble's text for a picked bar. Default: "Mon · ₹1,250". */
  formatTooltip?: (label: string, value: number) => string
  tooltipBackground?: string
  tooltipColor?: string
  /** The bars rise on the first draw. Default true (off with the phone's "Remove animations"). */
  animate?: boolean
  /** Read by TalkBack / VoiceOver. Default: the labels and values. */
  accessibilityLabel?: string
}

function colorText(c: ChartColor | undefined, opacity = 1): string {
  if (typeof c === "function") return c(opacity)
  return c ?? "#2563EB"
}

export function BarChart(p: BarChartProps) {
  const measured = signal(0)
  // The gesture goes on after the chart's first layout. On older Android runtimes a node drawn before its
  // gesture reached native never looked again, so a chart that mounted with a screen's first data could take no touch
  // until its data changed. The change of this prop makes it look again.
  const laidOut = signal(false)
  const width = computed(() => (typeof p.width === "number" && p.width > 0 ? p.width : measured()))
  const height = computed(() => (typeof p.height === "number" && p.height > 0 ? p.height : 220))
  const layout = computed<BarLayout | null>(() => (width() > 0 ? barLayout(p, width(), height()) : null))

  const grow = useMotion(p.animate === false ? 1 : 0)
  let started = false
  effect(() => {
    if (started || layout() === null) return
    started = true
    if (untrack(() => p.animate) !== false) void grow.to(1, { duration: 650, easing: "ease-out" })
  })

  const { selected, gesture } = useSlotTouch({
    xs: () => layout()?.xs ?? null,
    onChange: (i) => p.onSelectionChange?.(i),
    onTap: (index) => {
      const b = untrack(layout)?.bars[index]
      if (!b || !p.onDataPointClick) return
      const d = p.data.datasets?.[0]
      const own = p.withCustomBarColorFromData ? d?.colors?.[index] : undefined
      p.onDataPointClick({
        index,
        value: b.value,
        x: b.x,
        y: b.end,
        getColor: (opacity = 1) => colorText(own ?? d?.color ?? p.chartConfig?.color, opacity),
      })
    },
  })

  const commands = computed(() => {
    const l = layout()
    return l ? barCommands(p, l, selected(), { grow }) : []
  })

  const tip = computed(() => {
    const l = layout()
    const i = selected()
    const b = i === null ? null : l?.bars[i]
    if (!l || i === null || !b) return null
    const label = String(p.data.labels?.[i] ?? "")
    const decimals = typeof p.chartConfig?.decimalPlaces === "number" ? p.chartConfig.decimalPlaces : 0
    const value = `${p.yAxisLabel ?? ""}${formatIndian(b.value, decimals)}${p.yAxisSuffix ?? ""}`
    const text = p.formatTooltip ? p.formatTooltip(label, b.value) : label ? `${label} · ${value}` : value
    // Above the bar (and above its value, when shown), or inside the chart's top when there is no room.
    const top = Math.min(b.end, b.base) - (p.showValuesOnTopOfBars ? l.labelSize + 6 : 0)
    return { text, ...bubblePlace(text, b.x, Math.max(top, 0), Math.max(b.end, b.base), l.width, l.height) }
  })

  const label = computed(() => p.accessibilityLabel ?? describeBars(p))

  return (
    <Stack style={{ width: p.width ?? "100%", height: height() }}>
      {p.interactive === false ? (
        <Canvas
          style={{ width: "100%", height: height() }}
          commands={commands()}
          accessibilityLabel={label()}
          onLayout={(e) => {
            measured.set(Math.floor(e.nativeEvent.layout.width))
            laidOut.set(true)
          }}
        />
      ) : (
        <Canvas
          gesture={laidOut() ? gesture : undefined}
          style={{ width: "100%", height: height() }}
          commands={commands()}
          accessibilityLabel={label()}
          onLayout={(e) => {
            measured.set(Math.floor(e.nativeEvent.layout.width))
            laidOut.set(true)
          }}
        />
      )}
      <Row
        pointerEvents="none"
        style={{
          position: "absolute",
          top: tip()?.y ?? 0,
          start: 0,
          end: 0,
          paddingStart: tip()?.start ?? 0,
          alignItems: "flex-start",
          display: tip() ? "flex" : "none",
        }}
      >
        <Box style={{ backgroundColor: p.tooltipBackground ?? "#0F172A", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
          <Text numberOfLines={1} style={{ color: p.tooltipColor ?? "#FFFFFF", fontSize: 12, fontWeight: 600 }}>
            {tip()?.text ?? ""}
          </Text>
        </Box>
      </Row>
    </Stack>
  )
}
