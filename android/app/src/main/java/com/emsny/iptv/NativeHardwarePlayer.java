package com.emsny.iptv;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackGroup;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Android / Android TV Hardware Audio & Video Player powered by AndroidX Media3 (ExoPlayer).
 * Uses hardware MediaCodec video decoders (H.264/HEVC/AV1/4K) and hardware AudioTrack output
 * (AAC/AC3/EAC3/Dolby/MP3) rendered on a zero-copy SurfaceView behind the transparent WebView HUD.
 */
@OptIn(markerClass = UnstableApi.class)
public class NativeHardwarePlayer {
    public interface EventSink {
        void onPlayerEventJson(String jsonPayload);
    }

    private final Activity activity;
    private final EventSink eventSink;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private ExoPlayer player;
    private PlayerView playerView;
    private WebView attachedWebView;
    private boolean active = false;
    private int videoWidth = 0;
    private int videoHeight = 0;
    private String videoCodecLabel = "";
    private String audioCodecLabel = "";

    private final List<TrackGroup> audioTrackGroups = new ArrayList<>();
    private final List<Integer> audioTrackIndices = new ArrayList<>();

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (!active || player == null) return;
            emitStateEvent();
            mainHandler.postDelayed(this, 600);
        }
    };

    public NativeHardwarePlayer(Activity activity, EventSink eventSink) {
        this.activity = activity;
        this.eventSink = eventSink;
    }

    private void ensureAttached(WebView webView) {
        if (webView != null) {
            attachedWebView = webView;
        }
        if (playerView == null) {
            playerView = new PlayerView(activity);
            playerView.setUseController(false);
            playerView.setKeepScreenOn(true);
            playerView.setBackgroundColor(Color.BLACK);
            playerView.setShutterBackgroundColor(Color.BLACK);
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
            playerView.setVisibility(View.GONE);
        }
        if (attachedWebView != null && playerView.getParent() == null) {
            ViewParent parent = attachedWebView.getParent();
            if (parent instanceof ViewGroup) {
                ViewGroup container = (ViewGroup) parent;
                container.addView(
                    playerView,
                    0,
                    new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                );
                attachedWebView.bringToFront();
            }
        }
    }

    public void play(
        WebView webView,
        String url,
        String userAgent,
        boolean isLive,
        long startAtMs,
        boolean fillMode
    ) {
        mainHandler.post(() -> {
            try {
                ensureAttached(webView);
                stopInternal(false);

                String effectiveUa = (userAgent != null && !userAgent.trim().isEmpty())
                    ? userAgent.trim()
                    : "VLC/3.0.18 LibVLC/3.0.18";

                DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                    .setUserAgent(effectiveUa)
                    .setAllowCrossProtocolRedirects(true)
                    .setConnectTimeoutMs(15000)
                    .setReadTimeoutMs(25000);

                DefaultMediaSourceFactory mediaSourceFactory = new DefaultMediaSourceFactory(activity)
                    .setDataSourceFactory(httpFactory);

                DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(activity)
                    .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
                    .setEnableDecoderFallback(true);

                DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                    .setBufferDurationsMs(
                        isLive ? 2000 : 4000,   // minBufferMs
                        isLive ? 20000 : 45000, // maxBufferMs
                        isLive ? 900 : 1200,    // bufferForPlaybackMs (fast zapping!)
                        isLive ? 1800 : 2500    // bufferForPlaybackAfterRebufferMs
                    )
                    .setPrioritizeTimeOverSizeThresholds(true)
                    .build();

                AudioAttributes audioAttributes = new AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                    .build();

                ExoPlayer exo = new ExoPlayer.Builder(activity, renderersFactory)
                    .setMediaSourceFactory(mediaSourceFactory)
                    .setLoadControl(loadControl)
                    .build();

                exo.setAudioAttributes(audioAttributes, true);
                exo.setHandleAudioBecomingNoisy(true);

                exo.addListener(new Player.Listener() {
                    @Override
                    public void onPlaybackStateChanged(int playbackState) {
                        emitStateEvent();
                    }

                    @Override
                    public void onIsPlayingChanged(boolean isPlaying) {
                        emitStateEvent();
                    }

                    @Override
                    public void onVideoSizeChanged(@NonNull VideoSize videoSize) {
                        videoWidth = videoSize.width;
                        videoHeight = videoSize.height;
                        emitStateEvent();
                    }

                    @Override
                    public void onTracksChanged(@NonNull Tracks tracks) {
                        updateTrackMetadata(tracks);
                        emitStateEvent();
                    }

                    @Override
                    public void onPlayerError(@NonNull PlaybackException error) {
                        emitErrorEvent(error.getErrorCodeName() + ": " + (error.getMessage() != null ? error.getMessage() : "Stream-Fehler"));
                    }
                });

                player = exo;
                active = true;
                videoWidth = 0;
                videoHeight = 0;
                videoCodecLabel = "";
                audioCodecLabel = "";
                audioTrackGroups.clear();
                audioTrackIndices.clear();

                if (playerView != null) {
                    playerView.setPlayer(exo);
                    playerView.setResizeMode(
                        fillMode
                            ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                            : AspectRatioFrameLayout.RESIZE_MODE_FIT
                    );
                    playerView.setVisibility(View.VISIBLE);
                }

                if (attachedWebView != null) {
                    attachedWebView.setBackgroundColor(Color.TRANSPARENT);
                    attachedWebView.bringToFront();
                }

                MediaItem mediaItem = new MediaItem.Builder()
                    .setUri(Uri.parse(url))
                    .build();

                exo.setMediaItem(mediaItem);
                exo.prepare();
                if (!isLive && startAtMs > 5000) {
                    exo.seekTo(startAtMs);
                }
                exo.setPlayWhenReady(true);

                mainHandler.removeCallbacks(progressTicker);
                mainHandler.postDelayed(progressTicker, 400);
                emitStateEvent();
            } catch (Throwable t) {
                emitErrorEvent("Hardware-Player Fehler: " + (t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName()));
            }
        });
    }

    public void setPaused(boolean paused) {
        mainHandler.post(() -> {
            if (player != null) {
                player.setPlayWhenReady(!paused);
                emitStateEvent();
            }
        });
    }

    public void setVolume(float volume) {
        mainHandler.post(() -> {
            if (player != null) {
                float clamped = Math.max(0f, Math.min(1f, volume));
                player.setVolume(clamped);
            }
        });
    }

    public void seekTo(long positionMs) {
        mainHandler.post(() -> {
            if (player != null) {
                player.seekTo(Math.max(0L, positionMs));
                emitStateEvent();
            }
        });
    }

    public void setFillMode(boolean fill) {
        mainHandler.post(() -> {
            if (playerView != null) {
                playerView.setResizeMode(
                    fill
                        ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                        : AspectRatioFrameLayout.RESIZE_MODE_FIT
                );
            }
        });
    }

    public void selectAudioTrack(int trackIndex) {
        mainHandler.post(() -> {
            if (player == null) return;
            if (trackIndex < 0 || trackIndex >= audioTrackGroups.size()) return;
            try {
                TrackGroup group = audioTrackGroups.get(trackIndex);
                int idxInGroup = audioTrackIndices.get(trackIndex);
                player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters()
                        .buildUpon()
                        .setOverrideForType(new TrackSelectionOverride(group, idxInGroup))
                        .build()
                );
                emitStateEvent();
            } catch (Throwable ignored) {
            }
        });
    }

    public void stop() {
        mainHandler.post(() -> stopInternal(true));
    }

    private void stopInternal(boolean hideSurface) {
        active = false;
        mainHandler.removeCallbacks(progressTicker);
        if (player != null) {
            try {
                player.stop();
                player.clearMediaItems();
                player.release();
            } catch (Throwable ignored) {
            }
            player = null;
        }
        if (playerView != null) {
            playerView.setPlayer(null);
            if (hideSurface) {
                playerView.setVisibility(View.GONE);
            }
        }
        if (hideSurface && attachedWebView != null) {
            attachedWebView.setBackgroundColor(Color.parseColor("#121214"));
        }
    }

    public void release() {
        stop();
    }

    private void updateTrackMetadata(Tracks tracks) {
        audioTrackGroups.clear();
        audioTrackIndices.clear();
        videoCodecLabel = "";
        audioCodecLabel = "";

        for (Tracks.Group group : tracks.getGroups()) {
            int type = group.getType();
            if (type == C.TRACK_TYPE_VIDEO && group.isSelected()) {
                for (int i = 0; i < group.length; i++) {
                    if (group.isTrackSelected(i)) {
                        Format fmt = group.getTrackFormat(i);
                        videoCodecLabel = friendlyCodec(fmt.sampleMimeType);
                        if (fmt.height > 0) videoHeight = fmt.height;
                        if (fmt.width > 0) videoWidth = fmt.width;
                        break;
                    }
                }
            } else if (type == C.TRACK_TYPE_AUDIO) {
                for (int i = 0; i < group.length; i++) {
                    if (group.isTrackSupported(i)) {
                        audioTrackGroups.add(group.getMediaTrackGroup());
                        audioTrackIndices.add(i);
                        if (group.isTrackSelected(i)) {
                            Format fmt = group.getTrackFormat(i);
                            audioCodecLabel = friendlyCodec(fmt.sampleMimeType);
                        }
                    }
                }
            }
        }
    }

    private String friendlyCodec(String mime) {
        if (mime == null) return "";
        String m = mime.toLowerCase(Locale.US);
        if (m.contains("hevc") || m.contains("h265")) return "HEVC";
        if (m.contains("avc") || m.contains("h264")) return "H.264";
        if (m.contains("av01")) return "AV1";
        if (m.contains("eac3")) return "DD+";
        if (m.contains("ac3")) return "AC3";
        if (m.contains("mp4a")) return "AAC";
        if (m.contains("mpeg")) return "MPEG";
        if (m.contains("dts")) return "DTS";
        return "";
    }

    private void emitStateEvent() {
        if (player == null) return;
        try {
            int state = player.getPlaybackState();
            boolean isBuffering = state == Player.STATE_BUFFERING || state == Player.STATE_IDLE;
            boolean isPlaying = player.isPlaying();
            long posMs = Math.max(0L, player.getCurrentPosition());
            long durMs = player.getDuration();
            double durSec = (durMs == C.TIME_UNSET || durMs < 0) ? 0.0 : (durMs / 1000.0);

            JSONArray audioTracksJson = new JSONArray();
            for (int i = 0; i < audioTrackGroups.size(); i++) {
                Format f = audioTrackGroups.get(i).getFormat(audioTrackIndices.get(i));
                JSONObject tObj = new JSONObject();
                tObj.put("index", i);
                String lang = (f.language != null && !f.language.equals("und")) ? f.language.toUpperCase(Locale.US) : "Spur " + (i + 1);
                String codec = friendlyCodec(f.sampleMimeType);
                tObj.put("label", codec.isEmpty() ? lang : (lang + " (" + codec + ")"));
                audioTracksJson.put(tObj);
            }

            JSONObject obj = new JSONObject();
            obj.put("type", "state");
            obj.put("isBuffering", isBuffering);
            obj.put("isPlaying", isPlaying);
            obj.put("currentTime", posMs / 1000.0);
            obj.put("duration", durSec);
            obj.put("width", videoWidth);
            obj.put("height", videoHeight);
            obj.put("videoCodec", videoCodecLabel);
            obj.put("audioCodec", audioCodecLabel);
            obj.put("audioTracks", audioTracksJson);
            eventSink.onPlayerEventJson(obj.toString());
        } catch (Throwable ignored) {
        }
    }

    private void emitErrorEvent(String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("type", "error");
            obj.put("message", message);
            eventSink.onPlayerEventJson(obj.toString());
        } catch (Throwable ignored) {
        }
    }
}
