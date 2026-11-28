package dev.zeronative.runtime

import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * A29: a <Sheet>'s card paints the sheet's backgroundColor, so the sheet's content box must not paint the same
 * static colour again. A colour from a slot (or an animation) is still painted by the content box: the card paints
 * white under it then.
 */
class ZnSheetChainTest {
    private fun spec(props: Map<Int, Any?> = emptyMap(), slotProps: List<Int> = emptyList()): ZnNodeSpec =
        ZnTemplate(RawTemplate(
            component = intArrayOf(Registry.Component.SHEET),
            parent = intArrayOf(-1),
            props = arrayOf(props),
            slots = slotProps.map { SlotDef(0, it, null) },
            events = emptyList(),
        )).nodes[0]

    /** How many parts of [m] are of the Compose class [name] (BackgroundElement, DrawBehindElement, ...). */
    private fun count(m: Modifier, name: String): Int =
        m.foldIn(0) { n, e -> if (e.javaClass.simpleName == name) n + 1 else n }

    private val red = mapOf<Int, Any?>(Registry.Prop.BACKGROUND_COLOR to ZnColor(0xFFFF0000.toInt()))

    @Test
    fun theContentBoxSkipsAStaticBackgroundTheCardPaints() {
        val s = spec(red)
        // Other nodes still paint it.
        assertEquals(1, count(s.staticChain, "BackgroundElement"))
        // The sheet's content box doesn't.
        assertEquals(0, count(s.staticChainNoBackground, "BackgroundElement"))
        assertEquals(0, count(s.buildChain(null, null, null, null, staticBackground = false), "BackgroundElement"))
    }

    @Test
    fun aBackgroundFromASlotIsStillPainted() {
        val s = spec(slotProps = listOf(Registry.Prop.BACKGROUND_COLOR))
        // The dynamic chain passes the slot's colour as a draw-phase read: kept with staticBackground false.
        val m = s.buildChain(null, { Color.Red }, null, null, staticBackground = false)
        assertEquals(1, count(m, "DrawBehindElement"))
    }
}
