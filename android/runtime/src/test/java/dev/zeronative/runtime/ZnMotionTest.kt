package dev.zeronative.runtime

import androidx.compose.ui.unit.Density
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Motion values (ZnMotion.kt), formulas (ZnFormula.kt) and gesture releases (ZnGesture.kt): the maths. */
class ZnMotionTest {
    private fun consts(vararg v: Float) = Array<ZnFormula.Input>(v.size) { ZnFormula.Input.Const(v[it]) }

    private fun formula(code: String, inputs: Array<ZnFormula.Input> = emptyArray(), tables: String? = null) =
        ZnFormula.compile(JSONArray(code), inputs, tables?.let { JSONArray(it) })

    @Test
    fun formulasRunLikeJs() {
        // Math.abs(x) / 120 + 2 * k with x = -240, k = 3
        assertEquals(8f, formula("""["${'$'}0","abs",120,"/",2,"${'$'}1","*","+"]""", consts(-240f, 3f)).eval(null), 0f)
        // (a > 10 && !b) ? a : -a
        val f = """["${'$'}0",10,">","${'$'}1","!","&&","${'$'}0","${'$'}0","neg","?"]"""
        assertEquals(20f, formula(f, consts(20f, 0f)).eval(null), 0f)
        assertEquals(-20f, formula(f, consts(20f, 1f)).eval(null), 0f)
        assertEquals(-5f, formula(f, consts(5f, 0f)).eval(null), 0f)
        // Math.atan2(y, x): JS's order
        assertEquals((Math.PI / 2).toFloat(), formula("""["${'$'}0","${'$'}1","atan2"]""", consts(1f, 0f)).eval(null), 1e-6f)
        // clamp(x, lo, hi), hypot, min / max chains
        assertEquals(5f, formula("""[9,0,5,"clamp"]""").eval(null), 0f)
        assertEquals(5f, formula("""[3,4,"hypot"]""").eval(null), 0f)
        assertEquals(1f, formula("""[3,1,"min",2,"min"]""").eval(null), 0f)
        // JS Math.round: halves go up, also below 0
        assertEquals(-2f, formula("""[-2.5,"round"]""").eval(null), 0f)
        assertEquals(3f, formula("""[2.5,"round"]""").eval(null), 0f)
    }

    @Test
    fun divisionByZeroIsZeroAndSourcesKeepTheLastGoodValue() {
        assertEquals(0f, formula("""[5,0,"/"]""").eval(null), 0f)
        assertEquals(0f, formula("""[5,0,"%"]""").eval(null), 0f)
        // sqrt(-1) is NaN: the source gives its last good value (0 at first), never NaN (plan rule 5).
        val src = ZnFormulaSource(900, formula("""[-1,"sqrt"]"""))
        assertEquals(0f, src.read(null), 0f)
    }

    @Test
    fun selfAndParentSizesComeFromTheSite() {
        val site = ZnSite().apply { update(100f, 50f, 400f, 800f) }
        // parent.width - self.width: the room to travel
        val f = formula("""["pw","sw","-"]""")
        assertTrue(f.usesSite)
        assertEquals(300f, f.eval(site), 0f)
        assertEquals(0f, f.eval(null), 0f)
    }

    @Test
    fun tablesInterpolateAndMixColours() {
        val f = formula("""["${'$'}0","L0"]""", consts(50f), """[[[0,100],[0,1],0,0]]""")
        assertEquals(0.5f, f.eval(null), 0f)
        val white = 0xFFFFFFFF.toInt()
        val black = 0xFF000000.toInt()
        val c = formula("""["${'$'}0","C0"]""", consts(0.5f), """[[[0,1],[$white,$black],0,1]]""")
        assertTrue(c.isColor)
        assertEquals(0xFF7F7F7F.toInt(), c.evalColor(null))
    }

    @Test
    fun theVerifierRefusesBadFormulas() {
        fun refuses(code: String, why: String, inputs: Array<ZnFormula.Input> = emptyArray(), tables: String? = null) {
            val e = assertThrows(ZnInvalidArgs::class.java) { formula(code, inputs, tables) }
            assertTrue("${e.message} should mention $why", e.message!!.contains(why))
        }
        refuses("""[1,"+"]""", "needs 2 values")
        refuses("""[1,2]""", "leaves 2 values")
        refuses("""["${'$'}3"]""", "input 3 doesn't exist", consts(1f))
        refuses("""[1,"eval"]""", "can't use \"eval\"")
        refuses(JSONArray(List(65) { 1 }).toString(), "at most 64")
        refuses(JSONArray(List(17) { 1 }).toString(), "more than 16")
        refuses("""[1,"C0",1,"+"]""", "last step", tables = """[[[0,1],[0,1],0,1]]""")
        refuses("""[1,"L0"]""", "inputs must go up", tables = """[[[1,0],[0,1],0,0]]""")
    }

