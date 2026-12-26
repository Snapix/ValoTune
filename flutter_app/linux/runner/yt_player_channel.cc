#include "yt_player_channel.h"

#include <jsc/jsc.h>
#include <webkit2/webkit2.h>

#include <cmath>
#include <cstdlib>
#include <string>

struct _YtPlayerChannel {
  FlMethodChannel* method_channel;
  GtkOverlay* overlay;  // weak ref owned by window
  WebKitWebView* webview;
  bool ready;
  bool destroyed;
  std::string pending_video_id;
  double pending_start;
  bool pending_play;
  bool has_pending;
};

static const char* kChannelName = "com.snapix.valotune/yt_player";
static const char* kBaseUri = "https://valotune.vercel.app/";

static const char* kPlayerHtml = R"HTML(<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<style>html,body,#p{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:transparent;}</style>
</head>
<body>
<div id="p"></div>
<script>
(function() {
  var player = null;
  var apiReady = false;
  var playerReady = false;
  var pendingLoad = null;
  var currentVideoId = '';
  var desiredVolume = 70;
  var tickTimer = null;

  function emit(obj) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.vt) {
        window.webkit.messageHandlers.vt.postMessage(JSON.stringify(obj));
      }
    } catch (_) {}
  }

  function safeTime() {
    try {
      var t = player && player.getCurrentTime ? player.getCurrentTime() : 0;
      return isFinite(t) && t > 0 ? t : 0;
    } catch (_) { return 0; }
  }

  function safeDur() {
    try {
      var d = player && player.getDuration ? player.getDuration() : 0;
      return isFinite(d) && d > 0 ? d : 0;
    } catch (_) { return 0; }
  }

  function safeState() {
    try {
      return player && player.getPlayerState ? player.getPlayerState() : -1;
    } catch (_) { return -1; }
  }

  function startTick() {
    if (tickTimer) return;
    tickTimer = setInterval(function() {
      if (!playerReady) return;
      var st = safeState();
      if (st === 1 || st === 3) {
        emit({ ev: 'tick', state: st, time: safeTime(), duration: safeDur(), videoId: currentVideoId });
      }
    }, 250);
  }

  function applyPending() {
    if (!playerReady || !pendingLoad) return;
    var p = pendingLoad;
    pendingLoad = null;
    currentVideoId = p.videoId || '';
    try {
      player.setVolume(desiredVolume);
      if (p.play) {
        player.loadVideoById({ videoId: currentVideoId, startSeconds: p.start || 0 });
      } else {
        player.cueVideoById({ videoId: currentVideoId, startSeconds: p.start || 0 });
      }
    } catch (e) {
      emit({ ev: 'error', code: -1, videoId: currentVideoId });
    }
  }

  window.vtLoad = function(videoId, startSeconds, playNow) {
    currentVideoId = videoId || '';
    pendingLoad = { videoId: currentVideoId, start: startSeconds || 0, play: !!playNow };
    applyPending();
  };
  window.vtPlay = function() {
    if (playerReady && player) { try { player.playVideo(); } catch (_) {} }
  };
  window.vtPause = function() {
    if (playerReady && player) { try { player.pauseVideo(); } catch (_) {} }
  };
  window.vtStop = function() {
    pendingLoad = null;
    if (playerReady && player) { try { player.stopVideo(); } catch (_) {} }
  };
  window.vtSeek = function(sec) {
    if (playerReady && player) { try { player.seekTo(Math.max(0, sec || 0), true); } catch (_) {} }
  };
  window.vtSetVolume = function(vol) {
    desiredVolume = Math.max(0, Math.min(100, vol || 0));
    if (playerReady && player) {
      try {
        player.setVolume(desiredVolume);
        if (desiredVolume <= 0) player.mute(); else player.unMute();
      } catch (_) {}
    }
  };

  function createPlayer() {
    if (player || !window.YT || !window.YT.Player) return;
    player = new YT.Player('p', {
      width: '200',
      height: '200',
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: 'https://valotune.vercel.app'
      },
      events: {
        onReady: function() {
          playerReady = true;
          try { player.setVolume(desiredVolume); } catch (_) {}
          emit({ ev: 'ready' });
          startTick();
          applyPending();
        },
        onStateChange: function(e) {
          emit({ ev: 'state', state: e.data, time: safeTime(), duration: safeDur(), videoId: currentVideoId });
        },
        onError: function(e) {
          emit({ ev: 'error', code: e.data || -1, videoId: currentVideoId });
        }
      }
    });
  }

  window.onYouTubeIframeAPIReady = function() {
    apiReady = true;
    createPlayer();
  };

  var tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  tag.async = true;
  tag.onerror = function() {
    emit({ ev: 'error', code: -2, videoId: currentVideoId });
  };
  document.head.appendChild(tag);
})();
</script>
</body>
</html>
)HTML";

