package dev.zeronative.runtime

import java.io.EOFException
import java.io.IOException
import java.io.InterruptedIOException
import java.net.ConnectException
import java.net.ProtocolException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.net.UnknownServiceException
import javax.net.ssl.SSLHandshakeException
import javax.net.ssl.SSLPeerUnverifiedException
import okhttp3.Call
import okhttp3.Callback
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.BufferedSink
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** The error codes JS gets (FetchErrorCode in packages/core/src/fetch.ts). */
class ZnFetchTest {
    private fun code(e: IOException, online: Boolean = true) = ZnFetch.errorCode(e, online)

    @Test
    fun timeouts() {
        assertEquals("timeout", code(SocketTimeoutException("connect timed out")))
        assertEquals("timeout", code(InterruptedIOException("timeout"))) // OkHttp's call timeout
        // Another interruption is not a timeout.
        assertEquals("connection_lost", code(InterruptedIOException("interrupted")))
    }

    @Test
    fun offlineIsToldApartFromDnsAndConnect() {
        assertEquals("dns", code(UnknownHostException("Unable to resolve host"), online = true))
        assertEquals("offline", code(UnknownHostException("Unable to resolve host"), online = false))
        assertEquals("connect", code(ConnectException("Failed to connect"), online = true))
        assertEquals("offline", code(ConnectException("Failed to connect"), online = false))
    }

    @Test
    fun tlsCleartextRedirectsAndCutBodies() {
        assertEquals("tls", code(SSLHandshakeException("Chain validation failed")))
        assertEquals("tls", code(SSLPeerUnverifiedException("Hostname not verified")))
        assertEquals(
            "cleartext_blocked",
            code(UnknownServiceException("CLEARTEXT communication to example.com not permitted by network security policy")),
        )
        assertEquals("too_many_redirects", code(ProtocolException("Too many follow-up requests: 21")))
        assertEquals("connection_lost", code(EOFException("\\n not found: limit=0")))
        assertEquals("connection_lost", code(ProtocolException("unexpected end of stream")))
    }

    // ---- Plugin interceptors (ZnFetch.addInterceptor) ----

    /** A client whose last interceptor answers 200 with no network, counting how often the request got that far. */
    private fun clientWith(plugin: Interceptor, sent: IntArray): OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(ZnFetch.PluginInterceptor(plugin) { _, _ -> })
        .addInterceptor { chain ->
            sent[0]++
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body("ok".toResponseBody()).build()
        }
        .build()

    private val request = Request.Builder().url("https://example.test/pay").build()

    @Test
    fun aPluginThatWorksChangesNothing() {
        val sent = IntArray(1)
        val response = clientWith({ chain -> chain.proceed(chain.request()) }, sent).newCall(request).execute()
        assertEquals(200, response.code)
        assertEquals(1, sent[0])
    }

    @Test
    fun aPluginThatThrowsFailsTheCallInsteadOfCrashing() {
        val sent = IntArray(1)
        val before = clientWith({ throw IllegalStateException("bug before proceed") }, sent)
        val e1 = assertThrows(IOException::class.java) { before.newCall(request).execute() }
        assertEquals("connection_lost", code(e1))
        assertEquals(0, sent[0])

        // A bug after the request went out: the call fails, and the request is not sent a second time.
        val after = clientWith({ chain -> chain.proceed(chain.request()); throw NullPointerException("bug after") }, sent)
        val e2 = assertThrows(IOException::class.java) { after.newCall(request).execute() }
        assertTrue(e2.message!!.contains("a plugin's interceptor failed"))
        assertEquals(1, sent[0])
    }

    @Test
    fun aPluginsIoErrorStaysAsItIs() {
        val sent = IntArray(1)
        val client = clientWith({ throw SocketTimeoutException("plugin timeout") }, sent)
        val e = assertThrows(IOException::class.java) { client.newCall(request).execute() }
        assertEquals("timeout", code(e))
    }

    // ---- A FormData file part that can't be opened (ZnFetch.UnreadablePart, A36) ----