    @Test
    fun interpolateExtrapolates() {
        val ins = floatArrayOf(0f, 100f)
        val outs = floatArrayOf(0f, 1f)
        assertEquals(1f, znInterpolate(150f, ins, outs, 0), 0f)
        assertEquals(1.5f, znInterpolate(150f, ins, outs, 1), 1e-6f)
        assertEquals(150f, znInterpolate(150f, ins, outs, 2), 0f)
        assertEquals(5f, znInterpolate(75f, floatArrayOf(0f, 50f, 100f), floatArrayOf(0f, 10f, 0f), 0), 0f)
    }

    @Test
    fun rubberBandGrowsSlowerThanTheFinger() {
        val a = ZnGesture.rubber(50f, 200f)
        val b = ZnGesture.rubber(500f, 200f)
        assertTrue(a in 0f..50f)
        assertTrue(b < 200f && b > a)
    }

    @Test
    fun decelerationMatchesReanimated() {
        // withDecay's 0.998 per ms: after 1 s the speed is 0.998^1000 of the start.
        val f = znFriction(0.998)
        val kept = kotlin.math.exp(-4.2 * f)
        assertEquals(Math.pow(0.998, 1000.0), kept, 1e-6)
    }

    @Test
    fun aFingerLiftedAfterAPauseHasNoSpeed() {
        // A67: PanRec gives no speed when the lift comes more than 40 ms after the last move (a finger held still).
        // The lift is not a tracker sample: its movement is in the element's old place, so a quick flick pointed
        // backward (seen on the emulator 2026-11-28).
        assertTrue(znPanLiftIsStill(liftAt = 1350L, lastMoveAt = 1050L)) // held 300 ms
        assertTrue(znPanLiftIsStill(liftAt = 1091L, lastMoveAt = 1050L))
        assertFalse(znPanLiftIsStill(liftAt = 1090L, lastMoveAt = 1050L))
        assertFalse(znPanLiftIsStill(liftAt = 1058L, lastMoveAt = 1050L)) // a flick: lifted right after the moves
        assertFalse(znPanLiftIsStill(liftAt = 0L, lastMoveAt = 1050L)) // no lift seen (a cancel from JS)
        assertFalse(znPanLiftIsStill(liftAt = 1350L, lastMoveAt = 0L)) // no move after the start
    }

    @Test
    fun aSystemCancelIsToldFromARealLift() {
        // A125: when the system cancels a touch, Compose makes up an event with every finger up, already consumed, at
        // the last event's time and place. The gesture loop ends the pan as cancelled for it (no speed, no anchor).
        fun change(id: Long, t: Long, x: Float, pressed: Boolean, prevT: Long, prevX: Float, prevPressed: Boolean, consumed: Boolean) =
            androidx.compose.ui.input.pointer.PointerInputChange(
                androidx.compose.ui.input.pointer.PointerId(id), t, androidx.compose.ui.geometry.Offset(x, 0f), pressed,
                prevT, androidx.compose.ui.geometry.Offset(prevX, 0f), prevPressed, consumed,
            )
        // The made-up cancel: up, consumed, same time and place as before.
        assertTrue(znIsSystemCancel(listOf(change(1, 1050, 30f, false, 1050, 30f, true, true))))
        // Two fingers, both cancelled.
        assertTrue(znIsSystemCancel(listOf(change(1, 1050, 30f, false, 1050, 30f, true, true), change(2, 1050, 90f, false, 1050, 90f, true, true))))
        // A real lift comes later than the last move.
        assertFalse(znIsSystemCancel(listOf(change(1, 1058, 30f, false, 1050, 30f, true, true))))
        // A real lift that a child did not consume.
        assertFalse(znIsSystemCancel(listOf(change(1, 1050, 30f, false, 1050, 30f, true, false))))
        // A real lift with a last move in it.
        assertFalse(znIsSystemCancel(listOf(change(1, 1050, 34f, false, 1050, 30f, true, true))))
        // A finger that was already up is not looked at; a finger still down means it is no cancel.
        assertTrue(znIsSystemCancel(listOf(change(1, 1050, 30f, false, 1050, 30f, true, true), change(2, 1050, 90f, false, 1040, 90f, false, false))))
        assertFalse(znIsSystemCancel(listOf(change(1, 1050, 30f, false, 1050, 30f, true, true), change(2, 1050, 90f, true, 1050, 90f, true, true))))
        // A move, or nothing that was down (the first down): no.
        assertFalse(znIsSystemCancel(listOf(change(1, 1066, 40f, true, 1050, 30f, true, false))))
        assertFalse(znIsSystemCancel(listOf(change(1, 1000, 30f, true, 1000, 30f, false, false))))
        assertFalse(znIsSystemCancel(emptyList()))
    }

