package dev.zeronative.plugins.firebase.perf

import java.io.IOException
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.asResponseBody
import okio.Buffer
import okio.ForwardingSource
import okio.Source
import okio.buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** The network trace's body wrapper (A73): the metric stops once, after the body, with the bytes read. */
class MeteredBodyTest {
    private val done = mutableListOf<Long>()

    private fun bytes(n: Int) = Buffer().write(ByteArray(n) { 1 })

    @Test fun `the end of the body stops once with the bytes read`() {
        val body = MeteredBody(bytes(20_000).asResponseBody("application/json".toMediaType(), 20_000)) { done += it }
        assertEquals(20_000L, body.contentLength())
        assertEquals("application/json", body.contentType().toString())
        assertTrue(done.isEmpty()) // nothing before the body is read
        assertEquals(20_000, body.bytes().size) // bytes() reads to the end and closes
        assertEquals(listOf(20_000L), done)
    }

    @Test fun `a close before the end stops once with what was read`() {
        val body = MeteredBody(bytes(20_000).asResponseBody(null, -1)) { done += it }
        val sink = Buffer()
        body.source().read(sink, 100)
        body.close()
        body.close()
        // The count is what came from the network: the buffered source reads ahead one segment, not only 100 bytes.
        assertEquals(1, done.size)
        assertTrue(done[0] in 100L..8192L)
    }

    @Test fun `a close with nothing read stops once`() {
        val body = MeteredBody(bytes(10).asResponseBody(null, 10)) { done += it }
        body.close()
        assertEquals(listOf(0L), done)
    }

    @Test fun `a failed read stops once and the error goes on`() {
        var left = 2
        val failing: Source = object : ForwardingSource(bytes(50_000)) {
            override fun read(sink: Buffer, byteCount: Long): Long {
                if (left-- == 0) throw IOException("reset")
                return super.read(sink, minOf(byteCount, 1000))
            }
        }
        val body = MeteredBody(failing.buffer().asResponseBody(null, -1)) { done += it }
        try {
            body.bytes()
            fail("expected the read to fail")
        } catch (e: IOException) {
            assertEquals("reset", e.message)
        }
        body.close()
        assertEquals(listOf(2000L), done)
    }
}
