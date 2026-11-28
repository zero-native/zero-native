package dev.zeronative.runtime

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * A109: a reorderable inverted List (row 0 at the bottom) or a sideways List in RTL (row 0 at the right). Compose's
 * row offsets count from where row 0 sits, so a touch's place on screen is turned around before the rows are searched.
 */
class ZnReorderAxisTest {
    // A list 1000 px long, start padding 40 px (at the bottom when inverted), rows of 100 px: row i at offset i * 100.
    private val size = 1000
    private val startPadding = 40
    /** What ZnReorder.pick searches with: the touch along the list plus the layout's viewportStartOffset. */
    private fun rowUnder(touch: Float, mirrored: Boolean): Int =
        (znAlongList(touch, size, mirrored) - startPadding).let { kotlin.math.floor(it / 100f).toInt() }

    @Test
    fun aNormalListCountsFromTheTop() {
        assertEquals(0, rowUnder(40f + 50f, mirrored = false))
        assertEquals(3, rowUnder(40f + 350f, mirrored = false))
    }

    @Test
    fun anInvertedListCountsFromTheBottom() {
        // Row 0 is drawn from 860 to 960 (above the 40 px padding at the bottom); row 2 from 660 to 760.
        assertEquals(0, rowUnder(950f, mirrored = true))
        assertEquals(2, rowUnder(700f, mirrored = true))
        assertEquals(8, rowUnder(100f, mirrored = true)) // row 8: 60 to 160
        assertEquals(9, rowUnder(30f, mirrored = true)) // row 9: -40 to 60, partly under the top edge
    }

    @Test
    fun aFingerMovingUpMovesForwardInAnInvertedList() {
        // Up the screen is -20 px; along an inverted list it is +20 px (towards higher rows).
        assertEquals(20f, znAlongList(500f - 20f, size, true) - znAlongList(500f, size, true), 0.01f)
        assertEquals(-20f, znAlongList(500f - 20f, size, false) - znAlongList(500f, size, false), 0.01f)
    }
}