    @Test
    fun anUnreadableFilePartFailsBeforeConnectingAsInvalidRequest() {
        // What UriBody does for a missing file: contentLength throws UnreadablePart, and writeTo would fail too.
        var lengthAsked = 0
        var written = 0
        val part = object : okhttp3.RequestBody() {
            override fun contentType(): MediaType? = null
            override fun contentLength(): Long {
                lengthAsked++
                throw ZnFetch.UnreadablePart("form part \"f\": can't read file:///no/such/file.jpg (ENOENT)")
            }
            override fun writeTo(sink: BufferedSink) {
                written++
            }
        }
        val form = MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("f", "a.jpg", part).build()
        val body = ZnFetch.CountingRequestBody(ZnFetch.Guarded(form, oneShot = true), onProgress = { _, _ -> })
        // Port 1 on this machine has no server: a call that got as far as connecting would fail as "connect".
        val post = Request.Builder().url("http://127.0.0.1:1/upload").post(body).build()
        val e = assertThrows(IOException::class.java) { OkHttpClient().newCall(post).execute() }
        assertTrue(e is ZnFetch.UnreadablePart)
        assertEquals("invalid_request", code(e))
        assertEquals("invalid_request", code(e, online = false))
        assertEquals(1, lengthAsked) // not retried
        assertEquals(0, written)
    }

    // ---- Upload and Download Progress (ZnFetch.CountingRequestBody, ProgressThrottler) ----

    @Test
    fun countingBodyCountsBytesAndMatchesLength() {
        val payload = "Hello, zero-native upload progress!".toByteArray()
        val inner = payload.toRequestBody(null)
        val progressReports = mutableListOf<Pair<Long, Long>>()
        var doneCalled = false

        val counting = ZnFetch.CountingRequestBody(
            inner = inner,
            onProgress = { loaded, total -> progressReports += (loaded to total) },
            onDone = { _, _ -> doneCalled = true },
        )

        assertEquals(payload.size.toLong(), counting.contentLength())
        val sink = okio.Buffer()
        counting.writeTo(sink)

        assertTrue(doneCalled)
        assertEquals(payload.size.toLong(), sink.size)
        assertTrue(progressReports.isNotEmpty())
        assertEquals(payload.size.toLong(), progressReports.last().first)
        assertEquals(payload.size.toLong(), progressReports.last().second)
    }

    @Test
    fun countingBodyPreservesOneShot() {
        val oneShotInner = object : okhttp3.RequestBody() {
            override fun contentType() = null
            override fun contentLength() = 10L
            override fun isOneShot() = true
            override fun writeTo(sink: okio.BufferedSink) {
                sink.write(ByteArray(10))
            }
        }
        val counting = ZnFetch.CountingRequestBody(oneShotInner, onProgress = { _, _ -> })
        assertTrue("counting body must preserve oneShot", counting.isOneShot())
    }

    @Test
    fun progressThrottlerThrottlesAndEmitsFinal() {
        var clockTime = 1000L
        val emitted = mutableListOf<Pair<Long, Long>>()
        val throttler = ZnFetch.ProgressThrottler(
            minIntervalMs = 100L,
            clock = { clockTime },
            onEmit = { loaded, total -> emitted += (loaded to total) },
        )

        // First event at t=1000 -> emitted
        throttler.update(10L, 100L)
        assertEquals(1, emitted.size)
        assertEquals(10L to 100L, emitted[0])

        // Event at t=1050 (< 100ms interval) -> throttled
        clockTime = 1050L
        throttler.update(30L, 100L)
        assertEquals(1, emitted.size)

        // Event at t=1110 (>= 100ms interval) -> emitted
        clockTime = 1110L
        throttler.update(60L, 100L)
        assertEquals(2, emitted.size)
        assertEquals(60L to 100L, emitted[1])

        // Finish call -> always emits the final state if changed
        throttler.finish(100L, 100L)
        assertEquals(3, emitted.size)
        assertEquals(100L to 100L, emitted[2])

        // Calling finish again with same loaded does not duplicate
        throttler.finish(100L, 100L)
        assertEquals(3, emitted.size)
    }

    /** A body that doesn't know its size (like a content:// file whose length can't be read), written in 3 pieces. */
    private class UnknownLengthBody(private val pieces: List<ByteArray>) : okhttp3.RequestBody() {
        override fun contentType() = null
        override fun contentLength() = -1L
        override fun writeTo(sink: okio.BufferedSink) {
            for (p in pieces) {
                sink.write(p)
                sink.emit() // hand each piece on, like a streamed file
            }
        }
    }

