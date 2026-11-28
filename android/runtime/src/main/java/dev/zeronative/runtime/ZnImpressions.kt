package dev.zeronative.runtime

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.compose.runtime.MutableIntState
import androidx.compose.runtime.mutableIntStateOf
import org.json.JSONArray
import org.json.JSONObject

/**
 * A node's impressionKey from its slot value, as iOS gives it (ZnImpressionsCore.numberKey in ZnImpressionsCore.swift):
 * a string as it is, a whole number without ".0" (JS numbers arrive as Double: 7 must reach JS as "7", not "7.0"),
 * another number as Kotlin writes it, and null for anything else.
 *
 * Whole numbers up to JS's safe integer limit (2^53 - 1) are written as JS's String(n) writes them, so a 16-digit
 * numeric id such as 1234567890123456 stays "1234567890123456" (not "1.234567890123456E15"). Other numbers (7.5,
 * 1e-7, NaN, bigger whole numbers) are written as Kotlin writes them, which can differ from iOS and JS
 * ("1.0E-7" / "1e-07" / "1e-7"): use a string key, or a whole number, to compare keys in JS.
 */
internal fun znImpressionKey(value: Any?): String? = when (value) {
    is String -> value
    is Number -> value.toDouble().let { n ->
        if (n == Math.rint(n) && Math.abs(n) <= JS_MAX_SAFE_INTEGER) n.toLong().toString() else n.toString()
    }
    else -> null
}

/** JS's Number.MAX_SAFE_INTEGER (2^53 - 1). */
private const val JS_MAX_SAFE_INTEGER = 9007199254740991.0

/**
 * Impressions (feeds proposal, step 2.4d): which `impressionKey`s were seen, measured natively.
 *
 * - A screen turns it on with `useImpressions(handler, { threshold, minMs })` (a NAV IMPRESSIONS op).
 * - Every composed node with an `impressionKey` reports its visible fraction from its layout position (no
 *   measureInWindow calls, no JS per frame). Rows and cards that aren't composed (off screen) cost nothing.
 * - A key counts once it is ≥ threshold visible (for minMs, if set), only while its screen is on top and the app is
 *   resumed, once per screen visit.
 * - Counted keys go to JS in batches: at most every [FLUSH_MS], and at once when the app pauses or the screen leaves.
 *
 * Main thread only.
 */
internal object ZnImpressions {
    private const val APP = 0
    private const val EVENT_IMPRESSIONS = ZnAppEvent.IMPRESSIONS
    private const val FLUSH_MS = 500L

    private class Track(val threshold: Float, val minMs: Long) {
        val counted = HashSet<String>()
        val fraction = HashMap<String, Float>()
        val visibleSince = HashMap<String, Long>()
        val pending = ArrayList<String>()
    }

    private val main = Handler(Looper.getMainLooper())
    private val tracks = HashMap<Int, Track>()
    private var flushScheduled = false

    /**
     * Each screen's switch, as Compose state that only that screen's keyed nodes read (ZnRenderer.kt `impression`):
     * how many times the screen was configured (0: it doesn't track). A node drawn before its screen's NAV IMPRESSIONS
     * (the skeleton, before JS) composes again when the screen turns tracking on, so it starts measuring (A71). As
     * iOS's ZnImpressionScreen.
     */
    private val generations = HashMap<Int, MutableIntState>()

    /** False while the app is paused (set by the host from the Activity lifecycle). */
    var resumed = true
        set(value) {
            field = value
            if (value) refresh() else flush()
        }

    /** Debug builds (`zn dev` reload): the screens are replaced, so every tracked screen is dropped unsent. */
    fun resetForReload() {
        tracks.clear()
    }

    /**
     * NAV IMPRESSIONS: the screen [entry] tracks impressions with these settings. A second call (the screen built
     * again) starts its counts again, as on iOS. The keys it counted but hasn't sent yet go to JS first (A72), as
     * iOS's ZnImpressionsCore.configure.
     */
    fun configure(entry: Int, params: String?) {
        if (tracks[entry]?.pending?.isNotEmpty() == true) flush()
        val json = runCatching { JSONObject(params ?: "{}") }.getOrDefault(JSONObject())
        val threshold = json.optDouble("threshold", 0.35).toFloat().coerceIn(0.01f, 1f)
        tracks[entry] = Track(threshold, json.optLong("minMs", 0L).coerceAtLeast(0L))
        generations.getOrPut(entry) { mutableIntStateOf(0) }.intValue += 1
    }

    fun tracking(entry: Int): Boolean = tracks.containsKey(entry)

    /** [entry]'s switch (see [generations]). Read it while composing: that node observes this screen alone. */
    fun generation(entry: Int): Int = generations.getOrPut(entry) { mutableIntStateOf(0) }.intValue

    /** True once [key] was counted on [entry]'s screen: the node can skip measuring itself. */
    fun done(entry: Int, key: String): Boolean = tracks[entry]?.counted?.contains(key) ?: true

    /** A node with [key] on [entry]'s screen is now [fraction] visible (0 when it left the screen). */
    fun report(entry: Int, key: String, fraction: Float) {
        val t = tracks[entry] ?: return
        if (key in t.counted) return
        t.fraction[key] = fraction
        evaluate(entry, t, key)
    }

    private fun active(entry: Int) = resumed && ZnNav.stack.lastOrNull()?.id == entry

    private fun evaluate(entry: Int, t: Track, key: String) {
        val f = t.fraction[key] ?: 0f
        if (!active(entry) || f < t.threshold) {
            t.visibleSince.remove(key)
            return
        }
        if (t.minMs <= 0L) return count(t, key)
        val now = SystemClock.uptimeMillis()
        val since = t.visibleSince.getOrPut(key) {
            main.postDelayed({ tracks[entry]?.let { evaluate(entry, it, key) } }, t.minMs)
            now
        }
        if (now - since >= t.minMs) count(t, key)
    }

    private fun count(t: Track, key: String) {
        if (!t.counted.add(key)) return
        t.visibleSince.remove(key)
        t.fraction.remove(key)
        t.pending += key
        if (!flushScheduled) {
            flushScheduled = true
            main.postDelayed({ flush() }, FLUSH_MS)
        }
    }

    /** The top screen or the app state changed: count what is already visible on the screen now on top. */
    fun refresh() {
        for ((entry, t) in tracks) {
            if (!active(entry)) continue
            for (key in t.fraction.keys.toList()) evaluate(entry, t, key)
        }
    }

    /** Sends every counted key to JS now. */
    fun flush() {
        flushScheduled = false
        for ((entry, t) in tracks) {
            if (t.pending.isEmpty()) continue
            val payload = JSONObject().put("entry", entry.toLong() and 0xFFFFFFFFL).put("keys", JSONArray(t.pending))
            t.pending.clear()
            ZnRuntime.dispatchEvent(APP, EVENT_IMPRESSIONS, payload.toString())
        }
    }

    /** The screen left the back stack: send what it counted and forget it. */
    fun release(entry: Int) {
        flush()
        tracks.remove(entry)
        generations.remove(entry)
    }
}
