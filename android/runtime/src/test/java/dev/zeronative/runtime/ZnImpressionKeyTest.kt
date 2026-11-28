package dev.zeronative.runtime

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A node's impressionKey from its slot reaches JS as iOS sends it (A70): 7, not "7.0". */
class ZnImpressionKeyTest {
    @Test
    fun aWholeNumberHasNoPointZero() {
        assertEquals("7", znImpressionKey(7.0))
        assertEquals("0", znImpressionKey(0.0))
        assertEquals("-3", znImpressionKey(-3.0))
        assertEquals("123456789012", znImpressionKey(123456789012.0))
        // A 16-digit numeric id, as JS's String(n) writes it (not "1.234567890123456E15").
        assertEquals("1234567890123456", znImpressionKey(1234567890123456.0))
        assertEquals("9007199254740991", znImpressionKey(9007199254740991.0)) // JS's MAX_SAFE_INTEGER
        assertEquals("-9007199254740991", znImpressionKey(-9007199254740991.0))
    }

    @Test
    fun otherNumbersAndStringsStayAsTheyAre() {
        assertEquals("7.5", znImpressionKey(7.5))
        assertEquals("offer-7", znImpressionKey("offer-7"))
        assertEquals("7.0", znImpressionKey("7.0")) // a string key is never changed
        assertEquals("", znImpressionKey("")) // empty: the node skips it (as before)
    }

    @Test
    fun anythingElseHasNoKey() {
        // As iOS: only a string or a number is a key.
        assertNull(znImpressionKey(null))
        assertNull(znImpressionKey(true))
    }
}
