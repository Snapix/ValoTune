package com.snapix.valotune

import android.content.Context
import android.util.Base64
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.Collections
import java.util.LinkedHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

data class ValoPoTokens(
    val visitorData: String,
    val videoToken: String,
    val sessionToken: String,
    val generation: Long,
)

/**
 * Generates Web Proof-of-Origin tokens on-device using YouTube's public attestation
 * flow inside a sandboxed headless WebView (network calls are restricted to OkHttp
 * with a strict host allowlist). Uses temporary exponential cooldown instead of a
 * permanent kill-switch so transient JS errors never break playback permanently.
 */
object ValoPoTokenEngine {
    private const val CHALLENGE_PAGE_URL = "https://www.youtube.com/?hl=en"
    private const val GENERATE_IT_URL = "https://www.youtube.com/api/jnn/v1/GenerateIT"
    private const val REQUEST_KEY = "O43z0dpjhgX20SCx4KAo"
    private const val INNERTUBE_KEY = "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw"
    private const val CONSENT_COOKIE = "SOCS=CAE="
    private const val BRIDGE = "VtAttestBridge"
    private const val WV_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private const val COLD_TIMEOUT_MS = 18_000L
    private const val WARM_TIMEOUT_MS = 4_000L
    private const val MAX_CACHE = 256
    private const val BASE_COOLDOWN_MS = 45_000L
    private const val MAX_COOLDOWN_MS = 5 * 60_000L
    private val ALLOWED_HOSTS = setOf("www.youtube.com", "www.google.com", "www.gstatic.com")

    private val http = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .callTimeout(14, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private val mutex = Mutex()
    private val warmScope = MainScope()
    @Volatile
    private var appContext: Context? = null
    @Volatile
    private var engine: AttestEngine? = null
    @Volatile
    private var cachedVisitorData: String? = null
    @Volatile
    private var cachedSessionToken: String? = null
    @Volatile
    private var generation = 0L
    @Volatile
    private var consecutiveFailures = 0
    @Volatile
    private var cooldownUntilMs = 0L
    @Volatile
    private var lastError: String? = null

    private val videoTokenCache = object : LinkedHashMap<String, String>(0, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>): Boolean =
            size > MAX_CACHE
    }

    fun init(context: Context) {
        appContext = context.applicationContext
    }

    fun statusSummary(): Map<String, Any> {
        val active = engine
        val warm = active != null && !active.isExpired() && !cachedVisitorData.isNullOrBlank()
        val now = System.currentTimeMillis()
        val cooling = cooldownUntilMs > now
        return mapOf(
            "warm" to warm,
            "generation" to generation,
            "cachedTokens" to synchronized(videoTokenCache) { videoTokenCache.size },
            "coolingDown" to cooling,
            "cooldownRemainingSec" to if (cooling) ((cooldownUntilMs - now) / 1000L).coerceAtLeast(0L) else 0L,
            "consecutiveFailures" to consecutiveFailures,
            "lastError" to (lastError ?: ""),
        )
    }

    /**
     * Asynchronously pre-warms the WebView attestation engine in the background
     * so the user's first track doesn't wait for cold attestation.
     */
    fun warmUpAsync() {
        val ctx = appContext ?: return
        warmScope.launch(Dispatchers.IO) {
            try {
                mintIfReadyOrWarm(ctx)
            } catch (_: Exception) {
                // Best-effort warmup only.
            }
        }
    }

    private suspend fun mintIfReadyOrWarm(ctx: Context) {
        if (System.currentTimeMillis() < cooldownUntilMs) return
        mutex.withLock {
            val active = engine
            if (active != null && !active.isExpired() && !cachedVisitorData.isNullOrBlank()) {
                return
            }
            try {
                val warmed = withTimeoutOrNull(COLD_TIMEOUT_MS) {
                    ensureEngineLocked(ctx)
                }
                if (warmed == null) {
                    recordFailure(IOException("Warmup timed out after ${COLD_TIMEOUT_MS}ms"))
                    withContext(NonCancellable) { destroyLocked() }
                } else {
                    consecutiveFailures = 0
                    cooldownUntilMs = 0L
                    lastError = null
                }
            } catch (e: Exception) {
                recordFailure(e)
                withContext(NonCancellable) { destroyLocked() }
            }
        }
    }

