package dev.zeronative.runtime

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.PointerEvent
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerId
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.node.PointerInputModifierNode
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.ViewConfiguration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp

// RN props pack 2 (registry 15): pointerEvents and Pressable hitSlop.

/**
 * True inside an element with `pointerEvents="none"` (or the children of "box-only"): Pressables there take no taps,
 * so the tap reaches what is under them. Read by [ZnNode] and passed to the press handling.
 */
internal val LocalTouchOff = staticCompositionLocalOf { false }

/**
 * Does a Scroll, List or Carousel scroll when a finger drags it? Not inside a "none" or inside a "box-only"
 * ([touchOff], [LocalTouchOff]), and not when it is "none" or "box-only" itself, as on iOS (A108: there the
 * scroll view is the content that ZnPointerEventsNone / ZnPointerEventsKids take out of the hit test). Before, such a
 * rail still scrolled on Android. "box-none" on the scroller still scrolls, as on iOS. Scrolls from code (scrollTo,
 * follow) still work.
 */
internal fun znScrollsByTouch(touchOff: Boolean, pe: Int): Boolean =
    !touchOff && pe != Registry.PointerEvents.NONE && pe != Registry.PointerEvents.BOX_ONLY

/** No pointerEvents written: a zn element without handlers lets taps through (Compose's hit test). */
internal const val POINTER_EVENTS_UNSET = -1

/** The node's pointerEvents now: the static value, or the slot's ("none", "box-none", ...) when it changes at runtime. */
internal fun pointerEventsOf(s: ZnNodeSpec, inst: ZnInstance): Int {
    if (s.pointerEventsSlot < 0) return s.pointerEvents
    return when (inst.slot(s.pointerEventsSlot).value as? String) {
        "none" -> Registry.PointerEvents.NONE
        "box-none" -> Registry.PointerEvents.BOX_NONE
        "box-only" -> Registry.PointerEvents.BOX_ONLY
        "auto" -> Registry.PointerEvents.AUTO
        else -> POINTER_EVENTS_UNSET // undefined at runtime: as if not written
    }
}

/**
 * A hit target that does nothing: taps on this element stop here and don't reach what is under it, as a React Native
 * view with pointerEvents "auto" (or "box-only") does. Its parents (a Scroll around it) still get them.
 */
internal fun Modifier.znBlockTouches(): Modifier = pointerInput(Unit) {
    awaitPointerEventScope { while (true) awaitPointerEvent() }
}

/**
 * Shares a touch with the elements under this one: when something inside this element is hit, Compose still looks for
 * a hit in the siblings drawn below it, as if this element let the tap through. Does nothing with the touch itself.
 * For a NativeView that takes no taps ([ZnNativeView], A113): a layer over the plugin's view takes the hit, and this
 * lets the tap go on to a Pressable under the NativeView. Compose only asks the element it hit at each level (not the
 * ones inside it), so [ZnNode] puts this on every element that takes no touches: from the "none" down to the NativeView.
 */
internal fun Modifier.znShareTouches(): Modifier = this then ShareTouchesElement

private object ShareTouchesElement : ModifierNodeElement<ShareTouchesNode>() {
    override fun create() = ShareTouchesNode()
    override fun update(node: ShareTouchesNode) {}
    override fun hashCode() = 0x5a6e5354
    override fun equals(other: Any?) = other === this
}

private class ShareTouchesNode : Modifier.Node(), PointerInputModifierNode {
    override fun onPointerEvent(pointerEvent: PointerEvent, pass: PointerEventPass, bounds: IntSize) {}
    override fun onCancelPointerInput() {}
    override fun sharePointerInputWithSiblings() = true
}

/**
 * A [ViewConfiguration] zn changed for a part of the screen: only the minimum touch size differs. [original] is the
 * configuration before any zn change (the phone's), so a change inside another one starts from the phone's again.
 */
private class ZnTouchConfig(val original: ViewConfiguration, override val minimumTouchTargetSize: DpSize) :
    ViewConfiguration by original

/** The configuration before any zn change ([ZnTouchConfig]): the phone's own, with its 48 dp minimum. */
internal fun phoneTouchConfig(c: ViewConfiguration): ViewConfiguration = (c as? ZnTouchConfig)?.original ?: c