    private fun pan(o: String): ZnGesture = ZnGesture.make(800, JSONObject(o)).also { it.site.update(80f, 60f, 400f, 800f) }

    @Test
    fun oneAxisReleasePicksTheAnchorByFlickOrDistance() {
        val g = pan("""{"kind":"pan","axis":"x","values":{"x":801,"y":802},
            "anchors":[{"id":"start","x":0},{"id":"paid","x":"100%"}],"release":{"threshold":{"velocity":400,"distance":40}}}""")
        val d = Density(2f)
        // A fast flick right from near the start: the next anchor its way (100% = 400 - 80 = 320).
        val flick = g.chooseTarget(30f, 0f, 900f, 0f, 0f, 0f, d)!!
        assertEquals("paid", flick.id)
        assertEquals(320f, flick.x!!, 0f)
        // Slow, past half: the nearest.
        assertEquals("paid", g.chooseTarget(200f, 0f, 50f, 0f, 0f, 0f, d)!!.id)
        // Slow, moved less than threshold.distance: back to where it started.
        assertEquals("start", g.chooseTarget(30f, 0f, 0f, 0f, 0f, 0f, d)!!.id)
        // A flick left from the end goes back to the start.
        assertEquals("start", g.chooseTarget(300f, 0f, -900f, 0f, 320f, 0f, d)!!.id)
    }

    @Test
    fun twoAxisReleasePicksTheNearestCornerAndMagnetsWin() {
        val g = pan("""{"kind":"pan","axis":"xy","values":{"x":811,"y":812},
            "anchors":[{"id":"tl","x":0,"y":0},{"id":"br","x":"100%","y":"100%"}],
            "magnets":[{"id":"bin","x":200,"y":700,"radius":60}]}""")
        val d = Density(2f)
        assertEquals("tl", g.chooseTarget(40f, 60f, 0f, 0f, 0f, 0f, d)!!.id)
        val br = g.chooseTarget(300f, 600f, 0f, 0f, 0f, 0f, d)!!
        assertEquals("br", br.id)
        assertEquals(740f, br.y!!, 0f) // 800 - 60
        assertEquals("bin", g.chooseTarget(210f, 690f, 0f, 0f, 0f, 0f, d)!!.id)
    }

    @Test
    fun noAnchorsMeansNoTarget() {
        val g = pan("""{"kind":"pan","axis":"xy","values":{"x":821,"y":822}}""")
        assertNull(g.chooseTarget(10f, 10f, 0f, 0f, 0f, 0f, Density(2f)))
    }

    @Test
    fun progressFollowsTheBoundsOfItsAxis() {
        val g = pan("""{"kind":"pan","axis":"x","values":{"x":831,"y":832,"progress":833},"bounds":{"x":[0,"100%"]}}""")
        g.x!!.value = 160f
        assertEquals(0.5f, ZnMotion.find(833)!!.read(null), 1e-6f)
    }

    @Test
    fun specsResolveAgainstTheSite() {
        val s = ZnSpec.parse("50%")!!
        assertEquals(160f, s.resolve(80f, 400f, null), 0f)
        assertEquals(40f, ZnSpec.parse("50%self")!!.resolve(80f, 400f, null), 0f)
        assertEquals(200f, ZnSpec.parse("50%parent")!!.resolve(80f, 400f, null), 0f)
        assertThrows(ZnInvalidArgs::class.java) { ZnSpec.parse("50px") }
    }

