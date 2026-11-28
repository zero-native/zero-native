package dev.zeronative.plugins.firebase.perf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OpenTracesTest {
    private class Fake(val name: String) { var stopped = false }

    @Test fun `a reused id drops the trace it replaces without stopping it, as iOS`() {
        val traces = OpenTraces<Fake>(64)
        val first = Fake("a")
        val second = Fake("b")
        assertTrue(traces.start("t1") { first })
        assertTrue(traces.start("t1") { second }) // JS ids start again at t1 after an in-place reload
        assertFalse(first.stopped) // stopping it would send a trace that spans the reload
        assertEquals(second, traces["t1"])
        assertEquals(1, traces.size)
    }

    @Test fun `removed trace ids are gone`() {
        val traces = OpenTraces<Fake>(64)
        val first = Fake("a")
        assertTrue(traces.start("t0") { first })
        assertEquals(first, traces.remove("t0"))
        assertNull(traces["t0"])
        val second = Fake("b")
        assertTrue(traces.start("t0") { second })
        assertEquals(second, traces["t0"])
        assertEquals(1, traces.size)
    }

    @Test fun `no more than the limit are open, and a refused start makes no trace`() {
        val traces = OpenTraces<Fake>(2)
        assertTrue(traces.start("t0") { Fake("a") })
        assertTrue(traces.start("t1") { Fake("b") })
        var made = false
        assertFalse(traces.start("t2") { made = true; Fake("c") })
        assertFalse(made)
        assertNull(traces["t2"])
        traces.remove("t0")?.let { it.stopped = true }
        assertTrue(traces.start("t2") { Fake("c") })
        assertEquals(2, traces.size)
    }

    @Test fun `starts from many threads never go past the limit`() {
        val traces = OpenTraces<Fake>(64)
        val threads = (0 until 8).map { n ->
            Thread { repeat(50) { i -> traces.start("t$n-$i") { Fake("x") } } }
        }
        threads.forEach { it.start() }
        threads.forEach { it.join() }
        assertEquals(64, traces.size)
    }
}