/** [c] with the minimum touch size [min], built on the phone's configuration ([phoneTouchConfig]). */
internal fun touchConfigWithMinimum(c: ViewConfiguration, min: DpSize): ViewConfiguration =
    ZnTouchConfig(phoneTouchConfig(c), min)

/**
 * For a part of the screen that takes no touches (pointerEvents "none", a grid's empty cells; A113): no minimum touch
 * size, so the [znShareTouches] elements there are only hit by a finger right on them, never by Compose's 48 dp "near"
 * hit. Else a small "none" badge next to a small Pressable could take a tap meant for the Pressable and do nothing.
 */
internal fun noTouchTargetConfig(c: ViewConfiguration): ViewConfiguration =
    if (c is ZnTouchConfig && c.minimumTouchTargetSize == DpSize.Zero) c else touchConfigWithMinimum(c, DpSize.Zero)

/**
 * A Switch or Checkbox took this finger (A53). It marks the finger at the down, before the Pressables around it see it
 * (Compose gives the down to the inner element first), and [znPress] then skips that finger: no onPressIn, no
 * highlight, no onLongPress or onPressRepeat, no onPress, as on iOS, where the Pressable's hit test leaves the
 * toggle's box to it. The down itself stays free, so a scroll, a rail or a Gesture pan around the toggle can still take
 * a drag that starts there. Main thread only (pointer input runs there).
 */
internal object ZnToggleTouch {
    private var finger: PointerId? = null
    fun take(id: PointerId) { finger = id }
    fun takenBy(id: PointerId): Boolean = finger == id
}

/**
 * RN hitSlop on a Pressable: taps up to [slop] dp past its edges count (start, top, end, bottom). Done with Compose's
 * minimum touch target, the only way Compose lets a finger hit outside an element (touchBoundsExpansion is for a
 * stylus only): this element's minimum touch size becomes its size plus the slop on each side (never less than the
 * minimum it already had, [hitSlopTarget]). So each axis reaches
 * as far as its larger side's slop, on both sides. Like Compose's own 48 dp minimum, a tap in the extra area loses to
 * another element hit right where the finger is. [content] gets the modifier that measures the element.
 */
@Composable
internal fun WithHitSlop(slop: FloatArray, margin: Edges?, content: @Composable (Modifier) -> Unit) {
    val density = LocalDensity.current
    var size by remember { mutableStateOf(IntSize.Zero) }
    val base = LocalViewConfiguration.current
    val config = remember(base, size, density) {
        // The press handling sits inside the margin: measure without it.
        val w = with(density) { size.width.toDp() } - ((margin?.start ?: 0f) + (margin?.end ?: 0f)).dp
        val h = with(density) { size.height.toDp() } - ((margin?.top ?: 0f) + (margin?.bottom ?: 0f)).dp
        // The phone's minimum, not [base]'s: inside another hitSlop Pressable, base is that one's whole touch area,
        // and a small icon would take a tap anywhere on the card around it (review of A103).
        val target = hitSlopTarget(w, h, slop, phoneTouchConfig(base).minimumTouchTargetSize)
        touchConfigWithMinimum(base, target)
    }
    CompositionLocalProvider(LocalViewConfiguration provides config) {
        content(Modifier.onSizeChanged { size = it })
    }
}

/**
 * [WithHitSlop]'s touch size for an element [w] x [h] dp: its size plus the slop on each side, but never smaller than
 * [min] (the base configuration's minimum, 48 dp on a phone) on either axis. A hitSlop only adds: a 24 dp icon with
 * hitSlop 4 keeps 48 dp, as without the prop (it got 32 dp before A103).
 */
internal fun hitSlopTarget(w: Dp, h: Dp, slop: FloatArray, min: DpSize): DpSize = DpSize(
    maxOf(min.width, w + (2 * maxOf(slop[0], slop[2])).dp),
    maxOf(min.height, h + (2 * maxOf(slop[1], slop[3])).dp),
)

/** "start,top,end,bottom" (the compiler's hitSlop) → 4 dp values, or null. */
internal fun parseHitSlop(spec: String?): FloatArray? {
    val parts = spec?.split(',')?.mapNotNull { it.trim().toFloatOrNull() } ?: return null
    return if (parts.size == 4 && parts.any { it > 0f }) parts.toFloatArray() else null
}
