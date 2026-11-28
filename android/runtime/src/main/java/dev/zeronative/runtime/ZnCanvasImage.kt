package dev.zeronative.runtime

import android.content.Context
import android.util.Log
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import coil3.SingletonImageLoader
import coil3.request.Disposable
import coil3.request.ImageRequest
import coil3.request.allowHardware
import coil3.request.target
import coil3.toBitmap
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

// <Canvas> draw.image (ZnCanvas.kt ImageOp): loaded with the app's Coil image loader (the one <Image> uses), decoded at
// about the drawn size, kept with the command list, drawn when loaded. Nothing is drawn while it loads or after an
// error (a warning). As iOS (ZnCanvas.swift ZnCanvasModel, A41): a load still running goes on for the next list that
// uses the same picture, and a picture that failed is not asked for or warned about again while the lists use it. A
// load stops when the lists no longer use its picture, or when the canvas leaves, so nothing leaks. A canvas that
// comes back tries its failed pictures again (the network may be back).

/**
 * What Coil loads for [src]: the same forms as <Image> (ZnRenderer.kt imageModel, which is private there): `asset:path`
 * (or `asset://path`) is the running bundle's image, `zn://` a native handle, http(s) as it is.
 */
private fun canvasImageModel(src: String, context: Context): Any = when {
    src.startsWith("zn://") -> ZnHandles.request(context, src)
    src.startsWith("asset://") -> ZnBundles.assetModel(src.removePrefix("asset://"))
    src.startsWith("asset:") -> ZnBundles.assetModel(src.removePrefix("asset:"))
    else -> src
}

/** Coil's load of [op]'s picture: [onLoaded] or [onFailed] runs on the main thread. Throws when it can't start. */
internal fun enqueueCanvasImage(context: Context, op: CanvasOp.ImageOp, onLoaded: (ImageBitmap) -> Unit, onFailed: (String) -> Unit): Disposable {
    val model = canvasImageModel(op.src, context)
    val builder = (model as? ImageRequest)?.newBuilder(context) ?: ImageRequest.Builder(context).data(model)
    val request = builder
        .size(op.decodeW, op.decodeH)
        // At most this size, keeping the picture's shape; never blown up past its own pixels.
        .precision(coil3.size.Precision.INEXACT)
        // A software bitmap: a hardware one throws when this canvas is drawn into a software canvas.
        .allowHardware(false)
        .listener(onError = { _, result -> onFailed(result.throwable.toString()) })
        .target(onSuccess = { image -> onLoaded(image.toBitmap().asImageBitmap()) })
        .build()
    return SingletonImageLoader.get(context).enqueue(request)
}

/**
 * The image loads of one <Canvas> node, kept across its command lists (remembered with the node). Main thread only.
 * [enqueue] starts one load ([enqueueCanvasImage]; tests give their own), [warn] logs.
 */
