package dev.zeronative.runtime

import androidx.compose.ui.platform.ViewConfiguration
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/** RN props pack 2 (registry 14-15): the parts that are plain logic. */
class ZnPropsPackTest {
    @Test
    fun textTransformLikeReactNative() {
        assertEquals("PAY ₹120", transformText("Pay ₹120", Registry.TextTransform.UPPERCASE))
        assertEquals("upi id", transformText("UPI ID", Registry.TextTransform.LOWERCASE))
        // capitalize: each word's first letter up, the rest down (React Native's Android code), "don't" is one word.
        assertEquals("Don't Pay Twice", transformText("don't PAY twice", Registry.TextTransform.CAPITALIZE))
        assertEquals("Hello\u001fWorld", transformText("hello\u001fworld", Registry.TextTransform.CAPITALIZE))
        assertEquals("", transformText("", Registry.TextTransform.CAPITALIZE))
        // No phone locale: "i" stays "I" (never the Turkish dotted one).
        assertEquals("TITLE", transformText("title", Registry.TextTransform.UPPERCASE))
        assertEquals("as is", transformText("as is", Registry.TextTransform.NONE))
    }

    @Test
    fun hitSlopFromTheCompiler() {
        assertArrayEquals(floatArrayOf(4f, 8f, 6f, 8f), parseHitSlop("4,8,6,8"), 0f)
        assertNull(parseHitSlop(null))
        assertNull(parseHitSlop("0,0,0,0")) // nothing to add
        assertNull(parseHitSlop("1,2,3")) // not the compiler's form
    }

    /** One Text node with [props] written in the template. */
    private fun textSpec(props: Map<Int, Any?>): ZnNodeSpec = ZnTemplate(RawTemplate(
        component = intArrayOf(Registry.Component.TEXT),
        parent = intArrayOf(-1),
        props = arrayOf(props),
        slots = emptyList(),
        events = emptyList(),
    )).nodes[0]

    @Test
    fun aFontScaleCapOfZeroOrLessIsNoCap() {
        // A49: as iOS and RN's maxFontSizeMultiplier, 0 or less means no cap (before, 0 drew the text at size 0).
        assertEquals(1f, textSpec(mapOf(Registry.Prop.MAX_FONT_SCALE to 0.0)).fontScaleCap(1.3f), 0f)
        assertEquals(1f, textSpec(mapOf(Registry.Prop.MAX_FONT_SCALE to -1.0)).fontScaleCap(1.3f), 0f)
        // A real cap still brings the phone's 1.3 down to 1.2, and does nothing below it.
        assertEquals(1.2f / 1.3f, textSpec(mapOf(Registry.Prop.MAX_FONT_SCALE to 1.2)).fontScaleCap(1.3f), 1e-6f)
        assertEquals(1f, textSpec(mapOf(Registry.Prop.MAX_FONT_SCALE to 1.2)).fontScaleCap(1.0f), 0f)
        assertEquals(1f, textSpec(emptyMap()).fontScaleCap(1.3f), 0f)
    }

    @Test
    fun numberOfLinesZeroOrLessIsNoLimit() {
        // A105: RN's 0 means no limit. BasicText throws below 1 line, so 0 and less must never reach it.
        assertEquals(Int.MAX_VALUE, textSpec(mapOf(Registry.Prop.NUMBER_OF_LINES to 0.0)).maxLines)
        assertEquals(Int.MAX_VALUE, textSpec(mapOf(Registry.Prop.NUMBER_OF_LINES to -1.0)).maxLines)
        assertEquals(Int.MAX_VALUE, textSpec(emptyMap()).maxLines)
        assertEquals(2, textSpec(mapOf(Registry.Prop.NUMBER_OF_LINES to 2.0)).maxLines)
    }

    @Test
    fun hitSlopNeverShrinksTheMinimumTouchSize() {
        val min = DpSize(48.dp, 48.dp)
        // A103: a 24 dp icon with hitSlop 4 keeps the 48 dp it has without the prop (it got 32 dp).
        assertEquals(DpSize(48.dp, 48.dp), hitSlopTarget(24.dp, 24.dp, floatArrayOf(4f, 4f, 4f, 4f), min))
        // A bigger slop grows past the minimum: 24 + 2 x 20 = 64 dp.
        assertEquals(DpSize(64.dp, 64.dp), hitSlopTarget(24.dp, 24.dp, floatArrayOf(20f, 20f, 20f, 20f), min))
        // Each axis on its own: a wide button keeps its size plus the slop across, and gets 48 dp down.
        assertEquals(DpSize(208.dp, 48.dp), hitSlopTarget(200.dp, 20.dp, floatArrayOf(4f, 2f, 0f, 2f), min))
        // The base configuration's minimum, not a fixed 48 dp.
        assertEquals(DpSize(32.dp, 32.dp), hitSlopTarget(24.dp, 24.dp, floatArrayOf(4f, 4f, 4f, 4f), DpSize(0.dp, 0.dp)))
    }

    @Test
    fun aHitSlopInsideAnotherStartsFromThePhonesMinimum() {
        val phone = object : ViewConfiguration {
            override val longPressTimeoutMillis = 400L
            override val doubleTapTimeoutMillis = 300L
            override val doubleTapMinTimeMillis = 40L
            override val touchSlop = 8f
        }
        // Review of A103: a 300 x 80 card with hitSlop 8 provides 316 x 96 to all it holds. A 24 dp icon with hitSlop 4
        // inside it must start from the phone's 48 dp, not from the card's 316 x 96.
        val card = touchConfigWithMinimum(phone, DpSize(316.dp, 96.dp))
        assertEquals(DpSize(316.dp, 96.dp), card.minimumTouchTargetSize)
        assertEquals(DpSize(48.dp, 48.dp), phoneTouchConfig(card).minimumTouchTargetSize)
        val icon = touchConfigWithMinimum(card, hitSlopTarget(24.dp, 24.dp, floatArrayOf(4f, 4f, 4f, 4f), phoneTouchConfig(card).minimumTouchTargetSize))
        assertEquals(DpSize(48.dp, 48.dp), icon.minimumTouchTargetSize)
        // The rest still comes from the phone, and a third level still finds it.
        assertEquals(400L, icon.longPressTimeoutMillis)
        assertEquals(8f, icon.touchSlop)
        assertSame(phone, phoneTouchConfig(icon))
        assertSame(phone, phoneTouchConfig(phone))
        // A113: a pointerEvents "none" subtree has no minimum touch size (no "near" hits), even inside a hitSlop one,
        // and a "none" inside a "none" keeps the same object (nothing to recompose).
        val none = noTouchTargetConfig(card)
        assertEquals(DpSize(0.dp, 0.dp), none.minimumTouchTargetSize)
        assertSame(phone, phoneTouchConfig(none))
        assertSame(none, noTouchTargetConfig(none))
    }
}
