package com.snapix.valotune

import android.content.Context
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request as NpRequest
import org.schabi.newpipe.extractor.downloader.Response as NpResponse
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException
import org.schabi.newpipe.extractor.services.youtube.PoTokenProvider
import org.schabi.newpipe.extractor.services.youtube.PoTokenResult
import org.schabi.newpipe.extractor.services.youtube.extractors.YoutubeStreamExtractor
import org.schabi.newpipe.extractor.stream.AudioStream
import org.schabi.newpipe.extractor.stream.DeliveryMethod
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Resolves full-length YouTube audio streams on Android & Android TV via NewPipeExtractor
 * 0.27.3 with ArchiveTune-aligned client header profiles (`User-Agent`, `Origin`, `Referer`)
 * and sequential Range verification (avoids 12-way burst throttling and false 416 errors).
 */
object ValoStreamResolver {
    private const val UNCHECKED_PREFIX_BYTES = 1_000_000L
    private const val WEB_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    private const val MWEB_UA =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
    private const val IOS_UA =
        "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"
    private const val IOS_MUSIC_UA =
        "com.google.ios.youtubemusic/7.17.0 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"
    private const val ANDROID_UA =
        "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip"
    private const val ANDROID_VR_UA =
        "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip"
    private const val ANDROID_MUSIC_UA =
        "com.google.android.apps.youtube.music/8.10.52 (Linux; U; Android 14) gzip"
    private const val VISIONOS_UA =
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

    private val http = OkHttpClient.Builder()
        .connectTimeout(7, TimeUnit.SECONDS)
        .readTimeout(9, TimeUnit.SECONDS)
        .callTimeout(12, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var initialized = false

    @Volatile
    private var acceptedBinding: Pair<Long, String>? = null

    fun init(context: Context) {
        ValoPoTokenEngine.init(context)
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            NewPipe.init(OkHttpNpDownloader(http))
            YoutubeStreamExtractor.setPoTokenProvider(
                PoTokenProvider { videoId ->
                    val tokens = ValoPoTokenEngine.peekWarmTokens(videoId)
                        ?: runBlocking { ValoPoTokenEngine.mint(videoId, allowColdStart = false) }
                        ?: return@PoTokenProvider null
                    PoTokenResult(tokens.visitorData, tokens.videoToken, tokens.videoToken)
                },
            )
            initialized = true
        }
        ValoPoTokenEngine.warmUpAsync()
    }

    /**
     * Exact StreamClientUtils-style header profile for a YouTube media URL.
     */
    private fun headersForStreamUrl(url: String): Map<String, String> {
        val cParam = url.toHttpUrlOrNull()?.queryParameter("c")?.uppercase().orEmpty()
        return when {
            cParam == "WEB_REMIX" -> mapOf(
                "User-Agent" to WEB_UA,
                "Origin" to "https://music.youtube.com",
                "Referer" to "https://music.youtube.com/",
            )
            cParam == "MWEB" -> mapOf(
                "User-Agent" to MWEB_UA,
                "Origin" to "https://m.youtube.com",
                "Referer" to "https://m.youtube.com/",
            )
            cParam.startsWith("TVHTML5") -> mapOf(
                "User-Agent" to WEB_UA,
                "Origin" to "https://www.youtube.com",
                "Referer" to "https://www.youtube.com/tv",
            )
            cParam.startsWith("WEB") -> mapOf(
                "User-Agent" to WEB_UA,
                "Origin" to "https://www.youtube.com",
                "Referer" to "https://www.youtube.com/",
            )
            cParam == "IOS_MUSIC" -> mapOf("User-Agent" to IOS_MUSIC_UA)
            cParam.startsWith("IOS") -> mapOf("User-Agent" to IOS_UA)
            cParam.startsWith("VISIONOS") -> mapOf("User-Agent" to VISIONOS_UA)
            cParam.startsWith("ANDROID_VR") -> mapOf("User-Agent" to ANDROID_VR_UA)
            cParam == "ANDROID_MUSIC" -> mapOf("User-Agent" to ANDROID_MUSIC_UA)
            cParam.startsWith("ANDROID") -> mapOf("User-Agent" to ANDROID_UA)
            else -> mapOf("User-Agent" to ANDROID_VR_UA)
        }
    }

    private fun isWebLikeClient(cParam: String): Boolean {
        val upper = cParam.uppercase()
        return upper.startsWith("WEB") || upper.startsWith("MWEB") || upper.startsWith("TV")
    }