    /**
     * Fast non-blocking lookup returning already-warmed tokens or null immediately,
     * used when racing fast clients without stalling on cold WebView startup.
     */
    fun peekWarmTokens(videoId: String): ValoPoTokens? {
        val active = engine ?: return null
        val vd = cachedVisitorData
        val st = cachedSessionToken
        if (active.isExpired() || vd.isNullOrBlank() || st.isNullOrBlank()) return null
        val cached = synchronized(videoTokenCache) { videoTokenCache[videoId] } ?: return null
        return ValoPoTokens(vd, cached, st, generation)
    }

    suspend fun mint(videoId: String, allowColdStart: Boolean = true): ValoPoTokens? {
        val ctx = appContext ?: return null
        if (videoId.isBlank()) return null
        val now = System.currentTimeMillis()
        if (now < cooldownUntilMs) return null

        return mutex.withLock {
            try {
                val active = engine
                val vd = cachedVisitorData
                val st = cachedSessionToken
                val isWarm = active != null && !active.isExpired() && !vd.isNullOrBlank() && !st.isNullOrBlank()
                if (isWarm) {
                    val cached = synchronized(videoTokenCache) { videoTokenCache[videoId] }
                    if (cached != null) {
                        return@withLock ValoPoTokens(vd!!, cached, st!!, generation)
                    }
                } else if (!allowColdStart) {
                    return@withLock null
                }

                val timeoutMs = if (isWarm) WARM_TIMEOUT_MS else COLD_TIMEOUT_MS
                val result = withTimeoutOrNull(timeoutMs) {
                    val (eng, visitorData, sessionToken) = ensureEngineLocked(ctx)
                    val videoToken = eng.mintToken(videoId)
                    synchronized(videoTokenCache) { videoTokenCache[videoId] = videoToken }
                    ValoPoTokens(visitorData, videoToken, sessionToken, generation)
                }
                if (result == null) {
                    recordFailure(IOException("Attestation timed out after ${timeoutMs}ms"))
                    destroyLocked()
                } else {
                    consecutiveFailures = 0
                    cooldownUntilMs = 0L
                    lastError = null
                }
                result
            } catch (e: Exception) {
                recordFailure(e)
                withContext(NonCancellable) { destroyLocked() }
                null
            }
        }
    }

    private fun recordFailure(err: Throwable) {
        consecutiveFailures = (consecutiveFailures + 1).coerceAtMost(8)
        lastError = err.message ?: err::class.simpleName
        val isSyntax = err.message?.contains("SyntaxError", ignoreCase = true) == true
        val backoff = if (isSyntax) {
            (BASE_COOLDOWN_MS * (1L shl (consecutiveFailures - 1).coerceAtMost(3))).coerceAtMost(MAX_COOLDOWN_MS)
        } else {
            (15_000L * consecutiveFailures).coerceAtMost(2 * 60_000L)
        }
        cooldownUntilMs = System.currentTimeMillis() + backoff
    }

    suspend fun invalidate(ifGeneration: Long? = null, clearCooldown: Boolean = false) {
        mutex.withLock {
            if (ifGeneration != null && generation != ifGeneration) return@withLock
            synchronized(videoTokenCache) { videoTokenCache.clear() }
            if (clearCooldown) {
                cooldownUntilMs = 0L
                consecutiveFailures = 0
                lastError = null
            }
            destroyLocked()
        }
    }

    private suspend fun ensureEngineLocked(ctx: Context): Triple<AttestEngine, String, String> {
        val cur = engine
        val curVd = cachedVisitorData
        val curSt = cachedSessionToken
        if (cur != null && !cur.isExpired() && !curVd.isNullOrBlank() && !curSt.isNullOrBlank()) {
            return Triple(cur, curVd, curSt)
        }
        destroyLocked()
        val created = AttestEngine.create(ctx)
        val vd = created.visitorData
        if (vd.isBlank()) {
            withContext(NonCancellable + Dispatchers.Main) { created.close() }
            throw IOException("Attestation page did not supply visitor data")
        }
        val sessionToken = try {
            created.mintToken(vd)
        } catch (e: Throwable) {
            withContext(NonCancellable + Dispatchers.Main) { created.close() }
            throw e
        }
        synchronized(videoTokenCache) { videoTokenCache.clear() }
        generation += 1
        cachedVisitorData = vd
        cachedSessionToken = sessionToken
        engine = created
        return Triple(created, vd, sessionToken)
    }

