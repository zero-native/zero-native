package dev.zeronative.plugins.firebase.perf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class OpenTracesTest {
    private class Fake(val name: String) { var stopped = false }

    @Test fun `a reused id stops the trace it replaces`() {
        val traces = OpenTraces<Fake>(64) { it.stopped = true }
        val first = Fake("a")
        val second = Fake("b")
        assertTrue(traces.start("t0") { first })
        assertTrue(traces.start("t0") { second }) // JS ids start again at t0 after a reload
        assertTrue(first.stopped)
        assertFalse(second.stopped)
        assertEquals(second, traces["t0"])
        assertEquals(1, traces.size)
    }

    @Test fun `no more than the limit are open, and a refused start makes no trace`() {
        val traces = OpenTraces<Fake>(2) { it.stopped = true }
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
        val traces = OpenTraces<Fake>(64) { it.stopped = true }
        val threads = (0 until 8).map { n ->
            Thread { repeat(50) { i -> traces.start("t$n-$i") { Fake("x") } } }
        }
        threads.forEach { it.start() }
        threads.forEach { it.join() }
        assertEquals(64, traces.size)
    }
}
