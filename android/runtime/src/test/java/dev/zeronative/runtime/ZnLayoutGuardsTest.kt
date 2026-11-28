package dev.zeronative.runtime

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.json.JSONArray

/**
 * Layout values from slots (registry 23, Gemini's H1), fixed in the 2026-11-08 review: RN's edge order with static and
 * slot values mixed, and NaN / Infinity / huge numbers from JS that used to crash the app.
 */
class ZnLayoutGuardsTest {
    /** One Box node with [props] written in the template and [slotProps] bound to slots 0, 1, ... in that order. */
    private fun spec(props: Map<Int, Any?> = emptyMap(), slotProps: List<Int> = emptyList()): ZnNodeSpec =
        ZnTemplate(RawTemplate(
            component = intArrayOf(Registry.Component.BOX),
            parent = intArrayOf(-1),
            props = arrayOf(props),
            slots = slotProps.map { SlotDef(0, it, null) },
            events = emptyList(),
        )).nodes[0]

    // ---- A11 (2026-11-08, LayoutLab cases c13a, c19b, c27a) ----

    private fun aligned(alignItems: Int? = null, alignSelf: Int? = null): ZnNodeSpec = spec(buildMap {
        alignItems?.let { put(Registry.Prop.ALIGN_ITEMS, ZnEnum(it)) }
        alignSelf?.let { put(Registry.Prop.ALIGN_SELF, ZnEnum(it)) }
    })

    @Test
    fun alignSelfStretchBeatsTheParentsAlignItems() {
        val stretchSelf = aligned(alignSelf = Registry.AlignSelf.STRETCH)
        assertTrue(stretchesInColumn(aligned(alignItems = Registry.AlignItems.CENTER), stretchSelf))
        assertTrue(stretchesInColumn(aligned(alignItems = Registry.AlignItems.FLEX_START), stretchSelf))
        // No alignSelf: the parent's alignItems decides (unset or stretch stretches).
        assertTrue(stretchesInColumn(aligned(), aligned()))
        assertTrue(stretchesInColumn(aligned(alignItems = Registry.AlignItems.STRETCH), aligned()))
        assertFalse(stretchesInColumn(aligned(alignItems = Registry.AlignItems.CENTER), aligned()))
        // Another alignSelf never stretches, even when the parent would.
        assertFalse(stretchesInColumn(aligned(), aligned(alignSelf = Registry.AlignSelf.FLEX_END)))
    }

    @Test
    fun aMaxBeatsAStretchAndAMinBeatsTheMax() {
        val stretched = Constraints(200, 200, 0, 1000)
        // maxWidth 80 in a 200 stretch: 80 (Compose's widthIn kept 200).
        val a = znSizeInConstraints(stretched, null, 80, null, null)
        assertEquals(80, a.minWidth)
        assertEquals(80, a.maxWidth)
        // minWidth 120 over maxWidth 80: the min wins, as in RN.
        val b = znSizeInConstraints(stretched, 120, 80, null, null)
        assertEquals(120, b.minWidth)
        assertEquals(120, b.maxWidth)
        // A min never goes past the parent's room (as widthIn).
        val c = znSizeInConstraints(Constraints(0, 100, 0, 100), 150, null, null, null)
        assertEquals(100, c.minWidth)
        // No stretch: a max only lowers the room.
        val d = znSizeInConstraints(Constraints(0, 300, 0, 300), null, 80, null, 40)
        assertEquals(0, d.minWidth)
        assertEquals(80, d.maxWidth)
        assertEquals(40, d.maxHeight)
    }

    @Test
    fun aFixedSizeTakesItsOwnMinAndMax() {
        // LayoutLab c29a: width 50, minWidth 80, maxWidth 60 → 80 (the min beats the max, both beat the width).
        assertEquals(80f, znClampSize(50f, 80f, 60f))
        assertEquals(60f, znClampSize(100f, null, 60f))
        assertEquals(80f, znClampSize(50f, 80f, null))
        assertEquals(50f, znClampSize(50f, null, null))
        assertEquals(120, znClampSize(40, 120, 100))
    }

    @Test
    fun aWrittenEdgeBeatsASlotsAxis() {
        // paddingStart: 4 written, paddingHorizontal from a slot: RN keeps 4 at the start and uses the slot at the end.
        val s = spec(mapOf(Registry.Prop.PADDING_START to 4.0), listOf(Registry.Prop.PADDING_HORIZONTAL))
        val e = s.mixedEdges(s.paddingProps, s.paddingSlots) { 10f }
        assertEquals(Edges(4f, 0f, 10f, 0f), e)
    }

    @Test
    fun aSlotsEdgeBeatsAWrittenAxis() {
        val s = spec(mapOf(Registry.Prop.MARGIN_HORIZONTAL to 8.0, Registry.Prop.MARGIN to 2.0), listOf(Registry.Prop.MARGIN_END))
        val e = s.mixedEdges(s.marginProps, s.marginSlots) { -6f }
        assertEquals(Edges(8f, 2f, -6f, 2f), e)
    }