    /**
     * Probes the exact range checked by ArchiveTune's GvsPoTokenVerifier:
     * - If length is 1..1MB, the prefix fits within YouTube's unchecked range (probe byte 0-1).
     * - If length > 1MB, probe the last byte (`contentLength - 1`).
     * - If length is unknown (0), probe byte `0-1` so short tracks never trigger false HTTP 416.
     */
    private fun probeRange(url: String, headers: Map<String, String>, contentLength: Long): Int {
        val pos = when {
            contentLength > UNCHECKED_PREFIX_BYTES -> contentLength - 1L
            else -> 0L
        }
        val endPos = if (pos == 0L && contentLength <= 0L) 1L else pos
        val rb = okhttp3.Request.Builder().url(url)
        headers.forEach { (k, v) -> rb.header(k, v) }
        rb.header("Range", "bytes=$pos-$endPos")
        return try {
            http.newCall(rb.build()).execute().use { it.code }
        } catch (_: Exception) {
            -1
        }
    }

    private fun withPoToken(url: String, token: String): String {
        val parsed = url.toHttpUrlOrNull() ?: return url
        return parsed.newBuilder().setQueryParameter("pot", token).build().toString()
    }

    private fun sortByQuality(streams: List<AudioStream>, quality: String): List<AudioStream> {
        val br = { s: AudioStream -> s.averageBitrate.coerceAtLeast(s.bitrate) }
        val codecRank = { s: AudioStream ->
            val mime = s.format?.mimeType?.lowercase().orEmpty()
            if (mime.contains("opus") || mime.contains("webm")) 2
            else if (mime.contains("mp4") || mime.contains("m4a")) 1
            else 0
        }
        return when (quality) {
            "saver" -> streams.sortedWith(
                compareBy<AudioStream> { br(it).let { b -> if (b > 0) b else Int.MAX_VALUE } }
                    .thenByDescending(codecRank),
            )
            "balanced" -> streams.sortedBy { kotlin.math.abs(br(it) - 128) }
            else -> streams.sortedWith(compareByDescending(codecRank).thenByDescending(br))
        }
    }

    private fun buildPayload(
        url: String,
        headers: Map<String, String>,
        stream: AudioStream,
        probeCode: Int,
        source: String = "NewPipe",
    ): Map<String, Any> {
        val parsedLen = stream.itagItem?.contentLength ?: 0L
        val urlLen = url.toHttpUrlOrNull()?.queryParameter("clen")?.toLongOrNull() ?: 0L
        val clen = if (parsedLen > 0L) parsedLen else urlLen
        val mime = stream.format?.mimeType ?: "audio/webm"
        val ext = if (mime.contains("mp4") || mime.contains("m4a")) "m4a" else "webm"
        val expireSec = url.toHttpUrlOrNull()?.queryParameter("expire")?.toLongOrNull()
        val ttlSec = if (expireSec != null) {
            (expireSec - System.currentTimeMillis() / 1000L - 60L).coerceAtLeast(180L)
        } else {
            3600L
        }
        return mapOf(
            "url" to url,
            "headers" to headers,
            "userAgent" to (headers["User-Agent"] ?: WEB_UA),
            "mimeType" to mime,
            "ext" to ext,
            "contentLength" to clen,
            "expiresInSeconds" to ttlSec,
            "probeCode" to probeCode,
            "directOk" to (probeCode in 200..299),
            "source" to source,
        )
    }

