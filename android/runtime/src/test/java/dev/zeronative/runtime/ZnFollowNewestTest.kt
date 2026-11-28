package dev.zeronative.runtime

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A40: an inverted List follows a new row 0 when the newest row is in view, with or without a header. */
class ZnFollowNewestTest {
    private val slop = 60 // px

    @Test fun noHeaderSameAsBefore() {
        assertTrue(isAtNewestRow(0, 0, newest = 0, slop = slop))
        assertTrue(isAtNewestRow(0, slop, newest = 0, slop = slop))
        assertFalse(isAtNewestRow(0, slop + 1, newest = 0, slop = slop))
        assertFalse(isAtNewestRow(1, 0, newest = 0, slop = slop))
    }

    @Test fun headerShownFollows() {
        assertTrue(isAtNewestRow(0, 0, newest = 1, slop = slop))
        assertTrue(isAtNewestRow(0, slop, newest = 1, slop = slop))
        // Header scrolled more than the slop (a tall header being read): no follow, so it is not pulled back to its
        // start; Compose keeps it in place by key and the new row goes in right above it (A40-1).
        assertFalse(isAtNewestRow(0, 500, newest = 1, slop = slop))
    }

    @Test fun headerGoneNewestRowInViewFollows() {
        // Before A40 this was false: item 1 is first, so "index == 0" failed.
        assertTrue(isAtNewestRow(1, 0, newest = 1, slop = slop))
        assertTrue(isAtNewestRow(1, slop, newest = 1, slop = slop))
    }

    @Test fun scrolledUpToReadDoesNotFollow() {
        assertFalse(isAtNewestRow(1, slop + 1, newest = 1, slop = slop))
        assertFalse(isAtNewestRow(2, 0, newest = 1, slop = slop))
    }
}