    @Test
    fun numberFormatGroupsTheIndianWayByDefault() {
        val f = ZnNumberFormat.parse("""{"p":"₹"}""")
        assertEquals("₹0", f.format(0f))
        assertEquals("₹999", f.format(999f))
        assertEquals("₹1,000", f.format(1000f))
        assertEquals("₹12,34,567", f.format(1234567f))
        assertEquals("₹3", f.format(2.5f)) // half away from zero, not to even
        assertEquals("-₹3", f.format(-2.5f)) // the minus before the prefix
        assertEquals("₹0", f.format(-0.4f)) // no "-₹0"
        assertEquals("₹0", f.format(Float.NaN))
    }

    @Test
    fun numberFormatDecimalsGroupingAndSuffix() {
        assertEquals("1,234,567.50", ZnNumberFormat.parse("""{"d":2,"g":"standard"}""").format(1234567.5f))
        assertEquals("1234.5 km", ZnNumberFormat.parse("""{"d":1,"g":"none","s":" km"}""").format(1234.46f))
        assertEquals("0.05", ZnNumberFormat.parse("""{"d":2}""").format(0.05f))
        assertEquals("7", ZnNumberFormat.parse("not json").format(7.2f))
    }

    @Test
    fun aPluginDriverRunsAsAnAnimation() {
        ZnMotionApi.registerDriver("test.line") { from, to, _, p ->
            val ms = p.optLong("ms", 100L)
            object : ZnMotionApi.Driver {
                override val durationNanos = ms * 1_000_000L
                override fun value(timeNanos: Long) = from + (to - from) * timeNanos / durationNanos.toFloat()
                override fun velocity(timeNanos: Long) = (to - from) * 1e9f / durationNanos
            }
        }
        val spec = ZnTimingSpec.parse(JSONObject("""{"d":"test.line","p":{"ms":200}}"""))
        val a = spec.animation(0f, 10f, 0f)
        assertEquals(5f, a.getValueFromNanos(100_000_000L), 1e-4f)
        assertEquals(10f, a.getValueFromNanos(300_000_000L), 0f)
        assertThrows(ZnInvalidArgs::class.java) { ZnTimingSpec.parse(JSONObject("""{"d":"no.such"}""")) }
    }

    @Test
    fun requireToFailWaitsThenFailsOrGoes() {
        val other = ZnGesture.make(870, JSONObject("""{"kind":"tap"}"""))
        val g = ZnGesture.make(871, JSONObject("""{"kind":"pan","fails":[870]}"""))
        val all = ZnGestures::class.java.getDeclaredField("all").apply { isAccessible = true }.get(ZnGestures) as HashMap<Int, ZnGesture>
        all[870] = other
        try {
            other.live = -1
            assertEquals(true, g.externalOk())
            other.live = 0 // possible: wait
            assertNull(g.externalOk())
            other.live = 1 // active: this fails
            assertEquals(false, g.externalOk())
            other.live = 2 // failed: this may go
            assertEquals(true, g.externalOk())
        } finally {
            all.remove(870)
        }
    }

    @Test
    fun dropZonesUseTheElementBoxesInTheWindow() {
        val e = ZnMotion.putElement(880, mapOf("x" to 881, "y" to 882, "width" to 883, "height" to 884))
        e.value("x")!!.value = 100f
        e.value("y")!!.value = 200f
        e.value("width")!!.value = 50f
        e.value("height")!!.value = 40f
        val g = ZnGesture.make(885, JSONObject("""{"kind":"pan","zones":[880]}"""))
        assertEquals(0, g.zoneAt(120f, 220f))
        assertEquals(-1, g.zoneAt(99f, 220f))
        assertEquals(-1, g.zoneAt(120f, 241f))
    }

    /**
     * A node whose only registry 24 prop is `sharedTag` must still build its modifier chain per instance: the static
     * chain has no shared element, so the photo never moved between screens (phone, 2026-11-09).
     */
    @Test
    fun sharedTagAloneMakesTheChainDynamic() {
        fun spec(props: Map<Int, Any?>, slotProps: List<Int> = emptyList()) = ZnTemplate(RawTemplate(
            component = intArrayOf(Registry.Component.IMAGE),
            parent = intArrayOf(-1),
            props = arrayOf(props),
            slots = slotProps.map { SlotDef(0, it, null) },
            events = emptyList(),
        )).nodes[0]
        assertTrue(spec(mapOf(Registry.Prop.SHARED_TAG to "store-chai")).hasDynamicChain)
        assertTrue(spec(emptyMap(), listOf(Registry.Prop.SHARED_TAG)).hasDynamicChain)
        assertTrue(!spec(emptyMap()).hasDynamicChain)
    }

