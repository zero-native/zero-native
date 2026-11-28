package dev.zeronative.runtime

import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.foundation.Indication
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Press handling for Pressable (ARCHITECTURE.md §5.3):
 * - onPressIn when the finger goes down; then exactly one onPressOut, with payload `true` if the press was cancelled
 *   (finger dragged off, a scroll took over) and `false` if the finger was lifted;
 * - onLongPress after the system long-press timeout;
 * - onPressRepeat while the finger stays down: first after repeatDelay, then every repeatInterval. Native times it,
 *   so JS never runs a timer for press-and-hold (v0's "zombie timer" bug);
 * - onPress only for a completed tap that didn't long-press or repeat.
 * Also: the press highlight (indication), an optional system-setting-aware haptic tick, and accessibility (role
 * Button; TalkBack's activate sends onPress).
 */
internal fun Modifier.znPress(
    s: ZnNodeSpec,
    inst: ZnInstance,
    enabled: Boolean,
    view: View,
    interactions: MutableInteractionSource,
    indication: Indication?,
    touchable: Boolean = true,
    /** In a row of a reorderable List ([LocalReorderRow]): the long press picks the row up, so no onLongPress. */
    reorderRow: Boolean = false,
): Modifier {
    fun send(eventId: Int, payload: Any? = null) {
        if (eventId != 0) ZnRuntime.dispatchEvent(inst.id, eventId, payload)
    }
    // Registry 14: a long press counts only while onLongPress holds a handler, as in React Native's Pressability.
    // Without the slot (a handler written in place, or an older bundle) it counts whenever the event is bound.
    val longPressCell = if (s.hasLongPressSlot >= 0) inst.slot(s.hasLongPressSlot) else null
    // Decision 7 (A31): in a row of a reorderable List the long press only drags, so neither the timer below nor
    // TalkBack's long-press action sends onLongPress there.
    fun longPressOn() = !reorderRow && s.onLongPress != 0 && longPressCell?.value != false

    val aLabel = if (s.accessibilityLabelSlot >= 0) {
        inst.slot(s.accessibilityLabelSlot).value as? String
    } else s.accessibilityLabel

    val base = this
        .indication(interactions, indication)
        .semantics(mergeDescendants = true) {
            if (s.accessibilityHidden) {
                @OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
                hideFromAccessibility()
            }
            when (s.accessibilityRole) {
                Registry.AccessibilityRole.NONE -> {
                    // Rule 29: accessibilityRole="none" removes the role but keeps the onClick action
                }
                // A50: Compose has no link role, so "link" and "text" get no role (not Button): TalkBack reads the
                // label and "double tap to activate". iOS reads them as a link and as text.
                Registry.AccessibilityRole.LINK, Registry.AccessibilityRole.TEXT -> {}
                Registry.AccessibilityRole.HEADER -> heading()
                Registry.AccessibilityRole.IMAGE -> role = Role.Image
                Registry.AccessibilityRole.SWITCH -> role = Role.Switch
                Registry.AccessibilityRole.CHECKBOX -> role = Role.Checkbox
                Registry.AccessibilityRole.BUTTON, null -> role = Role.Button
                else -> role = Role.Button
            }
            if (!enabled) disabled()
            if (aLabel != null) {
                contentDescription = aLabel
            }
            onClick(label = s.accessibilityHint) { if (enabled) send(s.onPress); enabled }
            if (longPressOn()) onLongClick { if (enabled) send(s.onLongPress); enabled }
        }
    // pointerEvents "none" / "box-none" here or above (registry 15): no touch handling, so taps reach what is under it.
    if (!enabled || !touchable) return base

    return base.pointerInput(s, inst) {
        coroutineScope {
            awaitEachGesture {
                val down = awaitFirstDown()
                // A Switch or Checkbox inside this Pressable took the finger (A53): not pressed at all, as on iOS.
                // Returning waits for the finger to lift before the next touch.
                if (ZnToggleTouch.takenBy(down.id)) return@awaitEachGesture
                val press = PressInteraction.Press(down.position)
                interactions.tryEmit(press)
                send(s.onPressIn)
                if (s.haptic) view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)

                var handled = false // a long press or a repeat already fired: no onPress on release
                val longPress = if (longPressOn()) launch {
                    delay(viewConfiguration.longPressTimeoutMillis)
                    handled = true
                    send(s.onLongPress)
                } else null
                val repeat = if (s.onPressRepeat != 0) launch {
                    delay(s.repeatDelayMs)
                    handled = true
                    while (isActive) {
                        send(s.onPressRepeat)
                        delay(s.repeatIntervalMs)
                    }
                } else null

                val up = waitForUpOrCancellation()
                longPress?.cancel()
                repeat?.cancel()
                if (up != null) {
                    up.consume()
                    interactions.tryEmit(PressInteraction.Release(press))
                    send(s.onPressOut, false)
                    if (!handled) send(s.onPress)
                } else {
                    interactions.tryEmit(PressInteraction.Cancel(press))
                    send(s.onPressOut, true)
                }
            }
        }
    }
}

/**
 * The role of a tappable Text (A50): Button, except for accessibilityRole "link", "text" and "none", which get no role,
 * as a Pressable with these roles. Compose has no link role, so TalkBack reads the text and "double tap to activate".
 */
internal fun znTextPressRole(role: Int?): Role? = when (role) {
    Registry.AccessibilityRole.LINK, Registry.AccessibilityRole.TEXT, Registry.AccessibilityRole.NONE -> null
    else -> Role.Button
}
