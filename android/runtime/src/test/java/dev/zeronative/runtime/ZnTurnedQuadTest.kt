package dev.zeronative.runtime

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A114: where a node turned in 3D is drawn (znTurnedQuad, ZnAnimation.kt), the shape its taps follow. */
class ZnTurnedQuadTest {
    private fun quad(
        w: Float = 126f, h: Float = 126f, rx: Float = 0f, ry: Float = 0f, camera: Float = 8f, rotate: Float = 0f,
        sx: Float = 1f, sy: Float = 1f, tx: Float = 0f, ty: Float = 0f, ox: Float = 0.5f, oy: Float = 0.5f,
    ) = znTurnedQuad(w, h, rx, ry, camera, rotate, sx, sy, tx, ty, ox, oy)

    @Test
    fun noTurnIsTheBoxItself() {
        assertArrayEquals(floatArrayOf(0f, 0f, 126f, 0f, 126f, 126f, 0f, 126f), quad()!!, 0.001f)
    }

    @Test
    fun aTurnAboutYTakesTheRightEdgeAwayWithPerspective() {
        // The checks lab's Switch: 48 dp = 126 px at 420 dpi, turned 40° about y, the camera 8 × 72 = 576 px away.
        val q = quad(ry = 40f)!!
        assertEquals(11.09f, q[0], 0.05f) // left edge: nearer, so a little wider out
        assertEquals(108.09f, q[2], 0.05f) // right edge: further, so nearer the middle
        // About 97 px drawn (uiautomator showed 96), not the 126 px box or Compose's 126 / cos 40° = 164 px of taps.
        assertEquals(97.0f, q[2] - q[0], 0.1f)
        // The far (right) edge is shorter than the near (left) edge.
        assertEquals(126f / 1.0703f, q[5] - q[3], 0.1f)
        assertEquals(126f / 0.9297f, q[7] - q[1], 0.1f)
    }

    @Test
    fun aTurnAboutXTakesTheTopEdgeAway() {
        val q = quad(rx = 40f)!!
        val top = q[2] - q[0]
        val bottom = q[4] - q[6]
        assertEquals(126f / 1.0703f, top, 0.1f)
        // The near edge sticks out past the unturned box.
        assertEquals(126f / 0.9297f, bottom, 0.1f)
    }

    @Test
    fun edgeOnHasNoWidth() {
        val q = quad(ry = 90f)!!
        assertEquals(63f, q[0], 0.001f)
        assertEquals(63f, q[2], 0.001f)
    }

    @Test
    fun scaleTranslationAndOriginMoveTheShape() {
        // Scaled 0.5 about the top-left corner, then moved 10 px right and 20 px down.
        assertArrayEquals(
            floatArrayOf(10f, 20f, 73f, 20f, 73f, 83f, 10f, 83f),
            quad(sx = 0.5f, sy = 0.5f, tx = 10f, ty = 20f, ox = 0f, oy = 0f)!!, 0.001f,
        )
        // Turned 90° about z (clockwise on screen): the top-left corner goes to the top-right.
        val q = quad(rotate = 90f)!!
        assertEquals(126f, q[0], 0.001f)
        assertEquals(0f, q[1], 0.001f)
    }

    @Test
    fun aCornerBehindTheCameraGivesNoShape() {
        // 2000 px wide, turned 80°: the left edge is 985 px nearer, past the camera at 576 px.
        assertNull(quad(w = 2000f, ry = 80f))
    }
}