    /**
     * JS drops a screen's values when it pops, while the screen is still drawn for its exit: its bindings and texts keep
     * the last value instead of jumping to 0 / going blank (a page dragged down sprang back to full size, 2026-11-09).
     */
    @Test
    fun aDisposedValueStaysAtItsLastValueForWhatStillDrawsIt() {
        val v = ZnMotion.putValue(941, 0f)
        v.value = 42f
        val ref = "\u0000m941"
        val text = "\u0000f941|{\"d\":0}"
        assertEquals(42f, ZnMotion.ref(ref)!!.read(null), 0f)
        assertEquals("42", ZnMotion.text(text))
        ZnMotion.dispose(941)
        assertNull(ZnMotion.find(941))
        assertEquals(42f, ZnMotion.ref(ref)!!.read(null), 0f)
        assertEquals("42", ZnMotion.text(text))
        // A new value under the same id (a dev reload) is the one read.
        ZnMotion.putValue(941, 7f)
        assertEquals(7f, ZnMotion.ref(ref)!!.read(null), 0f)
        assertEquals("7", ZnMotion.text(text))
        ZnMotion.dispose(941)
    }

    /**
     * A reload (dev reload, in-place OTA) drops every watch, the window values' too (A33): the new JS starts its window
     * values at 0 and watches them again, so a watch left from the old JS must not stop it getting the value now.
     */
    @Test
    fun aResetDropsEveryWatchTheWindowValuesToo() {
        @Suppress("UNCHECKED_CAST")
        val watching = ZnMotion::class.java.getDeclaredField("watching").apply { isAccessible = true }.get(ZnMotion) as HashMap<Int, kotlinx.coroutines.Job>
        val width = kotlinx.coroutines.Job()
        val mine = kotlinx.coroutines.Job()
        watching[ZnMotion.ENV_WIDTH] = width
        watching[951] = mine
        try {
            ZnMotion.reset()
            assertTrue(watching.isEmpty())
            assertTrue(width.isCancelled)
            assertTrue(mine.isCancelled)
        } finally {
            watching.clear()
        }
    }

    /** `v.sequence([], { repeat: "forever" })` is done at once (A34): before, the loop never waited and froze the main thread. */
    @Test(timeout = 5_000)
    fun anEmptySequenceFinishesAtOnce() {
        val answers = ArrayList<Any?>()
        val c = object : ZnCall {
            override val args = JSONObject("""{"id":961,"steps":[],"repeat":-1}""")
            override val bytes: ByteArray? = null
            override val isCancelled = false
            override fun resolve(value: Any?) { answers.add(value) }
            override fun resolveBytes(value: Any?, bytes: ByteArray) {}
            override fun reject(code: String, message: String) { answers.add("$code: $message") }
            override fun onCancel(block: () -> Unit) {}
        }
        ZnMotion.putValue(961, 3f)
        try {
            ZnMotion::class.java.getDeclaredMethod("animate", ZnCall::class.java).apply { isAccessible = true }.invoke(ZnMotion, c)
            assertEquals(1, answers.size)
            assertEquals(true, (answers[0] as JSONObject).getBoolean("finished"))
            assertEquals(3f, ZnMotion.value(961).value, 0f)
        } finally {
            ZnMotion.dispose(961)
        }
    }

    /**
     * A motion corner whose slot is null falls back (A44), as on iOS and in the static path (ZnRenderer dynamicShape):
     * the corner's written value, else borderRadius's value. Before, it read 0 (a square corner).
     */
    @Test
    fun aNullMotionCornerFallsBackToTheWrittenCornerThenBorderRadius() {
        fun topStart(staticCorner: Double?): Float {
            val props = if (staticCorner == null) emptyMap() else mapOf<Int, Any?>(Registry.Prop.BORDER_TOP_LEFT_RADIUS to staticCorner)
            val s = ZnTemplate(RawTemplate(
                component = intArrayOf(Registry.Component.BOX),
                parent = intArrayOf(-1),
                props = arrayOf(props),
                slots = listOf(SlotDef(0, Registry.Prop.BORDER_RADIUS, null), SlotDef(0, Registry.Prop.BORDER_TOP_LEFT_RADIUS, null)),
                events = emptyList(),
            )).nodes[0]
            val inst = ZnInstance(1, templateId = 0, parent = 0, anchor = 0)
            inst.slot(s.borderRadiusSlot).value = "\u0000m971"
            inst.slot(s.borderTopStartRadiusSlot).value = null
            val shape = znMotionShape(s, inst)!!.now() as androidx.compose.foundation.shape.RoundedCornerShape
            return shape.topStart.toPx(androidx.compose.ui.geometry.Size(100f, 100f), Density(1f))
        }
        ZnMotion.putValue(971, 12f)
        try {
            assertEquals(12f, topStart(null), 0f)
            assertEquals(5f, topStart(5.0), 0f)
        } finally {
            ZnMotion.dispose(971)
        }
    }

