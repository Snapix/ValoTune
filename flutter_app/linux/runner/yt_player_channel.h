#ifndef RUNNER_YT_PLAYER_CHANNEL_H_
#define RUNNER_YT_PLAYER_CHANNEL_H_

#include <flutter_linux/flutter_linux.h>
#include <gtk/gtk.h>

G_BEGIN_DECLS

typedef struct _YtPlayerChannel YtPlayerChannel;

YtPlayerChannel* yt_player_channel_new(FlBinaryMessenger* messenger,
                                       GtkOverlay* overlay);
void yt_player_channel_free(YtPlayerChannel* channel);

G_END_DECLS

#endif  // RUNNER_YT_PLAYER_CHANNEL_H_