static std::string js_escape(const std::string& input) {
  std::string out;
  out.reserve(input.size() + 4);
  for (char c : input) {
    switch (c) {
      case '\\': out += "\\\\"; break;
      case '\'': out += "\\'"; break;
      case '"': out += "\\\""; break;
      case '\n': out += "\\n"; break;
      case '\r': out += "\\r"; break;
      default: out += c; break;
    }
  }
  return out;
}

static void eval_js(YtPlayerChannel* self, const std::string& script) {
  if (!self || self->destroyed || !self->webview) return;
  webkit_web_view_evaluate_javascript(
      self->webview, script.c_str(), static_cast<gssize>(script.size()),
      nullptr, nullptr, nullptr, nullptr, nullptr);
}

static void on_script_message(WebKitUserContentManager* /*manager*/,
                              WebKitJavascriptResult* result,
                              gpointer user_data) {
  auto* self = static_cast<YtPlayerChannel*>(user_data);
  if (!self || self->destroyed || !self->method_channel) return;

  JSCValue* val = webkit_javascript_result_get_js_value(result);
  if (!val || !jsc_value_is_string(val)) return;

  gchar* json_str = jsc_value_to_string(val);
  if (!json_str) return;

  std::string payload(json_str);
  g_free(json_str);

  if (payload.find("\"ev\":\"ready\"") != std::string::npos) {
    self->ready = true;
    if (self->has_pending) {
      self->has_pending = false;
      std::string cmd = "window.vtLoad('" + js_escape(self->pending_video_id) +
                        "'," + std::to_string(self->pending_start) + "," +
                        (self->pending_play ? "true" : "false") + ");";
      eval_js(self, cmd);
    }
  }

  g_autoptr(FlValue) arg = fl_value_new_string(payload.c_str());
  fl_method_channel_invoke_method(self->method_channel, "event", arg, nullptr,
                                  nullptr, nullptr);
}

static void ensure_webview(YtPlayerChannel* self) {
  if (self->webview || self->destroyed || !self->overlay) return;

  WebKitUserContentManager* ucm = webkit_user_content_manager_new();
  webkit_user_content_manager_register_script_message_handler(ucm, "vt");
  g_signal_connect(ucm, "script-message-received::vt",
                   G_CALLBACK(on_script_message), self);

  GtkWidget* widget = webkit_web_view_new_with_user_content_manager(ucm);
  g_object_unref(ucm);

  self->webview = WEBKIT_WEB_VIEW(widget);

  WebKitSettings* settings = webkit_web_view_get_settings(self->webview);
  webkit_settings_set_media_playback_requires_user_gesture(settings, FALSE);
  webkit_settings_set_enable_javascript(settings, TRUE);
  webkit_settings_set_enable_media_stream(settings, FALSE);
  webkit_settings_set_enable_webgl(settings, FALSE);
  webkit_settings_set_enable_developer_extras(settings, FALSE);

  GdkRGBA transparent = {0.0, 0.0, 0.0, 0.0};
  webkit_web_view_set_background_color(self->webview, &transparent);

  // Keep WebKit mapped at minimal size with click-through & near-zero opacity
  // so GTK/Wayland keeps JS timers and GStreamer audio active without stealing
  // input or visually covering the Flutter UI.
  gtk_widget_set_size_request(widget, 2, 2);
  gtk_widget_set_halign(widget, GTK_ALIGN_START);
  gtk_widget_set_valign(widget, GTK_ALIGN_START);
  gtk_widget_set_can_focus(widget, FALSE);
  gtk_widget_set_opacity(widget, 0.01);
  gtk_widget_show(widget);

  gtk_overlay_add_overlay(self->overlay, widget);
  gtk_overlay_set_overlay_pass_through(self->overlay, widget, TRUE);

  webkit_web_view_load_html(self->webview, kPlayerHtml, kBaseUri);
}