    /**
     * useTilt's last user going (or a reload) forgets the lean and lets go of the activity (A78): the next user starts
     * from flat, as on iOS, and the lifecycle observer doesn't stay on an old activity.
     */
    @Test
    fun theLastTiltUserGoingForgetsTheLeanAndTheActivity() {
        fun field(name: String) = ZnTilt::class.java.getDeclaredField(name).apply { isAccessible = true }
        val removed = ArrayList<androidx.lifecycle.LifecycleObserver>()
        val owner = object : androidx.lifecycle.LifecycleOwner {
            override val lifecycle = object : androidx.lifecycle.Lifecycle() {
                override val currentState = State.RESUMED
                override fun addObserver(observer: androidx.lifecycle.LifecycleObserver) {}
                override fun removeObserver(observer: androidx.lifecycle.LifecycleObserver) { removed.add(observer) }
            }
        }
        for (end in listOf<() -> Unit>({ ZnTilt.remove(981) }, { ZnTilt.reset() })) {
            removed.clear()
            ZnTilt.add(981, ZnValue(982, 0f), ZnValue(983, 0f))
            field("sx").setFloat(ZnTilt, 0.6f)
            field("sy").setFloat(ZnTilt, -0.4f)
            field("observing").set(ZnTilt, owner)
            end()
            assertEquals(0f, field("sx").getFloat(ZnTilt), 0f)
            assertEquals(0f, field("sy").getFloat(ZnTilt), 0f)
            assertNull(field("observing").get(ZnTilt))
            assertEquals(1, removed.size)
        }
    }

    /**
     * A119: a new Activity (a rotation) is watched while useTilt has users, so its onResume starts the sensor again;
     * the destroyed one is let go. With no users (an app without useTilt) nothing is watched.
     */
    @Test
    fun theTiltFollowsANewActivityAndLetsGoOfTheOld() {
        fun field(name: String) = ZnTilt::class.java.getDeclaredField(name).apply { isAccessible = true }
        class Owner : androidx.lifecycle.LifecycleOwner {
            val added = ArrayList<androidx.lifecycle.LifecycleObserver>()
            val removed = ArrayList<androidx.lifecycle.LifecycleObserver>()
            override val lifecycle = object : androidx.lifecycle.Lifecycle() {
                override val currentState = State.CREATED
                override fun addObserver(observer: androidx.lifecycle.LifecycleObserver) { added.add(observer) }
                override fun removeObserver(observer: androidx.lifecycle.LifecycleObserver) { removed.add(observer) }
            }
        }
        try {
            // No users: nothing is watched or let go.
            val idle = Owner()
            ZnTilt.onActivity(idle)
            ZnTilt.forget(idle)
            assertTrue(idle.added.isEmpty() && idle.removed.isEmpty())
            assertNull(field("observing").get(ZnTilt))

            val old = Owner()
            ZnTilt.add(985, ZnValue(986, 0f), ZnValue(987, 0f))
            ZnTilt.onActivity(old)
            assertEquals(1, old.added.size)
            ZnTilt.onActivity(old)
            assertEquals("the same one is not watched twice", 1, old.added.size)
            // The rotation: the old one is destroyed, then the new one attaches.
            ZnTilt.forget(old)
            assertEquals(1, old.removed.size)
            assertNull(field("observing").get(ZnTilt))
            val new = Owner()
            ZnTilt.forget(new)
            assertTrue("not watched: nothing to let go", new.removed.isEmpty())
            ZnTilt.onActivity(new)
            assertEquals(1, new.added.size)
            assertTrue(field("observing").get(ZnTilt) === new)
            // A new one while the old is still alive moves the watch.
            val third = Owner()
            ZnTilt.onActivity(third)
            assertEquals(1, new.removed.size)
            assertEquals(1, third.added.size)
        } finally {
            ZnTilt.reset()
        }
    }

