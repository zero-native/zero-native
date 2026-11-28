package dev.zeronative.runtime

import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * A117: open WebSockets must not fill fetch's queue. OkHttp keeps each open socket on a dispatcher thread that counts
 * against the dispatcher's 64-call limit, so on fetch's dispatcher the 65th socket and every later fetch waited forever.
 * A tiny local server: a WebSocket upgrade gets its 101 and stays open; any other request gets a 200.
 */
class ZnWebSocketQueueTest {
    private lateinit var server: ServerSocket
    private val accepted = CopyOnWriteArrayList<Socket>()

    @Before
    fun start() {
        server = ServerSocket(0)
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val s = try { server.accept() } catch (_: Exception) { break }
                accepted += s
                thread(isDaemon = true) { answer(s) }
            }
        }
    }

    @After
    fun stop() {
        server.close()
        accepted.forEach { runCatching { it.close() } }
    }

    private fun answer(s: Socket) {
        try {
            val reader = s.getInputStream().bufferedReader(Charsets.ISO_8859_1)
            val headers = generateSequence { reader.readLine() }.takeWhile { it.isNotEmpty() }.toList()
            val key = headers.firstOrNull { it.startsWith("Sec-WebSocket-Key:", ignoreCase = true) }?.substringAfter(':')?.trim()
            val out = s.getOutputStream()
            if (key != null) {
                val accept = Base64.getEncoder().encodeToString(
                    MessageDigest.getInstance("SHA-1").digest((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()),
                )
                out.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $accept\r\n\r\n".toByteArray())
                out.flush() // then stays open: the socket is never closed by the server
            } else {
                out.write("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok".toByteArray())
                out.flush()
                s.close()
            }
        } catch (_: Exception) {
        }
    }

    private fun openSockets(client: OkHttpClient, n: Int, waitMs: Long): Pair<Int, List<WebSocket>> {
        val opened = CountDownLatch(n)
        val sockets = (0 until n).map {
            client.newWebSocket(
                Request.Builder().url("ws://127.0.0.1:${server.localPort}/s$it").build(),
                object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) = opened.countDown()
                },
            )
        }
        opened.await(waitMs, TimeUnit.MILLISECONDS)
        return (n - opened.count.toInt()) to sockets
    }

    @Test
    fun seventyOpenSocketsLeaveFetchFree() {
        val fetch = ZnFetch.baseBuilder().build()
        val ws = fetch.newBuilder().dispatcher(ZnFetch.newWebSocketDispatcher()).build()
        val (open, sockets) = openSockets(ws, 70, 10_000)
        try {
            assertEquals(70, open)
            // A plain call on fetch's client still goes through at once.
            val call = fetch.newCall(Request.Builder().url("http://127.0.0.1:${server.localPort}/verify").build())
            call.timeout().timeout(5, TimeUnit.SECONDS)
            call.execute().use { assertEquals("ok", it.body.string()) }
        } finally {
            sockets.forEach { it.cancel() }
        }
    }

    @Test
    fun onFetchsOwnDispatcherTheSocketsStopAt64() {
        // What A117 was: the same 70 sockets on fetch's dispatcher never all open.
        val fetch = ZnFetch.baseBuilder().build()
        val (open, sockets) = openSockets(fetch, 70, 3_000)
        try {
            assertTrue("$open opened", open < 70)
            assertTrue("every running slot is taken", fetch.dispatcher.runningCallsCount() >= 64)
        } finally {
            sockets.forEach { it.cancel() }
            fetch.dispatcher.cancelAll()
        }
    }
}
