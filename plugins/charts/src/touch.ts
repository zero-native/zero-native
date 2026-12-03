// What every chart does with a finger: a tap picks the nearest label (slot), a sideways drag follows the finger label
// by label, and a bubble shows the picked label's values. LineChart and BarChart share it.
import { Gesture, Os, effect, signal, untrack, usePan, useTap, type GestureEvent, type Signal } from "@zeronative/core"
import { textWidth } from "./config"

/** The bubble's height in dp (one line of 12 dp text and its padding), for placing it. */
export const TIP_H = 28
const TIP_FONT = 12
const TIP_PAD = 10

/** The slot nearest to [x], or null when there are none. */
export function nearestSlot(xs: readonly number[], x: number): number | null {
  if (xs.length === 0 || typeof x !== "number" || !Number.isFinite(x)) return null
  let best = 0
  for (let i = 1; i < xs.length; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i
  return best
}

export interface SlotTouch {
  /** The picked slot, or null. */
  selected: Signal<number | null>
  gesture: Gesture
}

/**
 * Tap and drag for a chart. [xs] gives the slots' x (dp) for the chart's size now, or null before it is measured.
 * [onTap] hears a tap that picked a slot (for onDataPointClick); [onChange] hears every change of the picked slot.
 */
export function useSlotTouch(o: {
  xs: () => readonly number[] | null
  onTap?: (index: number, e: GestureEvent) => void
  onChange?: (index: number | null) => void
}): SlotTouch {
  const selected = signal<number | null>(null)
  const scrubbing = signal(false)
  const pick = (index: number | null) => {
    if (index === selected.peek()) return
    selected.set(index)
    if (index !== null && scrubbing.peek()) void Os.haptic("light")
    o.onChange?.(index)
  }
  const tap = useTap({
    onEnd: (e) => {
      const xs = untrack(o.xs)
      if (!xs || e.cancelled || typeof e.x !== "number") return
      const index = nearestSlot(xs, e.x)
      // A second tap on the picked slot puts the chart back.
      if (index === selected.peek()) return pick(null)
      pick(index)
      if (index !== null) o.onTap?.(index, e)
    },
  })
  const pan = usePan({
    axis: "x",
    onStart: () => scrubbing.set(true),
    onFinalize: () => scrubbing.set(false),
  })
  // While dragging, the picked slot follows the finger (touchX is read only then).
  effect(() => {
    if (!scrubbing()) return
    const x = pan.touchX()
    const xs = untrack(o.xs)
    if (xs) pick(nearestSlot(xs, x))
  })
  return { selected, gesture: Gesture.simultaneous(tap, pan) }
}

/**
 * Where the bubble goes: above [top] (the highest picked point, dp), or under [bottom] when there is no room above,
 * and centred on [x] as far as the chart's [width] allows. The bubble is as wide as its text; [start] is its left edge,
 * from an estimate of the text's width (Canvas and JS can't measure text).
 */
export function bubblePlace(text: string, x: number, top: number, bottom: number, width: number, height: number): { y: number; start: number } {
  const w = Math.min(width, textWidth(text, TIP_FONT) * 1.06 + TIP_PAD * 2)
  const y = top - TIP_H - 12 >= 0 ? top - TIP_H - 12 : Math.min(height - TIP_H, bottom + 12)
  const start = Math.max(0, Math.min(width - w, x - w / 2))
  return { y, start }
}
