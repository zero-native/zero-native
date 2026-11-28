package dev.zeronative.runtime

import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageBitmapConfig
import androidx.compose.ui.graphics.colorspace.ColorSpace
import coil3.request.Disposable
import coil3.request.ImageResult
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

/** A41: a <Canvas> image load lives across command lists, and a failed picture is not asked for again, as iOS. */
class ZnCanvasImagesTest {
    private class FakeBitmap : ImageBitmap {
        override val width = 1
        override val height = 1
        override val colorSpace: ColorSpace get() = throw UnsupportedOperationException()
        override val hasAlpha = false
        override val config = ImageBitmapConfig.Argb8888
        override fun readPixels(buffer: IntArray, startX: Int, startY: Int, width: Int, height: Int, bufferOffset: Int, stride: Int) {}
        override fun prepareToDraw() {}
    }

    private class FakeDisposable : Disposable {
        override val job = CompletableDeferred<ImageResult>()
        var disposed = 0
        override val isDisposed get() = disposed > 0
        override fun dispose() { disposed++ }
    }

    private class Load(val op: CanvasOp.ImageOp, val ok: (ImageBitmap) -> Unit, val fail: (String) -> Unit, val d: FakeDisposable)

    private val loads = ArrayList<Load>()
    private val warnings = ArrayList<String>()
    private val images = ZnCanvasImages({ op, ok, fail -> FakeDisposable().also { loads += Load(op, ok, fail, it) } }, { warnings += it })

    private fun list(vararg srcs: String, tick: Int = 0) = parseCanvasCommands(
        srcs.joinToString(",", "[", "]") {
            """{"type": "image", "src": "$it", "x": $tick, "y": 0, "w": 10, "h": 10}"""
        },
        1f,
    )

    private fun op(c: CanvasCommands, i: Int = 0) = c.ops.filterIsInstance<CanvasOp.ImageOp>()[i]

    @Test
    fun aSlowLoadGoesOnAcrossListsAndFillsTheNewestList() {
        var redraws = 0
        images.start(list("https://x.test/photo.jpg", tick = 1)) { redraws++ }
        val newest = list("https://x.test/photo.jpg", tick = 2)
        images.start(newest) { redraws++ } // the chart ticks before the photo arrives
        assertEquals(1, loads.size) // not asked for again
        assertEquals(0, loads[0].d.disposed) // and not stopped
        val bmp = FakeBitmap()
        loads[0].ok(bmp)
        assertSame(bmp, op(newest).bitmap)
        assertEquals(1, redraws)
        val next = list("https://x.test/photo.jpg", tick = 3)
        images.start(next) { redraws++ }
        assertSame(bmp, op(next).bitmap) // kept: set at once
        assertEquals(1, loads.size)
    }

    @Test
    fun aFailedPictureIsNotAskedForOrWarnedAgainWhileTheListsUseIt() {
        images.start(list("https://x.test/404.jpg", tick = 1)) {}
        loads[0].fail("404")
        assertEquals(1, warnings.size)
        val again = list("https://x.test/404.jpg", tick = 2)
        images.start(again) {}
        images.start(list("https://x.test/404.jpg", tick = 3)) {}
        assertEquals(1, loads.size)
        assertEquals(1, warnings.size)
        assertNull(op(again).bitmap)
        // A list without it, then with it again: tried again (a new start, as iOS).
        images.start(list("https://x.test/other.jpg")) {}
        images.start(list("https://x.test/404.jpg", tick = 4)) {}
        assertEquals(3, loads.size)
    }

    @Test
    fun aNewSourceStartsFreshAndTheOldLoadStops() {
        images.start(list("https://x.test/a.jpg")) {}
        images.start(list("https://x.test/b.jpg")) {}
        assertEquals(2, loads.size)
        assertEquals(1, loads[0].d.disposed) // the lists no longer use a.jpg
        assertEquals("https://x.test/b.jpg", loads[1].op.src)
        loads[0].ok(FakeBitmap()) // a stopped load that still ends draws nothing and keeps nothing
        val back = list("https://x.test/a.jpg")
        images.start(back) {}
        assertNull(op(back).bitmap)
        assertEquals(3, loads.size)
    }

    @Test
    fun theSamePictureTwiceInOneListIsOneLoad() {
        val c = list("https://x.test/a.jpg", "https://x.test/a.jpg")
        images.start(c) {}
        assertEquals(1, loads.size)
        val bmp = FakeBitmap()
        loads[0].ok(bmp)
        assertSame(bmp, op(c, 0).bitmap)
        assertSame(bmp, op(c, 1).bitmap)
    }

    @Test
    fun aLoadThatCantStartCountsAsFailed() {
        val throwing = ZnCanvasImages({ _, _, _ -> throw IllegalStateException("no loader") }, { warnings += it })
        throwing.start(list("https://x.test/a.jpg")) {}
        throwing.start(list("https://x.test/a.jpg", tick = 1)) {}
        assertEquals(1, warnings.size)
    }

    @Test
    fun leavingStopsEveryLoad() {
        images.start(list("https://x.test/a.jpg", "https://x.test/b.jpg")) {}
        images.stopAll()
        assertEquals(listOf(1, 1), loads.map { it.d.disposed })
    }
}