    private suspend fun destroyLocked() {
        val prev = engine
        engine = null
        cachedVisitorData = null
        cachedSessionToken = null
        if (prev != null) {
            withContext(Dispatchers.Main) { prev.close() }
        }
    }

    private fun fetchTrusted(url: String, jsonBody: String? = null): String {
        var current = url.toHttpUrlOrNull()?.takeIf { it.isHttps && it.host in ALLOWED_HOSTS }
            ?: throw IOException("Disallowed attestation host: $url")
        repeat(6) {
            val rb = Request.Builder()
                .url(current)
                .header("User-Agent", WV_UA)
                .header("Accept", "*/*")
                .header("Accept-Language", "en-US,en;q=0.7")
            if (current.host == "youtube.com" || current.host.endsWith(".youtube.com")) {
                rb.header("Cookie", CONSENT_COOKIE)
            }
            if (jsonBody != null) {
                rb.header("Content-Type", "application/json+protobuf")
                rb.header("x-goog-api-key", INNERTUBE_KEY)
                rb.header("x-user-agent", "grpc-web-javascript/0.1")
                rb.post(jsonBody.toRequestBody())
            }
            http.newCall(rb.build()).execute().use { res ->
                val loc = res.header("Location")?.let { res.request.url.resolve(it) }
                if (res.isRedirect && loc != null) {
                    if (jsonBody != null || !loc.isHttps || loc.host !in ALLOWED_HOSTS) {
                        throw IOException("Unexpected redirect to ${loc.host}")
                    }
                    current = loc
                    return@use
                }
                if (res.code != 200) throw IOException("Attestation HTTP ${res.code}")
                return res.body?.string() ?: throw IOException("Empty attestation response")
            }
        }
        throw IOException("Too many redirects fetching attestation resource")
    }

    private data class PageChallenge(
        val configJson: JSONObject,
        val challengeJson: JSONObject,
        val visitorData: String,
    )

