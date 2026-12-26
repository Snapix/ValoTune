import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

/// Detects whether ValoTune should launch in dedicated Android TV / 10-foot UI mode.
/// Pass `--dart-define=VALOTUNE_TV=true` to force TV mode on any Android/desktop build.
class TvMode {
  static const _channel = MethodChannel('com.snapix.valotune/device');
  static const _forcedTv = bool.fromEnvironment('VALOTUNE_TV', defaultValue: false);

  static bool _isTv = _forcedTv;
  static bool get isTv => _isTv;

  static Future<bool> detect() async {
    if (_forcedTv) {
      _isTv = true;
      return true;
    }
    if (kIsWeb || !Platform.isAndroid) {
      _isTv = false;
      return false;
    }
    try {
      final result = await _channel.invokeMethod<bool>('isTv');
      _isTv = result == true;
    } catch (_) {
      _isTv = false;
    }
    return _isTv;
  }
}
