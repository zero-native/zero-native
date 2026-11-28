package dev.zeronative.runtime

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A108: which Scroll, List or Carousel scrolls by touch under pointerEvents (znScrollsByTouch, ZnTouch.kt). */
class ZnPointerEventsTest {
    @Test
    fun aScrollerWithNoPointerEventsAroundItScrolls() {
        // The usual case (every ZeroBill scroller): nothing written here or above.
        assertTrue(znScrollsByTouch(touchOff = false, pe = POINTER_EVENTS_UNSET))
        assertTrue(znScrollsByTouch(touchOff = false, pe = Registry.PointerEvents.AUTO))
        assertTrue(znScrollsByTouch(touchOff = false, pe = Registry.PointerEvents.BOX_NONE))
    }

    @Test
    fun aScrollerInsideNoneOrBoxOnlyDoesNotScroll() {
        // touchOff: a "none" above, or a "box-only" parent (ZnNode's kidsOff for its children).
        assertFalse(znScrollsByTouch(touchOff = true, pe = POINTER_EVENTS_UNSET))
        assertFalse(znScrollsByTouch(touchOff = true, pe = Registry.PointerEvents.AUTO))
        // "none" or "box-only" on the scroller itself (iOS takes the scroll view out of the hit test for both).
        assertFalse(znScrollsByTouch(touchOff = false, pe = Registry.PointerEvents.NONE))
        assertFalse(znScrollsByTouch(touchOff = false, pe = Registry.PointerEvents.BOX_ONLY))
    }
}