    private fun parsePageChallenge(html: String): PageChallenge {
        val config = JSONObject()
        Regex("ytcfg\\.set\\s*\\(\\s*(?=\\{)").findAll(html).forEach { m ->
            val obj = parseJsObject(extractBracedObject(html, m.range.last + 1))
            val keys = obj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                config.put(k, obj.get(k))
            }
        }
        val visitorData = config.optString("VISITOR_DATA").trim()
        val atnMatch = Regex("window\\.ytAtN\\s*\\(\\s*(?=\\{)").find(html)
            ?: throw IOException("Missing attestation challenge marker")
        val atnObj = parseJsObject(extractBracedObject(html, atnMatch.range.last + 1))
        val rObj = when (val v = atnObj.get("R")) {
            is JSONObject -> v
            is String -> parseJsObject(v)
            else -> throw IOException("Invalid attestation payload")
        }
        val challenge = rObj.getJSONObject("bgChallenge")
        if (challenge.optString("program").isBlank() || challenge.optString("globalName").isBlank()) {
            throw IOException("Incomplete attestation challenge")
        }
        return PageChallenge(config, challenge, visitorData)
    }

    private fun extractBracedObject(src: String, startOffset: Int): String {
        var i = startOffset
        while (i < src.length && src[i].isWhitespace()) i++
        if (src.getOrNull(i) != '{') throw IOException("Expected object start")
        var depth = 0
        var quote: Char? = null
        var esc = false
        for (idx in i until src.length) {
            val ch = src[idx]
            if (quote != null) {
                when {
                    esc -> esc = false
                    ch == '\\' -> esc = true
                    ch == quote -> quote = null
                }
            } else {
                when (ch) {
                    '\'', '"' -> quote = ch
                    '{' -> depth++
                    '}' -> {
                        depth--
                        if (depth == 0) return src.substring(i, idx + 1)
                    }
                }
            }
        }
        throw IOException("Unterminated object")
    }

    private fun parseJsObject(raw: String): JSONObject {
        val sb = StringBuilder(raw.length)
        var quote: Char? = null
        var i = 0
        while (i < raw.length) {
            val ch = raw[i]
            if (quote != null) {
                if (ch == '\\' && i + 1 < raw.length) {
                    val nxt = raw[i + 1]
                    if (nxt == 'x' && i + 3 < raw.length) {
                        sb.append("\\u00").append(raw[i + 2]).append(raw[i + 3])
                        i += 4
                    } else {
                        sb.append(ch).append(nxt)
                        i += 2
                    }
                    continue
                }
                if (ch == quote) quote = null
            } else {
                when (ch) {
                    '\'', '"' -> quote = ch
                    ',' -> {
                        var j = i + 1
                        while (j < raw.length && raw[j].isWhitespace()) j++
                        if (raw.getOrNull(j) == '}' || raw.getOrNull(j) == ']') {
                            i++
                            continue
                        }
                    }
                }
            }
            sb.append(ch)
            i++
        }
        return JSONObject(sb.toString())
    }

    private fun bytesToJsU8(bytes: ByteArray): String =
        "new Uint8Array([${bytes.joinToString(",") { (it.toInt() and 0xFF).toString() }}])"

    private fun parseIntegrity(raw: String): Pair<String, Long> {
        val arr = JSONArray(raw)
        val b64 = arr.getString(0).replace('-', '+').replace('_', '/').replace('.', '=')
        val bytes = Base64.decode(b64, Base64.DEFAULT)
        val lifeSec = arr.getLong(1)
        return bytesToJsU8(bytes) to lifeSec
    }

    private class AttestEngine private constructor(
        private val webView: WebView,
        private val readyCont: CancellableContinuation<AttestEngine>,
    ) {
        private val scope = MainScope()
        private val closed = AtomicBoolean(false)
        private val failed = AtomicBoolean(false)
        private val readyDone = AtomicBoolean(false)
        private val pending = Collections.synchronizedMap(HashMap<String, CancellableContinuation<String>>())
        private var expiresAtMs = 0L
        var visitorData: String = ""
            private set

        fun isExpired(): Boolean = closed.get() || System.currentTimeMillis() >= expiresAtMs

        private val errHandler = CoroutineExceptionHandler { _, t -> fail(t) }

        fun boot() {
            scope.launch(errHandler) {
                val html = withContext(Dispatchers.IO) {
                    webView.context.assets.open("po_token.html").bufferedReader().use { it.readText() }
                }
                val patched = html.replaceFirst("</script>", "\n$BRIDGE.onLoaded()</script>")
                webView.loadDataWithBaseURL("https://www.youtube.com", patched, "text/html", "utf-8", null)
            }
        }

        @JavascriptInterface
        fun onLoaded() {
            scope.launch(errHandler) {
                if (closed.get()) return@launch
                val pageHtml = withContext(Dispatchers.IO) { fetchTrusted(CHALLENGE_PAGE_URL) }
                val page = withContext(Dispatchers.Default) { parsePageChallenge(pageHtml) }
                visitorData = page.visitorData
                val rawUrl = page.challengeJson
                    .getJSONObject("interpreterUrl")
                    .getString("privateDoNotAccessOrElseTrustedResourceUrlWrappedValue")
                val intUrl = if (rawUrl.startsWith("//")) "https:$rawUrl" else rawUrl
                val interpreter = withContext(Dispatchers.IO) { fetchTrusted(intUrl) }
                page.challengeJson.put(
                    "interpreterJavascript",
                    JSONObject().put("privateDoNotAccessOrElseSafeScriptWrappedValue", interpreter),
                )
                val script = """
                    try {
                      globalThis.yt = { config_: ${page.configJson} };
                      var data = ${page.challengeJson};
                      runAttestation(data).then(function(r) {
                        window.__vtSignal = r.signalOutput;
                        $BRIDGE.onAttestReady(r.attestationResponse);
                      }, function(e) {
                        $BRIDGE.onFatal(String(e));
                      });
                    } catch (e) { $BRIDGE.onFatal(String(e)); }
                """.trimIndent()
                webView.evaluateJavascript(script, null)
            }
        }

        @JavascriptInterface
        fun onAttestReady(attestResponse: String) {
            scope.launch(errHandler) {
                if (closed.get()) return@launch
                val body = JSONArray().put(REQUEST_KEY).put(attestResponse).toString()
                val raw = withContext(Dispatchers.IO) { fetchTrusted(GENERATE_IT_URL, body) }
                val (u8, lifeSec) = parseIntegrity(raw)
                val safeLifeMs = ((lifeSec - 600L).coerceAtLeast(300L)) * 1000L
                expiresAtMs = System.currentTimeMillis() + safeLifeMs
                val script = """
                    try {
                      initTokenMinter(window.__vtSignal, $u8).then(function() {
                        $BRIDGE.onReady();
                      }, function(e) {
                        $BRIDGE.onFatal(String(e));
                      });
                    } catch (e) { $BRIDGE.onFatal(String(e)); }
                """.trimIndent()
                webView.evaluateJavascript(script, null)
            }
        }

        @JavascriptInterface
        fun onReady() {
            if (readyDone.compareAndSet(false, true)) {
                readyCont.resume(this)
            }
        }

        @JavascriptInterface
        fun onFatal(msg: String) {
            fail(IOException(msg))
        }

        suspend fun mintToken(identifier: String): String = withContext(Dispatchers.Main) {
            suspendCancellableCoroutine { cont ->
                pending[identifier] = cont
                cont.invokeOnCancellation { pending.remove(identifier) }
                val arg = bytesToJsU8(identifier.toByteArray(Charsets.UTF_8))
                val safeId = JSONObject.quote(identifier)
                webView.evaluateJavascript(
                    """
                    try {
                      mintPlaybackToken($arg).then(function(u8) {
                        $BRIDGE.onMintOk($safeId, u8.join(","));
                      }, function(e) {
                        $BRIDGE.onMintErr($safeId, String(e));
                      });
                    } catch (e) { $BRIDGE.onMintErr($safeId, String(e)); }
                    """.trimIndent(),
                    null,
                )
            }
        }

        @JavascriptInterface
        fun onMintOk(id: String, csv: String) {
            val bytes = csv.split(',').mapNotNull { it.trim().toIntOrNull()?.toByte() }.toByteArray()
            val tok = Base64.encodeToString(bytes, Base64.NO_WRAP or Base64.URL_SAFE)
            pending.remove(id)?.resume(tok)
        }

        @JavascriptInterface
        fun onMintErr(id: String, err: String) {
            pending.remove(id)?.resumeWithException(IOException(err))
        }

        private fun fail(err: Throwable) {
            if (!failed.compareAndSet(false, true)) return
            scope.launch(Dispatchers.Main) { close() }
            if (readyDone.compareAndSet(false, true)) {
                readyCont.resumeWithException(err)
            }
        }

        fun close() {
            if (!closed.compareAndSet(false, true)) return
            scope.cancel()
            val waiting = synchronized(pending) {
                pending.values.toList().also { pending.clear() }
            }
            waiting.forEach { it.resumeWithException(IOException("Token engine closed")) }
            webView.clearHistory()
            webView.loadUrl("about:blank")
            webView.onPause()
            webView.removeAllViews()
            webView.destroy()
        }

        companion object {
            suspend fun create(ctx: Context): AttestEngine = withContext(Dispatchers.Main) {
                suspendCancellableCoroutine { cont ->
                    lateinit var eng: AttestEngine
                    val wv = WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.userAgentString = WV_UA
                        settings.blockNetworkLoads = true
                        webChromeClient = object : WebChromeClient() {
                            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                                if (!eng.closed.get() &&
                                    m.messageLevel() == ConsoleMessage.MessageLevel.ERROR &&
                                    m.message().contains("Uncaught")
                                ) {
                                    eng.fail(IOException("WebView JS error: ${m.message()}"))
                                }
                                return super.onConsoleMessage(m)
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun onRenderProcessGone(
                                view: WebView,
                                detail: RenderProcessGoneDetail,
                            ): Boolean {
                                eng.fail(IOException("WebView renderer exited"))
                                return true
                            }
                        }
                    }
                    eng = AttestEngine(wv, cont)
                    cont.invokeOnCancellation { wv.post(eng::close) }
                    wv.addJavascriptInterface(eng, BRIDGE)
                    eng.boot()
                }
            }
        }
    }
}