    /**
     * useTilt in landscape (A77): the same reference as iOS (ios/tests/motion/main.swift tiltReference, from Android's
     * AccelerometerPlay sample): sensor (v0, v1) gives upright (-v0, v1), ROTATION_90 (v1, v0), 180 (v0, -v1),
     * 270 (-v1, -v0). Before the fix both landscape turns were the opposite.
     */
    @Test
    fun theTiltTurnsWithTheScreenAsOnIos() {
        fun reference(v0: Float, v1: Float, rotation: Int): Pair<Float, Float> = when (rotation) {
            android.view.Surface.ROTATION_90 -> v1 to v0
            android.view.Surface.ROTATION_180 -> v0 to -v1
            android.view.Surface.ROTATION_270 -> -v1 to -v0
            else -> -v0 to v1
        }
        val turns = listOf(android.view.Surface.ROTATION_0, android.view.Surface.ROTATION_90, android.view.Surface.ROTATION_180, android.view.Surface.ROTATION_270)
        for (r in turns) {
            for ((v0, v1) in listOf(0.6f to 0f, 0f to 0.6f, 0.3f to -0.5f)) {
                val want = reference(v0, v1, r)
                val got = ZnTilt.lean(v0, v1, r)
                assertEquals("x, rotation $r, sensor ($v0, $v1)", want.first, got.first, 1e-6f)
                assertEquals("y, rotation $r, sensor ($v0, $v1)", want.second, got.second, 1e-6f)
            }
        }
        assertEquals(-0.3f, ZnTilt.lean(0.3f, 0.5f, null).first, 1e-6f)
        assertEquals(0.5f, ZnTilt.lean(0.3f, 0.5f, null).second, 1e-6f)
    }

    /** A plugin Handle's second onDispose adds to the first (A79), as on iOS: both run once when JS drops the value. */
    @Test
    fun everyOnDisposeOfAHandleRunsOnce() {
        val h = ZnMotionApi.value(991)
        var first = 0
        var second = 0
        h.onDispose { first++ }
        ZnMotionApi.value(991).onDispose { second++ }
        ZnMotion.dispose(991)
        assertEquals(1, first)
        assertEquals(1, second)
    }

    @Test
    fun aRawMotionValueInATextShowsNothing() {
        // A46: a motion value put in a <Text> without format is "\u0000m<id>": shown as "", as on iOS, not as control
        // characters. A formatted one ("\u0000f...") and plain strings are as before.
        ZnMotion.putValue(942, 42f)
        assertEquals("", display("\u0000m942"))
        assertEquals("42", display("\u0000f942|{\"d\":0}"))
        assertEquals("hello", display("hello"))
        assertEquals("3", display(3.0))
        assertEquals("", display(null))
        ZnMotion.dispose(942)
    }

    /** One Box node with only [prop] bound to slot 0. */
    private fun slotSpec(prop: Int): ZnNodeSpec = ZnTemplate(RawTemplate(
        component = intArrayOf(Registry.Component.BOX),
        parent = intArrayOf(-1),
        props = arrayOf(emptyMap()),
        slots = listOf(SlotDef(0, prop, null)),
        events = emptyList(),
    )).nodes[0]

    @Test
    fun everyLayerSlotCanAskForTheNodesSize() {
        // A45: a formula reading `self` / `parent` in any of these layer slots gets the node's size (siteSlots). The
        // cameraDistance slot was left out, so `cameraDistance: derive(() => self.width / 20)` alone read 0.
        for (prop in intArrayOf(Registry.Prop.OPACITY, Registry.Prop.SCALE, Registry.Prop.SCALE_X, Registry.Prop.SCALE_Y,
            Registry.Prop.ROTATE, Registry.Prop.TRANSLATE_X, Registry.Prop.TRANSLATE_Y, Registry.Prop.ROTATE_X,
            Registry.Prop.ROTATE_Y, Registry.Prop.CAMERA_DISTANCE, Registry.Prop.BLUR_RADIUS)) {
            assertTrue("prop $prop", 0 in slotSpec(prop).siteSlots())
        }
    }
}
