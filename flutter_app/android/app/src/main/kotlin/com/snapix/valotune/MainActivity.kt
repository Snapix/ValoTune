package com.snapix.valotune

import android.app.UiModeManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import com.ryanheise.audioservice.AudioServiceActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AudioServiceActivity() {
    private val resolverScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        ValoStreamResolver.init(applicationContext)

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "com.snapix.valotune/device"
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "isTv" -> {
                    val uiMode = getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
                    val isTvMode = uiMode?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
                    val hasLeanback = packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
                    result.success(isTvMode || hasLeanback)
                }
                else -> result.notImplemented()
            }
        }

        MethodChannel(
            flutterEngine.dartExecutor.binaryMessenger,
            "com.snapix.valotune/stream_resolver"
        ).setMethodCallHandler { call, result ->
            when (call.method) {
                "resolveStream" -> {
                    val videoId = call.argument<String>("videoId")?.trim().orEmpty()
                    val forceRefresh = call.argument<Boolean>("forceRefresh") ?: false
                    val allowColdToken = call.argument<Boolean>("allowColdToken") ?: false
                    val quality = call.argument<String>("quality")?.trim()?.lowercase() ?: "high"
                    if (videoId.isEmpty()) {
                        result.error("bad_args", "videoId is required", null)
                        return@setMethodCallHandler
                    }
                    resolverScope.launch {
                        try {
                            val data = ValoStreamResolver.resolve(videoId, forceRefresh, quality, allowColdToken)
                            withContext(Dispatchers.Main) {
                                result.success(data)
                            }
                        } catch (e: Exception) {
                            withContext(Dispatchers.Main) {
                                result.error("resolve_failed", e.message ?: "Stream resolution failed", null)
                            }
                        }
                    }
                }
                "warmUp" -> {
                    ValoPoTokenEngine.warmUpAsync()
                    result.success(true)
                }
                "getDiagnostics" -> {
                    result.success(ValoPoTokenEngine.statusSummary())
                }
                "invalidateTokens" -> {
                    resolverScope.launch {
                        ValoPoTokenEngine.invalidate(clearCooldown = true)
                        ValoPoTokenEngine.warmUpAsync()
                        withContext(Dispatchers.Main) { result.success(null) }
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    override fun onDestroy() {
        resolverScope.cancel()
        super.onDestroy()
    }
}