static void method_call_cb(FlMethodChannel* /*channel*/,
                           FlMethodCall* method_call,
                           gpointer user_data) {
  auto* self = static_cast<YtPlayerChannel*>(user_data);
  const gchar* method = fl_method_call_get_name(method_call);
  FlValue* args = fl_method_call_get_args(method_call);

  g_autoptr(FlMethodResponse) response = nullptr;

  if (g_strcmp0(method, "init") == 0) {
    ensure_webview(self);
    g_autoptr(FlValue) ok = fl_value_new_bool(self->webview != nullptr);
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(ok));
  } else if (g_strcmp0(method, "load") == 0 &&
             args != nullptr && fl_value_get_type(args) == FL_VALUE_TYPE_MAP) {
    ensure_webview(self);
    FlValue* vid_val = fl_value_lookup_string(args, "videoId");
    FlValue* start_val = fl_value_lookup_string(args, "startSeconds");
    FlValue* play_val = fl_value_lookup_string(args, "play");

    std::string vid = (vid_val && fl_value_get_type(vid_val) == FL_VALUE_TYPE_STRING)
                          ? fl_value_get_string(vid_val)
                          : "";
    double start_sec = 0.0;
    if (start_val) {
      if (fl_value_get_type(start_val) == FL_VALUE_TYPE_FLOAT) {
        start_sec = fl_value_get_float(start_val);
      } else if (fl_value_get_type(start_val) == FL_VALUE_TYPE_INT) {
        start_sec = static_cast<double>(fl_value_get_int(start_val));
      }
    }
    bool play_now = (play_val && fl_value_get_type(play_val) == FL_VALUE_TYPE_BOOL)
                        ? fl_value_get_bool(play_val)
                        : true;
    if (!std::isfinite(start_sec) || start_sec < 0.0) start_sec = 0.0;

    if (!self->ready) {
      self->pending_video_id = vid;
      self->pending_start = start_sec;
      self->pending_play = play_now;
      self->has_pending = true;
    } else {
      std::string cmd = "window.vtLoad('" + js_escape(vid) + "'," +
                        std::to_string(start_sec) + "," +
                        (play_now ? "true" : "false") + ");";
      eval_js(self, cmd);
    }
    g_autoptr(FlValue) ok = fl_value_new_bool(TRUE);
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(ok));
  } else if (g_strcmp0(method, "play") == 0) {
    eval_js(self, "window.vtPlay && window.vtPlay();");
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(nullptr));
  } else if (g_strcmp0(method, "pause") == 0) {
    eval_js(self, "window.vtPause && window.vtPause();");
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(nullptr));
  } else if (g_strcmp0(method, "stop") == 0) {
    self->has_pending = false;
    eval_js(self, "window.vtStop && window.vtStop();");
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(nullptr));
  } else if (g_strcmp0(method, "seek") == 0 &&
             args != nullptr && fl_value_get_type(args) == FL_VALUE_TYPE_MAP) {
    FlValue* sec_val = fl_value_lookup_string(args, "seconds");
    double sec = 0.0;
    if (sec_val) {
      if (fl_value_get_type(sec_val) == FL_VALUE_TYPE_FLOAT) {
        sec = fl_value_get_float(sec_val);
      } else if (fl_value_get_type(sec_val) == FL_VALUE_TYPE_INT) {
        sec = static_cast<double>(fl_value_get_int(sec_val));
      }
    }
    if (!std::isfinite(sec) || sec < 0.0) sec = 0.0;
    eval_js(self, "window.vtSeek && window.vtSeek(" + std::to_string(sec) + ");");
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(nullptr));
  } else if (g_strcmp0(method, "setVolume") == 0 &&
             args != nullptr && fl_value_get_type(args) == FL_VALUE_TYPE_MAP) {
    FlValue* vol_val = fl_value_lookup_string(args, "volume");
    double vol = 70.0;
    if (vol_val) {
      if (fl_value_get_type(vol_val) == FL_VALUE_TYPE_FLOAT) {
        vol = fl_value_get_float(vol_val);
      } else if (fl_value_get_type(vol_val) == FL_VALUE_TYPE_INT) {
        vol = static_cast<double>(fl_value_get_int(vol_val));
      }
    }
    if (!std::isfinite(vol)) vol = 70.0;
    if (vol < 0.0) vol = 0.0;
    if (vol > 100.0) vol = 100.0;
    eval_js(self, "window.vtSetVolume && window.vtSetVolume(" + std::to_string(vol) + ");");
    response = FL_METHOD_RESPONSE(fl_method_success_response_new(nullptr));
  } else {
    response = FL_METHOD_RESPONSE(fl_method_not_implemented_response_new());
  }

  g_autoptr(GError) err = nullptr;
  fl_method_call_respond(method_call, response, &err);
}

YtPlayerChannel* yt_player_channel_new(FlBinaryMessenger* messenger,
                                       GtkOverlay* overlay) {
  // Prevent DMABUF compositor failures on mixed Wayland/X11/AppImage setups.
  if (std::getenv("WEBKIT_DISABLE_DMABUF_RENDERER") == nullptr) {
    setenv("WEBKIT_DISABLE_DMABUF_RENDERER", "1", 0);
  }

  auto* self = new YtPlayerChannel();
  self->overlay = overlay;
  self->webview = nullptr;
  self->ready = false;
  self->destroyed = false;
  self->pending_start = 0.0;
  self->pending_play = false;
  self->has_pending = false;

  g_autoptr(FlStandardMethodCodec) codec = fl_standard_method_codec_new();
  self->method_channel = fl_method_channel_new(
      messenger, kChannelName, FL_METHOD_CODEC(codec));
  fl_method_channel_set_method_call_handler(
      self->method_channel, method_call_cb, self, nullptr);
  return self;
}

void yt_player_channel_free(YtPlayerChannel* self) {
  if (!self) return;
  self->destroyed = true;
  if (self->method_channel) {
    fl_method_channel_set_method_call_handler(
        self->method_channel, nullptr, nullptr, nullptr);
    g_clear_object(&self->method_channel);
  }
  self->webview = nullptr;
  self->overlay = nullptr;
  delete self;
}