    @Test
    fun uploadProgressWithUnknownLengthEndsWithTheRealByteCount() {
        val pieces = listOf(ByteArray(8192) { 1 }, ByteArray(8192) { 2 }, ByteArray(100) { 3 })
        val emitted = mutableListOf<Pair<Long, Long>>()
        val throttler = ZnFetch.ProgressThrottler(minIntervalMs = 100L, clock = { 1000L }) { loaded, total ->
            emitted += (loaded to total)
        }
        // The real path: a POST body is a one-shot Guarded body, then wrapped for progress (ZnFetch.requestBody).
        val body = ZnFetch.uploadProgressBody(ZnFetch.Guarded(UnknownLengthBody(pieces), oneShot = true), throttler)
        assertTrue("progress must keep the one-shot guard (no silent POST retry)", body.isOneShot())
        assertEquals(-1L, body.contentLength())

        val sink = okio.Buffer()
        body.writeTo(sink)

        assertEquals(16484L, sink.size)
        assertTrue(emitted.isNotEmpty())
        // Before the fix the last event was (-1, -1).
        assertEquals(16484L to -1L, emitted.last())
        assertTrue(emitted.all { it.second == -1L })
    }

    @Test
    fun uploadProgressWithKnownLengthEndsWithLoadedEqualToTotal() {
        val payload = ByteArray(20_000) { 7 }
        val emitted = mutableListOf<Pair<Long, Long>>()
        val throttler = ZnFetch.ProgressThrottler(minIntervalMs = 100L, clock = { 1000L }) { loaded, total ->
            emitted += (loaded to total)
        }
        val body = ZnFetch.uploadProgressBody(ZnFetch.Guarded(payload.toRequestBody(null), oneShot = false), throttler)
        body.writeTo(okio.Buffer())
        assertEquals(20_000L to 20_000L, emitted.last())
    }

    // ---- A timeout while the file of a FormData part is stuck (ZnFetch.FileTimeout, Once, A36) ----

    /** A ZnCall that records its answers ("code: message" for a reject). */
    private class Recorder : ZnCall {
        val answers = java.util.concurrent.CopyOnWriteArrayList<String>()
        @Volatile var jsCancelled = false
        override val args = org.json.JSONObject()
        override val bytes: ByteArray? = null
        override val isCancelled get() = jsCancelled
        override fun resolve(value: Any?) { answers += "resolve" }
        override fun resolveBytes(value: Any?, bytes: ByteArray) { answers += "resolveBytes" }
        override fun reject(code: String, message: String) { answers += "$code: $message" }
        override fun onCancel(block: () -> Unit) {}
    }