    @Test
    fun aNanSlotCountsAsNotWritten() {
        val s = spec(mapOf(Registry.Prop.PADDING to 5.0), listOf(Registry.Prop.PADDING_TOP))
        assertEquals(Edges(5f, 5f, 5f, 5f), s.mixedEdges(s.paddingProps, s.paddingSlots) { Float.NaN })
        assertEquals(Edges(5f, 5f, 5f, 5f), s.mixedEdges(s.paddingProps, s.paddingSlots) { Float.POSITIVE_INFINITY })
    }

    @Test
    fun badSizesFromJsAreNotWritten() {
        val s = spec(slotProps = listOf(Registry.Prop.WIDTH))
        assertNull(resolveSizePx(Double.NaN, 1000, true, 2f, s, "width"))
        assertNull(resolveSizePx(Double.POSITIVE_INFINITY, 1000, true, 2f, s, "width"))
        assertNull(resolveSizePx("NaN%", 1000, true, 2f, s, "width"))
        assertNull(resolveDpPx(Double.NaN, 2f))
        assertEquals(0, resolveSizePx(-20.0, 1000, true, 2f, s, "width"))
        assertEquals(40, resolveSizePx(20.0, 1000, true, 2f, s, "width"))
        assertEquals(500, resolveSizePx("50%", 1000, true, 2f, s, "width"))
        // A huge number is capped, so it can still go into Compose's Constraints.
        assertEquals((1 shl 18) - 1, resolveSizePx(1e9, 1000, true, 2f, s, "width"))
    }

    /**
     * A47: `self.width` / `self.height` in a width or height formula would feed the size back into itself; it is refused
     * (not written, one warning). `parent.*`, other formulas and plain motion values are read as before.
     */
    @Test
    fun aSizeFormulaReadingItsOwnSizeIsRefused() {
        val s = spec(slotProps = listOf(Registry.Prop.WIDTH))
        fun f(id: Int, code: String, inputs: Array<ZnFormula.Input> = emptyArray()) =
            ZnFormulaSource(id, ZnFormula.compile(JSONArray(code), inputs, null)).also { ZnMotion.putSource(it) }
        val v = ZnMotion.putValue(960, 30f)
        f(961, """["sw",2,"/"]""")
        f(962, """["sh",10,"+"]""")
        f(963, """["pw",2,"/"]""")
        f(964, """[20,4,"*"]""")
        // A map of a formula that reads self, and a formula whose input reads self.
        ZnMotion.putSource(ZnMapSource(965, ZnMotion.source(961), floatArrayOf(0f, 1f), floatArrayOf(0f, 1f), 0))
        f(966, """["${'$'}0",1,"+"]""", arrayOf(ZnFormula.Input.Src(ZnMotion.source(962))))
        try {
            assertNull(resolveSizePx("\u0000m961", 1000, true, 2f, s, "width"))
            assertNull(resolveSizePx("\u0000m962", 1000, true, 2f, s, "height"))
            assertNull(resolveSizePx("\u0000m965", 1000, true, 2f, s, "width"))
            assertNull(resolveSizePx("\u0000m966", 1000, true, 2f, s, "width"))
            // With no site, parent.width reads 0 here (A47's other half, still open): 0, not refused.
            assertEquals(0, resolveSizePx("\u0000m963", 1000, true, 2f, s, "width"))
            assertEquals(160, resolveSizePx("\u0000m964", 1000, true, 2f, s, "width"))
            assertEquals(60, resolveSizePx("\u0000m960", 1000, true, 2f, s, "width"))
            v.value = 40f
            assertEquals(80, resolveSizePx("\u0000m960", 1000, true, 2f, s, "width"))
        } finally {
            for (id in 960..966) ZnMotion.dispose(id)
        }
    }

    // ---- A27: a "%" width from a slot in a Row is of the whole Row, as a static "%" (znPercentOfRow) ----

    @Test
    fun aSlotPercentInARowIsOfTheWholeRow() {
        // In a Row: the Row's saved width (1000), not what the children before it left (920).
        assertEquals(1000, znPercentWidthBase(intArrayOf(1000), 920, bounded = true))
        // Not in a Row, or the Row not measured yet: the room the parent gives, as before.
        assertEquals(920, znPercentWidthBase(null, 920, bounded = true))
        assertEquals(920, znPercentWidthBase(intArrayOf(0), 920, bounded = true))
        // A Row in a horizontal Scroll (no bound): as before.
        assertEquals(Constraints.Infinity, znPercentWidthBase(intArrayOf(Constraints.Infinity), Constraints.Infinity, bounded = false))
        assertEquals(Constraints.Infinity, znPercentWidthBase(intArrayOf(1000), Constraints.Infinity, bounded = false))
    }

    @Test
    fun aBadGapIsNoGap() {
        assertEquals(Arrangement.Center, znHorizontalArrangement(Registry.JustifyContent.CENTER, Float.NaN))
        assertEquals(Arrangement.Bottom, znVerticalArrangement(Registry.JustifyContent.FLEX_END, Float.POSITIVE_INFINITY))
        // B1: with a gap, justifyContent is kept (Row and Column used plain spacedBy before 2026-11-08).
        assertEquals(ZnJustifyWithGap(Registry.JustifyContent.SPACE_BETWEEN, 8.dp),
            znHorizontalArrangement(Registry.JustifyContent.SPACE_BETWEEN, 8f))
    }
}