internal class ZnCanvasImages(
    private val enqueue: (CanvasOp.ImageOp, (ImageBitmap) -> Unit, (String) -> Unit) -> Disposable,
    private val warn: (String) -> Unit = { Log.w("zn", it) },
) {
    /** Pictures by key ("src|WxH"): this list's, kept for the next one. */
    private val kept = HashMap<String, ImageBitmap>()
    /** Loads under way by key, with the image ops of the newest list waiting for each. */
    private val loading = HashMap<String, Loading>()
    /** Keys that failed: not tried again while the lists keep them (a 404 in a chart that changes every 500 ms). */
    private val failed = HashSet<String>()

    private class Loading(var ops: List<CanvasOp.ImageOp>) {
        var disposable: Disposable? = null
    }

    /**
     * Sets or loads [commands]' images. An image the last list had ([kept]) is used at once, so a list that changes
     * every 500 ms doesn't blink; one still loading goes on and fills this list's ops. [onLoaded] runs on the main
     * thread after a load (the canvas redraws).
     */
    fun start(commands: CanvasCommands, onLoaded: () -> Unit) {
        val used = HashSet<String>()
        val waiting = LinkedHashMap<String, ArrayList<CanvasOp.ImageOp>>()
        for (op in commands.ops) {
            if (op !is CanvasOp.ImageOp) continue
            val key = op.key
            used.add(key)
            val have = kept[key]
            if (have != null) {
                op.bitmap = have
                continue
            }
            // The same image twice in one list: one load.
            waiting.getOrPut(key) { ArrayList(1) }.add(op)
        }
        // Loads this list doesn't use stop; only this list's pictures (and failures) stay.
        val it = loading.entries.iterator()
        while (it.hasNext()) {
            val e = it.next()
            if (e.key !in used) {
                e.value.disposable?.dispose()
                it.remove()
            }
        }
        kept.keys.retainAll(used)
        failed.retainAll(used)
        for ((key, ops) in waiting) {
            if (key in failed) continue
            val running = loading[key]
            if (running != null) {
                running.ops = ops // the load under way fills this list's ops
                continue
            }
            val src = ops[0].src
            val l = Loading(ops)
            loading[key] = l // before the start: a load that ends inside it finds itself
            try {
                l.disposable = enqueue(ops[0], { bmp ->
                    if (loading[key] === l) {
                        loading.remove(key)
                        kept[key] = bmp
                        for (o in l.ops) o.bitmap = bmp
                        onLoaded()
                    }
                }, { why ->
                    if (loading[key] === l) {
                        loading.remove(key)
                        failed.add(key)
                        warn("<Canvas> image failed: $src — $why")
                    }
                })
            } catch (e: Exception) {
                if (loading[key] === l) loading.remove(key)
                failed.add(key)
                warn("<Canvas> image $src can't load: $e")
            }
        }
    }

    /** The canvas left: every load stops. */
    fun stopAll() {
        for (l in loading.values) l.disposable?.dispose()
        loading.clear()
    }
}

/** Draws a loaded image with its fit, corner radius and opacity. No allocation. */
internal fun DrawScope.drawCanvasImage(op: CanvasOp.ImageOp, bmp: ImageBitmap) {
    val x = op.x.value
    val y = op.y.value
    val w = op.w.value
    val h = op.h.value
    val bw = bmp.width
    val bh = bmp.height
    if (!(w > 0f && h > 0f) || bw <= 0 || bh <= 0) return
    var sx = 0
    var sy = 0
    var sw = bw
    var sh = bh
    var dx = x
    var dy = y
    var dw = w
    var dh = h
    when (op.fit) {
        FIT_COVER -> { // cover: the middle of the image, cut to the box's shape
            val s = max(w / bw, h / bh)
            sw = (w / s).roundToInt().coerceIn(1, bw)
            sh = (h / s).roundToInt().coerceIn(1, bh)
            sx = (bw - sw) / 2
            sy = (bh - sh) / 2
        }
        FIT_CONTAIN -> { // contain: all of it, centred in the box
            val s = min(w / bw, h / bh)
            dw = bw * s
            dh = bh * s
            dx = x + (w - dw) / 2
            dy = y + (h - dh) / 2
        }
        else -> {} // fill: stretched
    }
    val r = op.radius?.value ?: 0f
    val canvas = drawContext.canvas
    if (r > 0f) {
        canvas.save()
        val p = op.clip.asAndroidPath()
        p.reset()
        p.addRoundRect(dx, dy, dx + dw, dy + dh, r, r, android.graphics.Path.Direction.CW)
        canvas.clipPath(op.clip)
    }
    drawImage(
        image = bmp,
        srcOffset = IntOffset(sx, sy),
        srcSize = IntSize(sw, sh),
        dstOffset = IntOffset(dx.roundToInt(), dy.roundToInt()),
        dstSize = IntSize(dw.roundToInt().coerceAtLeast(1), dh.roundToInt().coerceAtLeast(1)),
        alpha = op.opacity.value.coerceIn(0f, 1f),
    )
    if (r > 0f) canvas.restore()
}
