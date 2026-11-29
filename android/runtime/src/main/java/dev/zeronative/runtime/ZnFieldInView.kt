package dev.zeronative.runtime

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imeAnimationTarget
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.min

/**
 * A138: keeps a focused field's whole box in view above the keyboard, as iOS does, not only its cursor's line. Compose
 * keeps the focused text in view, but the field's own padding (and its border) is outside that, so a growing composer
 * low in a Scroll or a List kept its last line at the keyboard's top with its bottom edge, and the Send button beside
 * it, under the keyboard.
 *
 * Only while the field is focused ([focused][0]), the keyboard is fully open, and the cursor is at the end of the text
 * (typing on, the composer's case): then the box's bottom part, up to 120 dp of it, is brought into view, once when the
 * keyboard has opened and each time the box grows. A short box shows whole; a tall one shows its bottom (the cursor's
 * line is in it). With the cursor elsewhere, Compose's own keeping of the cursor in view is left alone. Its own file,
 * so ZnTextField's lambdas keep the names its baseline profile lists.
 */
@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
internal fun znFieldBoxInView(state: TextFieldState, focused: BooleanArray): Modifier {
    val requester = remember { BringIntoViewRequester() }
    val size = remember { mutableStateOf(IntSize.Zero) }
    val density = LocalDensity.current
    val ime = WindowInsets.ime
    val imeTarget = WindowInsets.imeAnimationTarget
    LaunchedEffect(requester) {
        snapshotFlow {
            val open = imeTarget.getBottom(density).let { it > 0 && it == ime.getBottom(density) }
            val atEnd = state.selection.collapsed && state.selection.end == state.text.length
            if (open && atEnd) size.value else null
        }.collect { box ->
            if (box == null || box.height == 0 || !focused[0]) return@collect
            val strip = min(box.height.toFloat(), with(density) { 120.dp.toPx() })
            // 8 dp of room under the box, so it doesn't sit right on the keyboard (a composer row's own padding).
            val room = with(density) { 8.dp.toPx() }
            requester.bringIntoView(Rect(0f, box.height - strip, box.width.toFloat(), box.height + room))
        }
    }
    return Modifier.bringIntoViewRequester(requester).onSizeChanged { size.value = it }
}
