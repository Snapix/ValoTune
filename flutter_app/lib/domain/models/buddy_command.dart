enum BuddyActionType {
  playQuery,
  queueQuery,
  pause,
  resume,
  next,
  previous,
  restart,
  seekBy,
  seekHalfway,
  shuffle,
  repeat,
  volumeDelta,
  volumeSet,
  mute,
  like,
  navigate,
  createPlaylist,
  addCurrentToPlaylist,
  playCollection,
  sleepTimer,
  setTheme,
  setAmoled,
  refreshHome,
  clearQueue,
  inspect,
  unknown,
}

class BuddyAction {
  const BuddyAction(
    this.type, {
    this.text,
    this.number,
    this.flag,
  });

  final BuddyActionType type;
  final String? text;
  final double? number;
  final bool? flag;
}

class BuddyPresetCommand {
  const BuddyPresetCommand(this.category, this.label, this.command);
  final String category;
  final String label;
  final String command;
}

const List<BuddyPresetCommand> kValoPresetCommands = [
  BuddyPresetCommand('Playback', 'Pause music', 'pause'),
  BuddyPresetCommand('Playback', 'Resume playback', 'resume'),
  BuddyPresetCommand('Playback', 'Next track', 'next song'),
  BuddyPresetCommand('Playback', 'Previous track', 'previous song'),
  BuddyPresetCommand('Playback', 'Skip forward 15s', 'forward 15 seconds'),
  BuddyPresetCommand('Playback', 'Shuffle on/off', 'toggle shuffle'),
  BuddyPresetCommand('Playback', 'Repeat one', 'repeat one'),
  BuddyPresetCommand('Volume', 'Volume up', 'volume up'),
  BuddyPresetCommand('Volume', 'Volume down', 'volume down'),
  BuddyPresetCommand('Volume', 'Mute audio', 'mute'),
  BuddyPresetCommand('Library', 'Like current song', 'like this song'),
  BuddyPresetCommand('Library', 'Play liked songs', 'play liked songs'),
  BuddyPresetCommand('Library', 'Create Chill playlist', 'create playlist Chill Mix'),
  BuddyPresetCommand('Navigation', 'Open Discover', 'open discover'),
  BuddyPresetCommand('Navigation', 'Open Lyrics', 'open lyrics'),
  BuddyPresetCommand('Navigation', 'Open 3D Lyrics', 'open 3d lyrics'),
  BuddyPresetCommand('Navigation', 'Open Settings', 'open settings'),
  BuddyPresetCommand('Theme', 'Switch to Dark', 'dark mode'),
  BuddyPresetCommand('Theme', 'Switch to Light', 'light mode'),
  BuddyPresetCommand('Theme', 'Toggle AMOLED', 'toggle amoled'),
  BuddyPresetCommand('Timer', 'Sleep in 30 min', 'sleep timer 30'),
  BuddyPresetCommand('Search', 'Play lofi chill', 'play lofi chill beats'),
];

