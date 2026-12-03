// What every chart shares: colours (react-native-chart-kit's `(opacity) => string` or a plain colour), chartConfig,
// and small readers for its string props ("4 4", "4.5").
import { parseColor } from "@zeronative/core"

/** A colour string, or react-native-chart-kit's colour function `(opacity = 1) => "rgba(...)"`. */
export type ChartColor = string | ((opacity?: number) => string)

/** A dot's look (react-native-chart-kit's propsForDots; numbers may be strings, as there). */
export interface DotProps {
  r?: number | string
  fill?: string
  stroke?: string
  strokeWidth?: number | string
}

/** The grid lines' look (react-native-chart-kit's propsForBackgroundLines). */
export interface BackgroundLineProps {
  stroke?: string
  strokeWidth?: number | string
  /** "4 4", "4, 4" or [4, 4]. "" or [] for solid lines. */
  strokeDasharray?: string | readonly number[]
}

/** The axis labels' look (react-native-chart-kit's propsForLabels). */
export interface LabelProps {
  fontSize?: number | string
  fontWeight?: number | "normal" | "bold" | string
}

/** react-native-chart-kit's chartConfig: the keys zero-native's charts read. */
export interface ChartConfig {
  /** The main colour: lines, bars and the fill under a line when nothing else is given. */
  color?: ChartColor
  /** The axis labels' colour. */
  labelColor?: ChartColor
  /** A line's width when its dataset gives none. Default 2.5. */
  strokeWidth?: number
  /** Decimals in the y labels. Default: as many as the round step needs (0 for 250, 1 for 2.5). */
  decimalPlaces?: number
  /** A plain background. Default: none (the chart shows what is behind it). */
  backgroundColor?: string
  /** A top-to-bottom background, as react-native-chart-kit. */
  backgroundGradientFrom?: string
  backgroundGradientTo?: string
  backgroundGradientFromOpacity?: number
  backgroundGradientToOpacity?: number
  /** The fill under a line, top colour. Default: the line's colour. */
  fillShadowGradientFrom?: string
  /** The fill under a line, bottom colour. Default: the top colour. */
  fillShadowGradientTo?: string
  /** Default 0.2. */
  fillShadowGradientFromOpacity?: number
  /** Default 0. */
  fillShadowGradientToOpacity?: number
  /** Older react-native-chart-kit names for the same. */
  fillShadowGradient?: string
  fillShadowGradientOpacity?: number
  propsForDots?: DotProps
  propsForBackgroundLines?: BackgroundLineProps
  propsForLabels?: LabelProps
  /** BarChart: a bar's width as a part of its slot (0 to 1). Default 0.6. */
  barPercentage?: number
  /** BarChart: corner radius of a bar's top. Default 6. */
  barRadius?: number
}

const BLACK = 0xff000000

/** [c] at [opacity] as an ARGB number. A function is called with the opacity (react-native-chart-kit's way). */
export function colorAt(c: ChartColor | undefined, opacity = 1): number | undefined {
  if (c === undefined || c === null) return undefined
  if (typeof c === "function") {
    try {
      return toArgb(c(opacity), 1)
    } catch {
      return BLACK
    }
  }
  return toArgb(c, opacity)
}

/** A colour string at [opacity] (multiplied with its own alpha) as an ARGB number. A bad colour is black. */
export function toArgb(c: string, opacity = 1): number {
  let argb: number
  try {
    argb = parseColor(String(c))
  } catch {
    return BLACK
  }
  if (opacity >= 1) return argb
  const a = Math.round(((argb >>> 24) & 0xff) * Math.max(0, opacity))
  return ((a << 24) | (argb & 0xffffff)) >>> 0
}

/** A number prop that react-native-chart-kit takes as a string too ("4.5"). */
export function num(v: number | string | undefined, fallback: number): number {
  if (v === undefined || v === null || v === "") return fallback
  const n = typeof v === "number" ? v : parseFloat(v)
  return Number.isFinite(n) ? n : fallback
}

/** A dash: "4 4", "4, 4" or [4, 4]. Undefined (solid) when empty or not usable. */
export function dashOf(v: string | readonly number[] | undefined): number[] | undefined {
  if (v === undefined || v === null) return undefined
  const parts = typeof v === "string" ? v.split(/[\s,]+/).filter(Boolean).map(Number) : [...v]
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) return undefined
  const even = parts.length % 2 === 0 ? parts : [...parts, ...parts]
  return even.reduce((a, b) => a + b, 0) > 0 ? even : undefined
}

/** A font weight from a number or a string ("600", "bold"). */
export function weightOf(v: LabelProps["fontWeight"]): number | "normal" | "bold" | undefined {
  if (v === undefined) return undefined
  if (v === "normal" || v === "bold") return v
  const n = typeof v === "number" ? v : parseInt(v, 10)
  return Number.isFinite(n) ? n : undefined
}

/**
 * About how wide [text] draws at [fontSize], in dp. Canvas can't measure text from JS, so labels are placed with this:
 * digits and most letters are a bit over half the font size wide.
 */
export function textWidth(text: string, fontSize: number): number {
  let w = 0
  for (const ch of text) w += ch === "," || ch === "." || ch === " " ? 0.3 : ch === "₹" ? 0.62 : 0.58
  return w * fontSize
}