    /**
     * What send() does for a call with a file part: Once around the call, the watchdog's onStuck, OkHttp's call
     * timeout, and a callback with onFailure's early return and its timeout answer. [done] counts down when OkHttp's
     * own callback has run (whether or not it answered).
     */
    private fun sendLikeZnFetch(
        client: OkHttpClient,
        url: String,
        body: (ZnFetch.FileTimeout) -> okhttp3.RequestBody,
        timeoutMs: Long,
        recorder: Recorder,
        logged: java.util.concurrent.atomic.AtomicInteger,
        done: java.util.concurrent.CountDownLatch,
    ): Call {
        val where = "POST $url"
        val fileTimeout = ZnFetch.FileTimeout(timeoutMs)
        val call = ZnFetch.Once(recorder) { fileTimeout.stop() }
        val okCall = client.newCall(Request.Builder().url(url).post(body(fileTimeout)).build())
        okCall.timeout().timeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS)
        fileTimeout.onStuck = ZnFetch.failStuckCall(call, okCall, where, timeoutMs) { logged.incrementAndGet() }
        okCall.enqueue(object : Callback {
            override fun onFailure(c: Call, e: IOException) {
                try {
                    if (call.isCancelled) return
                    val code = code(e)
                    logged.incrementAndGet()
                    call.reject(code, if (code == "timeout") ZnFetch.timeoutMessage(where, timeoutMs) else "$code: ${e.message}")
                } finally {
                    done.countDown()
                }
            }
            override fun onResponse(c: Call, response: Response) {
                response.use {
                    try {
                        if (call.isCancelled) return
                        logged.incrementAndGet()
                        call.resolveBytes(null, ByteArray(0))
                    } finally {
                        done.countDown()
                    }
                }
            }
        })
        return okCall
    }

    @Test
    fun theTimeoutMessageIsOnFailures() {
        assertEquals(
            "Network request failed (timeout): POST https://api.example.com/upload: no complete answer within 5000 ms",
            ZnFetch.timeoutMessage("POST https://api.example.com/upload", 5000),
        )
    }

    @Test
    fun aStuckFileOpenFailsAtTheTimeoutOnceAndCancelsTheCall() {
        // contentLength blocks like a content provider that never answers (or a pipe); OkHttp's cancel() can't end it.
        val release = java.util.concurrent.CountDownLatch(1)
        val recorder = Recorder()
        val logged = java.util.concurrent.atomic.AtomicInteger()
        val done = java.util.concurrent.CountDownLatch(1)
        val t0 = System.nanoTime()
        val okCall = sendLikeZnFetch(OkHttpClient(), "http://127.0.0.1:1/upload", { ft ->
            val part = object : okhttp3.RequestBody() {
                override fun contentType(): MediaType? = null
                override fun contentLength(): Long = ft.inFile { release.await(); 3L }
                override fun writeTo(sink: BufferedSink) { ft.inFile { sink.writeUtf8("abc") } }
            }
            MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("f", "a.pdf", part).build()
        }, timeoutMs = 300, recorder = recorder, logged = logged, done = done)
        try {
            val deadline = System.nanoTime() + 3_000_000_000L
            while (recorder.answers.isEmpty() && System.nanoTime() < deadline) Thread.sleep(10)
            val ms = (System.nanoTime() - t0) / 1_000_000
            assertEquals(listOf("timeout: " + ZnFetch.timeoutMessage("POST http://127.0.0.1:1/upload", 300)), recorder.answers)
            assertTrue("answered after $ms ms", ms in 250..1500)
            assertTrue(okCall.isCanceled())
            assertEquals(1, logged.get())
            assertFalse(done.await(0, java.util.concurrent.TimeUnit.MILLISECONDS)) // OkHttp's thread is still stuck
        } finally {
            release.countDown()
        }
        // The open returns: OkHttp's late onFailure is dropped, with no second answer and no second log line.
        assertTrue(done.await(5, java.util.concurrent.TimeUnit.SECONDS))
        assertEquals(1, recorder.answers.size)
        assertEquals(1, logged.get())
    }

    @Test
    fun aFileCallThatTimesOutOnOkHttpsOwnTimerAnswersOnceAsBefore() {
        // The file is read at once; the server takes the request and never answers. OkHttp's own timer fires, and
        // onFailure gives the answer, as for any call. The watchdog finds nothing stuck and does nothing.
        val server = java.net.ServerSocket(0)
        val accepted = java.util.concurrent.CopyOnWriteArrayList<java.net.Socket>()
        kotlin.concurrent.thread(isDaemon = true) {
            while (!server.isClosed) {
                val s = try { server.accept() } catch (_: Exception) { break }
                accepted += s // read nothing back, answer nothing
            }
        }
        val recorder = Recorder()
        val logged = java.util.concurrent.atomic.AtomicInteger()
        val done = java.util.concurrent.CountDownLatch(1)
        val url = "http://127.0.0.1:${server.localPort}/upload"
        try {
            sendLikeZnFetch(OkHttpClient(), url, { ft ->
                val part = object : okhttp3.RequestBody() {
                    override fun contentType(): MediaType? = null
                    override fun contentLength(): Long = ft.inFile { 3L }
                    override fun writeTo(sink: BufferedSink) { ft.inFile { sink.writeUtf8("abc") } }
                }
                MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("f", "a.pdf", part).build()
            }, timeoutMs = 300, recorder = recorder, logged = logged, done = done)
            assertTrue(done.await(5, java.util.concurrent.TimeUnit.SECONDS))
            Thread.sleep(300) // a watchdog that wrongly fired would answer or log by now
            assertEquals(listOf("timeout: " + ZnFetch.timeoutMessage("POST $url", 300)), recorder.answers)
            assertEquals(1, logged.get())
        } finally {
            server.close()
            accepted.forEach { runCatching { it.close() } }
        }
    }

    @Test
    fun onceKeepsTheFirstAnswerAndLaterOnesAreDropped() {
        val recorder = Recorder()
        var settled = 0
        val once = ZnFetch.Once(recorder) { settled++ }
        assertFalse(once.isCancelled)
        once.reject("timeout", "late")
        once.resolveBytes(null, ByteArray(0))
        once.resolve(null)
        once.reject("connection_lost", "later")
        assertEquals(listOf("timeout: late"), recorder.answers)
        assertEquals(1, settled)
        assertTrue(once.isCancelled) // so the callbacks' early returns skip their late work
        assertFalse(once.claim())

        // JS giving up shows through, before any answer.
        val r2 = Recorder()
        val o2 = ZnFetch.Once(r2)
        r2.jsCancelled = true
        assertTrue(o2.isCancelled)
    }
}