/// Fast local command parser mirroring ValoTune web's `buddyCommands.ts`.
BuddyAction parseBuddyCommand(String raw) {
  final cleaned = raw
      .trim()
      .toLowerCase()
      .replaceFirst(RegExp(r'^(?:hey\s+)?(?:val|valo|buddy)[,:\s]+'), '')
      .replaceAll(RegExp(r'[.!?]+$'), '')
      .trim();
  if (cleaned.isEmpty) return const BuddyAction(BuddyActionType.unknown);

  // Playback basics
  if (RegExp(r'^(pause|stop|hold on|freeze)$').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.pause);
  }
  if (RegExp(r'^(resume|continue|unpause|play)$').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.resume);
  }
  if (RegExp(r'^(next|skip|next song|next track|skip song)$').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.next);
  }
  if (RegExp(r'^(prev|previous|back song|previous song|previous track)$').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.previous);
  }
  if (RegExp(r'^(restart|start over|replay)$').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.restart);
  }
  if (cleaned.contains('halfway')) {
    return const BuddyAction(BuddyActionType.seekHalfway);
  }

  final seekMatch = RegExp(r'(forward|skip ahead|ahead|rewind|back)\s+(\d+)').firstMatch(cleaned);
  if (seekMatch != null) {
    final secs = double.tryParse(seekMatch[2]!) ?? 10;
    final dir = RegExp(r'rewind|back').hasMatch(seekMatch[1]!) ? -1 : 1;
    return BuddyAction(BuddyActionType.seekBy, number: secs * dir);
  }

  // Shuffle / repeat
  if (cleaned.contains('shuffle')) {
    if (cleaned.contains('off')) return const BuddyAction(BuddyActionType.shuffle, flag: false);
    if (cleaned.contains('on')) return const BuddyAction(BuddyActionType.shuffle, flag: true);
    return const BuddyAction(BuddyActionType.shuffle);
  }
  if (cleaned.contains('repeat') || cleaned.contains('loop')) {
    if (cleaned.contains('off')) return const BuddyAction(BuddyActionType.repeat, flag: false);
    if (cleaned.contains('on') || cleaned.contains('one')) return const BuddyAction(BuddyActionType.repeat, flag: true);
    return const BuddyAction(BuddyActionType.repeat);
  }

  // Volume
  if (RegExp(r'^(unmute)$').hasMatch(cleaned)) return const BuddyAction(BuddyActionType.mute, flag: false);
  if (RegExp(r'^(mute|silence)$').hasMatch(cleaned)) return const BuddyAction(BuddyActionType.mute, flag: true);
  final volSet = RegExp(r'volume(?:\s+to)?\s+(\d{1,3})').firstMatch(cleaned);
  if (volSet != null) {
    return BuddyAction(BuddyActionType.volumeSet, number: double.tryParse(volSet[1]!) ?? 70);
  }
  if (cleaned.contains('volume up') || cleaned.contains('louder')) {
    return const BuddyAction(BuddyActionType.volumeDelta, number: 15);
  }
  if (cleaned.contains('volume down') || cleaned.contains('quieter') || cleaned.contains('softer')) {
    return const BuddyAction(BuddyActionType.volumeDelta, number: -15);
  }

  // Like / collections
  if (RegExp(r'(unlike|remove from liked)').hasMatch(cleaned)) {
    return const BuddyAction(BuddyActionType.like, flag: false);
  }
  if (RegExp(r'(like|heart|love|favorite|favourite)\s*(this|song|track)?').hasMatch(cleaned) && !cleaned.contains('liked songs')) {
    return const BuddyAction(BuddyActionType.like, flag: true);
  }
  if (cleaned.contains('play liked')) {
    return const BuddyAction(BuddyActionType.playCollection, text: 'liked');
  }
  if (cleaned.contains('play recent')) {
    return const BuddyAction(BuddyActionType.playCollection, text: 'recent');
  }
  if (cleaned.contains('clear queue')) {
    return const BuddyAction(BuddyActionType.clearQueue);
  }

  // Playlists
  final createPl = RegExp(r'^create\s+(?:a\s+)?playlist\s+(.+)$').firstMatch(cleaned);
  if (createPl != null) {
    return BuddyAction(BuddyActionType.createPlaylist, text: createPl[1]!.trim());
  }
  final addPl = RegExp(r'^add(?:\s+this|\s+song)?\s+to\s+(?:playlist\s+)?(.+)$').firstMatch(cleaned);
  if (addPl != null) {
    return BuddyAction(BuddyActionType.addCurrentToPlaylist, text: addPl[1]!.trim());
  }

  // Sleep timer
  final sleepMatch = RegExp(r'sleep\s*(?:timer)?\s*(off|15|30|60|end)').firstMatch(cleaned);
  if (sleepMatch != null) {
    return BuddyAction(BuddyActionType.sleepTimer, text: sleepMatch[1]!);
  }

  // Theme
  if (cleaned.contains('amoled')) {
    return BuddyAction(
      BuddyActionType.setAmoled,
      flag: cleaned.contains('off') ? false : cleaned.contains('on') ? true : null,
    );
  }
  if (cleaned.contains('dark mode') || cleaned.contains('dark theme')) {
    return const BuddyAction(BuddyActionType.setTheme, text: 'dark');
  }
  if (cleaned.contains('light mode') || cleaned.contains('light theme')) {
    return const BuddyAction(BuddyActionType.setTheme, text: 'light');
  }
  if (cleaned.contains('refresh home')) {
    return const BuddyAction(BuddyActionType.refreshHome);
  }

  // Navigation
  final navTargets = {
    'home': 'home',
    'library': 'library',
    'playlists': 'playlists',
    'liked': 'liked',
    'recent': 'recent',
    'discover': 'discover',
    'search': 'discover',
    'settings': 'settings',
    '3d lyrics': 'lyrics3d',
    'kinetic': 'lyrics3d',
    'lyrics': 'lyrics',
    'player': 'player',
  };
  for (final entry in navTargets.entries) {
    if (cleaned == 'open ${entry.key}' || cleaned == 'go to ${entry.key}' || cleaned == entry.key) {
      return BuddyAction(BuddyActionType.navigate, text: entry.value);
    }
  }

  // Queue / play search query
  final queueMatch = RegExp(r'^(?:queue|add to queue)\s+(.+)$').firstMatch(cleaned);
  if (queueMatch != null) {
    return BuddyAction(BuddyActionType.queueQuery, text: queueMatch[1]!.trim());
  }
  final playMatch = RegExp(r'^play\s+(.+)$').firstMatch(cleaned);
  if (playMatch != null) {
    return BuddyAction(BuddyActionType.playQuery, text: playMatch[1]!.trim());
  }

  if (cleaned.startsWith('what') || cleaned.startsWith('how many')) {
    return BuddyAction(BuddyActionType.inspect, text: cleaned);
  }

  return const BuddyAction(BuddyActionType.unknown);
}