    suspend fun resolve(
        videoId: String,
        forceRefresh: Boolean = false,
        quality: String = "high",
        allowColdToken: Boolean = false,
    ): Map<String, Any> {
        if (forceRefresh) {
            acceptedBinding = null
            ValoPoTokenEngine.invalidate(clearCooldown = true)
            ValoPoTokenEngine.warmUpAsync()
        }
        var lastError: Exception? = null
        val maxAttempts = if (forceRefresh || allowColdToken) 2 else 1
        repeat(maxAttempts) { attempt ->
            try {
                val extractor = ServiceList.YouTube.getStreamExtractor("https://www.youtube.com/watch?v=$videoId")
                extractor.fetchPage()
                val raw = extractor.audioStreams
                    .filter { it.isUrl && it.deliveryMethod == DeliveryMethod.PROGRESSIVE_HTTP && it.content.isNotBlank() }
                val candidates = sortByQuality(raw, quality)
                if (candidates.isEmpty()) {
                    throw IOException("No progressive audio streams returned for $videoId")
                }

                val tokens = ValoPoTokenEngine.peekWarmTokens(videoId)
                    ?: ValoPoTokenEngine.mint(
                        videoId,
                        allowColdStart = allowColdToken || (forceRefresh && attempt == 1),
                    )

                // Verify candidates sequentially (stop on first HTTP 200–299) to avoid CDN throttling.
                var timedOutCandidate: Map<String, Any>? = null
                for (stream in candidates.take(4)) {
                    val baseUrl = stream.content
                    val parsedLen = stream.itagItem?.contentLength ?: 0L
                    val urlLen = baseUrl.toHttpUrlOrNull()?.queryParameter("clen")?.toLongOrNull() ?: 0L
                    val clen = if (parsedLen > 0L) parsedLen else urlLen
                    val baseHeaders = headersForStreamUrl(baseUrl)
                    val cParam = baseUrl.toHttpUrlOrNull()?.queryParameter("c").orEmpty()
                    val webClient = isWebLikeClient(cParam)
                    val isSabr = baseUrl.toHttpUrlOrNull()?.queryParameter("sabr") == "1"
                    if (isSabr) continue

                    // Skip token probing when file fits inside 1 MB prefix (ArchiveTune behavior).
                    if (clen in 1L..UNCHECKED_PREFIX_BYTES) {
                        val chosenUrl = if (webClient && tokens != null && !baseUrl.contains("pot=")) {
                            withPoToken(baseUrl, tokens.videoToken)
                        } else {
                            baseUrl
                        }
                        return buildPayload(chosenUrl, baseHeaders, stream, 206)
                    }

                    val urlsToTry = buildList {
                        if (webClient && tokens != null && !baseUrl.contains("pot=")) {
                            val cached = acceptedBinding
                            if (cached != null && cached.first == tokens.generation) {
                                add(
                                    if (cached.second == "session") "session" to withPoToken(baseUrl, tokens.sessionToken)
                                    else "video" to withPoToken(baseUrl, tokens.videoToken),
                                )
                            }
                            add("video" to withPoToken(baseUrl, tokens.videoToken))
                            add("session" to withPoToken(baseUrl, tokens.sessionToken))
                        }
                        add("direct" to baseUrl)
                    }.distinctBy { it.second }

                    for ((binding, testUrl) in urlsToTry) {
                        val code = probeRange(testUrl, baseHeaders, clen)
                        if (code in 200..299) {
                            if (tokens != null && binding != "direct") {
                                acceptedBinding = tokens.generation to binding
                            }
                            return buildPayload(testUrl, baseHeaders, stream, code)
                        }
                        if (code == -1 && timedOutCandidate == null) {
                            timedOutCandidate = buildPayload(testUrl, baseHeaders, stream, code)
                        }
                        if (code != 403 && code != -1 && code != 416) {
                            // Non-403 failure (e.g. 404/410) — skip other tokens on this same URL.
                            break
                        }
                    }
                }

                if (timedOutCandidate != null) {
                    return timedOutCandidate
                }

                if (attempt == 0) {
                    acceptedBinding = null
                    ValoPoTokenEngine.invalidate(tokens?.generation)
                    ValoPoTokenEngine.warmUpAsync()
                }
                lastError = IOException("All audio candidates rejected (HTTP 403)")
            } catch (e: Exception) {
                lastError = e
                if (attempt == 0 && maxAttempts > 1) {
                    acceptedBinding = null
                    ValoPoTokenEngine.invalidate()
                }
            }
        }
        throw lastError ?: IOException("Unable to resolve audio stream for $videoId")
    }

    private class OkHttpNpDownloader(private val client: OkHttpClient) : Downloader() {
        override fun execute(request: NpRequest): NpResponse {
            val rb = okhttp3.Request.Builder().url(request.url())
            var hasUa = false
            request.headers().forEach { (k, values) ->
                if (k.equals("User-Agent", ignoreCase = true)) hasUa = true
                values.forEach { v -> rb.addHeader(k, v) }
            }
            if (!hasUa) {
                rb.header("User-Agent", WEB_UA)
            }
            val method = request.httpMethod()
            val bodyBytes = request.dataToSend()
            val body = bodyBytes?.toRequestBody(
                request.headers()["Content-Type"]?.firstOrNull()?.toMediaTypeOrNull(),
            )
            when (method.uppercase()) {
                "POST" -> rb.post(body ?: ByteArray(0).toRequestBody(null))
                "HEAD" -> rb.head()
                "GET" -> rb.get()
                else -> rb.method(method, body)
            }
            client.newCall(rb.build()).execute().use { res ->
                if (res.code == 429) {
                    throw ReCaptchaException("reCaptcha challenge requested", request.url())
                }
                val respBody = res.body?.string().orEmpty()
                return NpResponse(
                    res.code,
                    res.message,
                    res.headers.toMultimap(),
                    respBody,
                    res.request.url.toString(),
                )
            }
        }
    }
}
