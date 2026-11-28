package dev.zeronative.runtime

import androidx.compose.foundation.lazy.LazyListItemInfo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A81: a List's scroll offset from the rows' measured sizes, not from the visible rows' average size. */
class ZnRowStartsTest {
    private class Item(override val index: Int, override val key: Any, override val size: Int, override val offset: Int = 0) : LazyListItemInfo {
        override val contentType: Any? = null
    }

    /** Rows of 72 and 144 px, one after the other (row 0 is 72). */
    private fun sizeOf(i: Int) = if (i % 2 == 0) 72 else 144
    private fun rows(from: Int, to: Int) = (from..to).map { Item(it, "r$it", sizeOf(it)) }
    /** The exact start of row [i] with [gap] px between rows. */
    private fun startOf(i: Int, gap: Int = 0) = (0 until i).sumOf { sizeOf(it) + gap }.toFloat()

    @Test
    fun mixedHeightsGiveTheExactStartWhenScrolledDown() {
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        assertEquals(0f, r.firstStart, 0.01f)
        // Scrolled down row by row, as a finger does: each first row's start is exact (the average would drift).
        for (first in 1..40) {
            r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
            assertEquals("row $first", startOf(first), r.firstStart, 0.01f)
        }
        // And back up.
        for (first in 39 downTo 0) {
            r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
            assertEquals("row $first", startOf(first), r.firstStart, 0.01f)
        }
    }

    @Test
    fun theGapBetweenRowsCounts() {
        val r = ZnRowStarts()
        r.update(rows(0, 6), first = 0, total = 50, spacing = 10)
        for (first in 1..20) r.update(rows(first, first + 6), first = first, total = 50, spacing = 10)
        assertEquals(startOf(20, gap = 10), r.firstStart, 0.01f)
    }

    @Test
    fun aJumpEstimatesThenScrollingBackUpIsExactFromTheRowsSeen() {
        val r = ZnRowStarts()
        // A jump far down (scrollToIndex): rows above never seen, so the average (108 a row here) as before.
        r.update(rows(30, 35), first = 30, total = 100, spacing = 0)
        assertEquals(30 * 108f, r.firstStart, 0.01f)
        val at30 = r.firstStart
        // One row up: row 29's start comes from row 30's, minus row 29's own size.
        r.update(rows(29, 34), first = 29, total = 100, spacing = 0)
        assertEquals(at30 - sizeOf(29), r.firstStart, 0.01f)
        // Back at row 0 the offset is exact again.
        r.update(rows(0, 5), first = 0, total = 100, spacing = 0)
        assertEquals(0f, r.firstStart, 0.01f)
    }

    @Test
    fun theContentEndIsExactWhenTheLastRowIsOnScreen() {
        val r = ZnRowStarts()
        r.update(rows(0, 5), first = 0, total = 20, spacing = 0)
        for (first in 1..14) r.update(rows(first, minOf(first + 5, 19)), first = first, total = 20, spacing = 0)
        assertEquals(startOf(20), r.contentEnd(20, 0), 0.01f)
    }

    @Test
    fun theContentEndEstimatesOnlyTheRowsBelowTheScreen() {
        val r = ZnRowStarts()
        r.update(rows(0, 3), first = 0, total = 10, spacing = 0)
        // Rows 0..3 end at 432; 6 rows below at the visible average (108 a row).
        assertEquals(432f + 6 * 108f, r.contentEnd(10, 0), 0.01f)
    }

    @Test
    fun aPinnedRowFromAboveIsLeftOut() {
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        for (first in 1..10) r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
        // A pinned header (row 2, drawn at the top with a made-up offset) is in the visible items before row 11.
        val items = listOf(Item(2, "r2", 72, offset = 0)) + rows(11, 19)
        r.update(items, first = 11, total = 100, spacing = 0)
        assertEquals(startOf(11), r.firstStart, 0.01f)
    }

