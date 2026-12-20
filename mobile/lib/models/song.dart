class Song {
  const Song({
    required this.videoId,
    required this.name,
    required this.artist,
    required this.thumb,
    this.duration = 0,
    this.localPath,
    this.streamUrl,
  });

  final String videoId;
  final String name;
  final String artist;
  final String thumb;
  final int duration;
  final String? localPath;
  final String? streamUrl;

  bool get isLocal => localPath != null && localPath!.isNotEmpty;
  String get id => isLocal ? 'local:' + localPath! : videoId;

  factory Song.fromJson(Map<String, dynamic> json) {
    return Song(
      videoId: (json['videoId'] ?? json['id'] ?? '').toString(),
      name: (json['name'] ?? json['title'] ?? 'Untitled').toString(),
      artist: (json['artist'] ?? 'Unknown artist').toString(),
      thumb: (json['thumb'] ?? json['artwork'] ?? '').toString(),
      duration: (json['duration'] as num?)?.toInt() ?? 0,
      localPath: json['localPath']?.toString(),
      streamUrl: json['streamUrl']?.toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'videoId': videoId,
        'name': name,
        'artist': artist,
        'thumb': thumb,
        'duration': duration,
        'localPath': localPath,
        'streamUrl': streamUrl,
      };

  Song copyWith({String? localPath, String? streamUrl}) => Song(
        videoId: videoId,
        name: name,
        artist: artist,
        thumb: thumb,
        duration: duration,
        localPath: localPath ?? this.localPath,
        streamUrl: streamUrl ?? this.streamUrl,
      );
}
