package dev.zeronative.runtime

import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.distinctUntilChanged

/** How close to the start (in rows) a <List> sends onStartReached, as END_REACHED_ROWS for the end. */
private const val START_REACHED_ROWS = 5

/**
 * RN onStartReached on a <List> (registry 25, G5; the rn-vs-exact-chat port): the first rows are near. On an inverted
 * List that is the bottom, the newest messages, where a chat that keeps a window of rows loads newer ones back in.
 *
 * Not sent when the list opens (it opens at the start). It is armed once the first visible row is past the start band,
 * then sent when the list comes back into the band: once per row count while it stays there, and again each time it
 * leaves the band and comes back, even with the same count. Rows added at the start (kept in view by the list's
 * anchoring) move the list out of the band, which arms it again.
 */
@Composable
internal fun ZnStartReached(state: LazyListState, inst: ZnInstance, s: ZnNodeSpec, rows: List<ZnListRow>, head: Int, cols: Int) {
    // The row count is read inside the flow only, so a new row doesn't recompose the list.
    val headNow = rememberUpdatedState(head)
    val colsNow = rememberUpdatedState(cols)
    LaunchedEffect(state, inst.id, s.onStartReached, rows) {
        var armed = false
        var sentAt = -1
        snapshotFlow {
            // The first visible row (a grid's lazy item g starts at row g * cols); the header counts as row 0.
            val first = ((state.firstVisibleItemIndex - headNow.value).coerceAtLeast(0)) * colsNow.value
            (first < START_REACHED_ROWS) to rows.size
        }.distinctUntilChanged().collect { (near, n) ->
            if (!near) {
                // Leaving the band re-arms it even at the same row count: a chat that keeps a fixed window (600 rows,
                // a page in and a page out) never changes its count (G0 from the port, the same trap as onEndReached).
                armed = true
                sentAt = -1
                return@collect
            }
            if (armed && n > 0 && sentAt != n) {
                sentAt = n
                ZnRuntime.dispatchEvent(inst.id, s.onStartReached)
            }
        }
    }
}