    @Test
    fun aNewRowAtTheSameFirstPlaceKeepsTheOffsetStill() {
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        for (first in 1..10) r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
        // A drag to reorder swaps rows 10 and 11: the first place now shows row 11's key. The offset doesn't jump.
        val swapped = listOf(Item(10, "r11", 144), Item(11, "r10", 72)) + rows(12, 18)
        r.update(swapped, first = 10, total = 100, spacing = 0)
        assertEquals(startOf(10), r.firstStart, 0.01f)
    }

    /** Rows [from]..[to] after [added] new rows (keys n0, n1, ...) went in at index 0, each [newSize] px. */
    private fun rowsAfterAdding(added: Int, newSize: Int, from: Int, to: Int) =
        (from..to).map { if (it < added) Item(it, "n$it", newSize) else Item(it, "r${it - added}", sizeOf(it - added)) }

    @Test
    fun rowsAddedAboveTheScreenMoveTheStartDownAndScrollingBackHasNoDrop() {
        // A81 review: an inverted chat scrolled up to row 20 gets 3 new messages at index 0. Compose keeps row 20 by
        // key, so the first index becomes 23. The kept start of r0 (0) must not come back at index 3.
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        for (first in 1..20) r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
        val before = r.firstStart
        r.update(rowsAfterAdding(3, 100, 23, 31), first = 23, total = 103, spacing = 0)
        // Moved down by about 3 rows (the new rows were never on screen: the visible average).
        assert(r.firstStart > before + 3 * 72f) { "start ${r.firstStart} did not move down from $before" }
        assertFalse(r.exact)
        // Scrolling back to the newest row: each step goes up by the row that came on screen, never more.
        var last = r.firstStart
        for (first in 22 downTo 1) {
            r.update(rowsAfterAdding(3, 100, first, first + 8), first = first, total = 103, spacing = 0)
            val step = last - r.firstStart
            val rowSize = if (first < 3) 100f else sizeOf(first - 3).toFloat()
            assertEquals("row $first", rowSize, step, 0.01f)
            last = r.firstStart
        }
        assert(r.firstStart > 0f) { "row 1 starts at 0" }
        // Row 0 puts the estimate right: the only jump, by less than a row here.
        r.update(rowsAfterAdding(3, 100, 0, 8), first = 0, total = 103, spacing = 0)
        assertEquals(0f, r.firstStart, 0.01f)
        assert(last - 100f < 144f) { "jump at row 0: $last" }
        assertTrue(r.exact)
    }

    @Test
    fun rowsAddedBelowTheScreenKeepTheStartExact() {
        // onEndReached adds a page: the first row keeps its index, so its start stays and is still exact.
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 40, spacing = 0)
        for (first in 1..20) r.update(rows(first, first + 8), first = first, total = 40, spacing = 0)
        r.update(rows(20, 28), first = 20, total = 60, spacing = 0)
        assertEquals(startOf(20), r.firstStart, 0.01f)
        assertTrue(r.exact)
        for (first in 21..30) r.update(rows(first, first + 8), first = first, total = 60, spacing = 0)
        assertEquals(startOf(30), r.firstStart, 0.01f)
    }

    @Test
    fun aJumpStartsTheKeptStartsAgainSoScrollingUpHasNoJump() {
        // A81 review: rows 0..18 seen exactly, then a jump to row 40 (estimated). Scrolling back up, the starts kept
        // before the jump must not come back in the middle (a jump by the estimate's error).
        val r = ZnRowStarts()
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        for (first in 1..10) r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
        assertTrue(r.exact)
        r.update(rows(40, 48), first = 40, total = 100, spacing = 0)
        assertFalse(r.exact)
        var last = r.firstStart
        for (first in 39 downTo 1) {
            r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
            assertEquals("row $first", sizeOf(first).toFloat(), last - r.firstStart, 0.01f)
            last = r.firstStart
        }
        r.update(rows(0, 8), first = 0, total = 100, spacing = 0)
        assertTrue(r.exact)
        // From row 0 again: exact all the way down.
        for (first in 1..15) r.update(rows(first, first + 8), first = first, total = 100, spacing = 0)
        assertEquals(startOf(15), r.firstStart, 0.01f)
    }
}
