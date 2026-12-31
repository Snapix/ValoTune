package com.snapix.valotune

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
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
 * 0.27.3 paired with on-device Web Proof-of-Origin tokens. Probes candidates concurrently
 * past YouTube's 1 MB CDN gate (`contentLength - 1`) without treating timeouts as verified.
 */
object ValoStreamResolver {
    private const val UNCHECKED_PREFIX_BYTES = 1_000_000L
    private const val WEB_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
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
    private const val MWEB_UA =
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"

    private val http = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .callTimeout(10, TimeUnit.SECONDS)
        .build()

    @Volatile
    private var initialized = false

    fun init(context: Context) {
        ValoPoTokenEngine.init(context)
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            NewPipe.init(OkHttpNpDownloader(http))
            YoutubeStreamExtractor.setPoTokenProvider(
                PoTokenProvider { videoId ->
                    // Never block NewPipeExtractor for 40s on cold WebView startup during track switch:
                    // use warmed tokens immediately, or wait briefly if engine is warm.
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

    private fun headersForStreamUrl(url: String): Map<String, String> {
        val cParam = url.toHttpUrlOrNull()?.queryParameter("c")?.uppercase().orEmpty()
        return when {
            cParam.startsWith("WEB_REMIX") -> mapOf(
                "User-Agent" to WEB_UA,
                "Origin" to "https://music.youtube.com",
                "Referer" to "https://music.youtube.com/",
            )
            cParam.startsWith("MWEB") -> mapOf(
                "User-Agent" to MWEB_UA,
                "Origin" to "https://m.youtube.com",
                "Referer" to "https://m.youtube.com/",
            )
            cParam.startsWith("WEB") || cParam.startsWith("TV") -> mapOf(
                "User-Agent" to WEB_UA,
                "Origin" to "https://www.youtube.com",
                "Referer" to "https://www.youtube.com/",
            )
            cParam.startsWith("IOS_MUSIC") -> mapOf("User-Agent" to IOS_MUSIC_UA)
            cParam.startsWith("IOS") -> mapOf("User-Agent" to IOS_UA)
            cParam.startsWith("ANDROID_VR") -> mapOf("User-Agent" to ANDROID_VR_UA)
            cParam.startsWith("ANDROID_MUSIC") -> mapOf("User-Agent" to ANDROID_MUSIC_UA)
            cParam.startsWith("ANDROID") -> mapOf("User-Agent" to ANDROID_UA)
            else -> mapOf("User-Agent" to WEB_UA)
        }
    }

    private fun probeLastByte(url: String, headers: Map<String, String>, contentLength: Long): Int {
        val pos = if (contentLength > UNCHECKED_PREFIX_BYTES) contentLength - 1L else UNCHECKED_PREFIX_BYTES
        val rb = okhttp3.Request.Builder().url(url)
        headers.forEach { (k, v) -> rb.header(k, v) }
        rb.header("Range", "bytes=$pos-$pos")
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
            "saver" -> streams.sortedWith(compareBy<AudioStream> { br(it).let { b -> if (b > 0) b else Int.MAX_VALUE } }.thenByDescending(codecRank))
            "balanced" -> streams.sortedBy { kotlin.math.abs(br(it) - 128) }
            else -> streams.sortedWith(compareByDescending(codecRank).thenByDescending(br))
        }
    }

    private fun buildPayload(
        url: String,
        headers: Map<String, String>,
        stream: AudioStream,
        probeCode: Int,
    ): Map<String, Any> {
        val clen = stream.itagItem?.contentLength ?: 0L
        val mime = stream.format?.mimeType ?: "audio/webm"
        val ext = if (mime.contains("mp4") || mime.contains("m4a")) "m4a" else "webm"
        val expireSec = url.toHttpUrlOrNull()?.queryParameter("expire")?.toLongOrNull()
        val ttlSec = if (expireSec != null) {
            (expireSec - System.currentTimeMillis() / 1000L - 120L).coerceAtLeast(300L)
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
            "source" to "NewPipe",
        )
    }

    suspend fun resolve(
        videoId: String,
        forceRefresh: Boolean = false,
        quality: String = "high",
    ): Map<String, Any> {
        if (forceRefresh) {
            ValoPoTokenEngine.invalidate(clearCooldown = true)
            ValoPoTokenEngine.warmUpAsync()
        }
        var lastError: Exception? = null
        val maxAttempts = if (forceRefresh) 2 else 1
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

                // Prefer already-warmed tokens so we don't stall for 18-40s on a track switch.
                val tokens = ValoPoTokenEngine.peekWarmTokens(videoId)
                    ?: ValoPoTokenEngine.mint(videoId, allowColdStart = false)

                val probeTargets = buildList {
                    for (stream in candidates.take(4)) {
                        val baseUrl = stream.content
                        val baseHeaders = headersForStreamUrl(baseUrl)
                        val cParam = baseUrl.toHttpUrlOrNull()?.queryParameter("c")?.uppercase().orEmpty()
                        val isWebClient = cParam.startsWith("WEB") || cParam.startsWith("MWEB") || cParam.startsWith("TV")
                        add(Triple(stream, baseUrl, baseHeaders))
                        if (isWebClient && tokens != null && !baseUrl.contains("pot=")) {
                            add(Triple(stream, withPoToken(baseUrl, tokens.videoToken), baseHeaders))
                            add(Triple(stream, withPoToken(baseUrl, tokens.sessionToken), baseHeaders))
                        }
                    }
                }.distinctBy { it.second }

                // Probe candidates concurrently for fast response.
                val results = coroutineScope {
                    probeTargets.map { (stream, u, headers) ->
                        async(Dispatchers.IO) {
                            val clen = stream.itagItem?.contentLength ?: 0L
                            val code = probeLastByte(u, headers, clen)
                            Triple(stream, Pair(u, headers), code)
                        }
                    }.awaitAll()
                }

                val verified = results.firstOrNull { it.third in 200..299 }
                if (verified != null) {
                    return buildPayload(verified.second.first, verified.second.second, verified.first, verified.third)
                }

                val timedOut = results.firstOrNull { it.third == -1 }
                if (timedOut != null) {
                    return buildPayload(timedOut.second.first, timedOut.second.second, timedOut.first, timedOut.third)
                }

                // Trigger background refresh for next request without blocking this one forever.
                if (attempt == 0) {
                    ValoPoTokenEngine.invalidate(tokens?.generation)
                    ValoPoTokenEngine.warmUpAsync()
                }
                lastError = IOException("All resolved audio candidates were rejected past 1 MB (HTTP 403)")
            } catch (e: Exception) {
                lastError = e
                if (attempt == 0 && maxAttempts > 1) {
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
