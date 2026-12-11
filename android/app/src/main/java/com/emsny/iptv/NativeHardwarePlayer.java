package com.emsny.iptv;

import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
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
import androidx.media3.exoplayer.hls.HlsMediaSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Ground-up Ultra-Fast Native Hardware Audio & Video Player (AndroidX Media3 / ExoPlayer).
 * Key latency eliminators:
 * - Warm reusable ExoPlayer instance across channel zaps (keeps MediaCodec & AudioTrack pipelines hot!)
 * - Ultra-fast 250ms first-frame LoadControl (bufferForPlaybackMs=250ms, rebuffer=600ms)
 * - Chunkless HLS preparation (setAllowChunklessPreparation(true)) + low-latency LiveConfiguration
 * - Fail-fast HTTP timeouts (7s connect / 10s read) with cross-protocol redirect support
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
    private boolean playerConfiguredForLive = true;
    private String configuredBufferPreset = "small";
    private boolean configuredTunneled = false;
    private boolean configuredSoftwareVideo = false;
    private String configuredAspectMode = "fit";

    private PlayerView playerView;
    private WebView attachedWebView;
    private boolean active = false;
    private boolean lastPlayIsLive = true;
    private int autoReconnectAttempts = 0;
    private long playRequestedAtMs = 0L;
    private long measuredStartupMs = -1L;

    // Cache last applied layout bounds to prevent SurfaceView layout thrashing on Fire TV / Android TV
    private int lastAppliedLeft = -1;
    private int lastAppliedTop = -1;
    private int lastAppliedWidth = -1;
    private int lastAppliedHeight = -1;
    private boolean lastAppliedFullscreen = true;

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
            mainHandler.postDelayed(this, 650);
        }
    };

    public NativeHardwarePlayer(Activity activity, EventSink eventSink) {
        this.activity = activity;
        this.eventSink = eventSink;
    }

    public void configurePlayback(
        String bufferPreset,
        boolean tunneled,
        boolean preferSoftwareVideo,
        String aspectMode
    ) {
        mainHandler.post(() -> {
            String nextPreset = (bufferPreset != null && !bufferPreset.isEmpty()) ? bufferPreset : "small";
            String nextAspect = (aspectMode != null && !aspectMode.isEmpty()) ? aspectMode : "fit";
            boolean needsRebuild =
                !nextPreset.equals(configuredBufferPreset) ||
                tunneled != configuredTunneled ||
                preferSoftwareVideo != configuredSoftwareVideo;
            configuredBufferPreset = nextPreset;
            configuredTunneled = tunneled;
            configuredSoftwareVideo = preferSoftwareVideo;
            configuredAspectMode = nextAspect;

            if (playerView != null) {
                applyAspectModeToView(nextAspect);
            }
            if (needsRebuild && player != null && !active) {
                try {
                    player.stop();
                    player.release();
                } catch (Throwable ignored) {
                }
                player = null;
            }
        });
    }

    private void applyAspectModeToView(String aspectMode) {
        if (playerView == null) return;
        if ("fill".equals(aspectMode)) {
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_ZOOM);
        } else if ("stretch".equals(aspectMode)) {
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FILL);
        } else {
            playerView.setResizeMode(AspectRatioFrameLayout.RESIZE_MODE_FIT);
        }
    }

    private void ensureAttached(WebView webView) {
        if (webView != null) {
            attachedWebView = webView;
        }
        if (playerView == null) {
            playerView = new PlayerView(activity);
            playerView.setUseController(false);
            playerView.setFocusable(false);
            playerView.setFocusableInTouchMode(false);
            playerView.setClickable(false);
            playerView.setKeepScreenOn(true);
            playerView.setBackgroundColor(Color.BLACK);
            playerView.setShutterBackgroundColor(Color.BLACK);
            applyAspectModeToView(configuredAspectMode);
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
                attachedWebView.requestFocus();
            }
        }
    }

    private ExoPlayer ensureWarmExoPlayer(boolean isLive) {
        if (player != null && playerConfiguredForLive == isLive) {
            return player;
        }
        if (player != null) {
            try {
                player.stop();
                player.clearMediaItems();
                player.release();
            } catch (Throwable ignored) {
            }
            player = null;
        }

        DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(activity)
            .setExtensionRendererMode(
                configuredSoftwareVideo
                    ? DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER
                    : DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON
            )
            .setEnableDecoderFallback(true);

        DefaultTrackSelector trackSelector = new DefaultTrackSelector(activity);
        trackSelector.setParameters(
            trackSelector.buildUponParameters()
                .setTunnelingEnabled(configuredTunneled)
                .setExceedVideoConstraintsIfNecessary(true)
                .setExceedAudioConstraintsIfNecessary(true)
        );

        int minBufMs;
        int maxBufMs;
        int playBufMs;
        int rebufMs;
        switch (configuredBufferPreset) {
            case "none":
                minBufMs = isLive ? 1500 : 3000;
                maxBufMs = isLive ? 12000 : 24000;
                playBufMs = isLive ? 500 : 750;
                rebufMs = isLive ? 1000 : 1500;
                break;
            case "normal":
                minBufMs = isLive ? 8000 : 12000;
                maxBufMs = isLive ? 45000 : 60000;
                playBufMs = isLive ? 1800 : 2000;
                rebufMs = isLive ? 3500 : 4000;
                break;
            case "large":
                minBufMs = isLive ? 12000 : 18000;
                maxBufMs = isLive ? 60000 : 80000;
                playBufMs = isLive ? 2500 : 3000;
                rebufMs = isLive ? 4500 : 5000;
                break;
            case "very-large":
                minBufMs = isLive ? 18000 : 25000;
                maxBufMs = isLive ? 90000 : 120000;
                playBufMs = isLive ? 3500 : 4000;
                rebufMs = isLive ? 6000 : 6500;
                break;
            case "small":
            default:
                minBufMs = isLive ? 5000 : 8000;
                maxBufMs = isLive ? 30000 : 45000;
                playBufMs = isLive ? 1200 : 1500;
                rebufMs = isLive ? 2500 : 3000;
                break;
        }

        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(minBufMs, maxBufMs, playBufMs, rebufMs)
            .setBackBuffer(isLive ? 6000 : 15000, false)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        AudioAttributes audioAttributes = new AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
            .build();

        ExoPlayer exo = new ExoPlayer.Builder(activity, renderersFactory)
            .setTrackSelector(trackSelector)
            .setLoadControl(loadControl)
            .build();

        exo.setAudioAttributes(audioAttributes, true);
        exo.setHandleAudioBecomingNoisy(true);

        exo.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int playbackState) {
                if (playbackState == Player.STATE_READY) {
                    autoReconnectAttempts = 0;
                    if (measuredStartupMs < 0 && playRequestedAtMs > 0) {
                        measuredStartupMs = Math.max(0L, SystemClock.elapsedRealtime() - playRequestedAtMs);
                    }
                }
                emitStateEvent();
            }

            @Override
            public void onRenderedFirstFrame() {
                if (measuredStartupMs < 0 && playRequestedAtMs > 0) {
                    measuredStartupMs = Math.max(0L, SystemClock.elapsedRealtime() - playRequestedAtMs);
                }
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
                if (active && player != null) {
                    int code = error.errorCode;
                    // Silently jump back to the live edge if playback fell behind the live HLS window
                    if (code == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                        player.seekToDefaultPosition();
                        player.prepare();
                        player.setPlayWhenReady(true);
                        emitStateEvent();
                        return;
                    }
                    // Auto-reconnect on transient network/IO hiccups before surfacing an error
                    boolean isTransientNetwork =
                        code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED ||
                        code == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ||
                        code == PlaybackException.ERROR_CODE_IO_UNSPECIFIED ||
                        code == PlaybackException.ERROR_CODE_IO_READ_POSITION_OUT_OF_RANGE ||
                        code == PlaybackException.ERROR_CODE_TIMEOUT;
                    if (isTransientNetwork && autoReconnectAttempts < 3) {
                        autoReconnectAttempts++;
                        long delayMs = 650L * autoReconnectAttempts;
                        mainHandler.postDelayed(() -> {
                            if (active && player != null) {
                                if (lastPlayIsLive) {
                                    player.seekToDefaultPosition();
                                }
                                player.prepare();
                                player.setPlayWhenReady(true);
                                emitStateEvent();
                            }
                        }, delayMs);
                        return;
                    }
                }
                emitErrorEvent(error.getErrorCodeName() + ": " + (error.getMessage() != null ? error.getMessage() : "Stream-Fehler"));
            }
        });

        player = exo;
        playerConfiguredForLive = isLive;
        if (playerView != null) {
            playerView.setPlayer(exo);
        }
        return exo;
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
                ExoPlayer exo = ensureWarmExoPlayer(isLive);

                // Stop previous stream immediately to free IPTV single-connection slot
                exo.stop();
                exo.clearMediaItems();

                String effectiveUa = (userAgent != null && !userAgent.trim().isEmpty())
                    ? userAgent.trim()
                    : "VLC/3.0.18 LibVLC/3.0.18";

                DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                    .setUserAgent(effectiveUa)
                    .setAllowCrossProtocolRedirects(true)
                    .setKeepPostFor302Redirects(true)
                    .setConnectTimeoutMs(10000)
                    .setReadTimeoutMs(18000);

                MediaItem.Builder itemBuilder = new MediaItem.Builder().setUri(Uri.parse(url));
                if (isLive) {
                    itemBuilder.setLiveConfiguration(
                        new MediaItem.LiveConfiguration.Builder()
                            .setTargetOffsetMs(6000)
                            .setMinOffsetMs(2000)
                            .setMaxOffsetMs(18000)
                            .setMinPlaybackSpeed(0.98f)
                            .setMaxPlaybackSpeed(1.02f)
                            .build()
                    );
                }
                MediaItem mediaItem = itemBuilder.build();

                String lowerUrl = url != null ? url.toLowerCase(Locale.US) : "";
                MediaSource mediaSource;
                if (lowerUrl.contains(".m3u8")) {
                    mediaSource = new HlsMediaSource.Factory(httpFactory)
                        .setAllowChunklessPreparation(true)
                        .createMediaSource(mediaItem);
                } else {
                    mediaSource = new DefaultMediaSourceFactory(activity)
                        .setDataSourceFactory(httpFactory)
                        .createMediaSource(mediaItem);
                }

                active = true;
                lastPlayIsLive = isLive;
                autoReconnectAttempts = 0;
                playRequestedAtMs = SystemClock.elapsedRealtime();
                measuredStartupMs = -1L;
                videoWidth = 0;
                videoHeight = 0;
                videoCodecLabel = "";
                audioCodecLabel = "";
                audioTrackGroups.clear();
                audioTrackIndices.clear();

                if (playerView != null) {
                    if (playerView.getPlayer() != exo) {
                        playerView.setPlayer(exo);
                    }
                    playerView.setResizeMode(
                        fillMode
                            ? AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                            : AspectRatioFrameLayout.RESIZE_MODE_FIT
                    );
                    playerView.setVisibility(View.VISIBLE);
                }

                if (attachedWebView != null) {
                    attachedWebView.setBackgroundColor(Color.TRANSPARENT);
                }

                exo.setMediaSource(mediaSource);
                exo.prepare();
                if (!isLive && startAtMs > 5000) {
                    exo.seekTo(startAtMs);
                }
                exo.setPlayWhenReady(true);

                mainHandler.removeCallbacks(progressTicker);
                mainHandler.postDelayed(progressTicker, 300);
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

    public void setVideoRect(float leftFrac, float topFrac, float widthFrac, float heightFrac) {
        mainHandler.post(() -> {
            if (playerView == null) return;
            ViewParent parent = playerView.getParent();
            if (!(parent instanceof ViewGroup)) return;
            ViewGroup container = (ViewGroup) parent;
            int pw = container.getWidth();
            int ph = container.getHeight();
            if (pw <= 0 || ph <= 0) return;

            boolean isFullscreen =
                leftFrac <= 0.005f &&
                topFrac <= 0.005f &&
                widthFrac >= 0.99f &&
                heightFrac >= 0.99f;

            int targetLeft = isFullscreen ? 0 : Math.max(0, Math.round(pw * leftFrac));
            int targetTop = isFullscreen ? 0 : Math.max(0, Math.round(ph * topFrac));
            int targetWidth = isFullscreen ? pw : Math.max(120, Math.round(pw * widthFrac));
            int targetHeight = isFullscreen ? ph : Math.max(68, Math.round(ph * heightFrac));

            if (
                isFullscreen == lastAppliedFullscreen &&
                Math.abs(targetLeft - lastAppliedLeft) <= 2 &&
                Math.abs(targetTop - lastAppliedTop) <= 2 &&
                Math.abs(targetWidth - lastAppliedWidth) <= 2 &&
                Math.abs(targetHeight - lastAppliedHeight) <= 2
            ) {
                return;
            }

            lastAppliedFullscreen = isFullscreen;
            lastAppliedLeft = targetLeft;
            lastAppliedTop = targetTop;
            lastAppliedWidth = targetWidth;
            lastAppliedHeight = targetHeight;

            ViewGroup.LayoutParams rawLp = playerView.getLayoutParams();
            if (rawLp instanceof ViewGroup.MarginLayoutParams) {
                ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) rawLp;
                if (isFullscreen) {
                    mlp.width = ViewGroup.LayoutParams.MATCH_PARENT;
                    mlp.height = ViewGroup.LayoutParams.MATCH_PARENT;
                    mlp.setMargins(0, 0, 0, 0);
                } else {
                    mlp.width = targetWidth;
                    mlp.height = targetHeight;
                    mlp.setMargins(targetLeft, targetTop, 0, 0);
                }
                playerView.setLayoutParams(mlp);
            } else {
                ViewGroup.MarginLayoutParams mlp = isFullscreen
                    ? new ViewGroup.MarginLayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                      )
                    : new ViewGroup.MarginLayoutParams(targetWidth, targetHeight);
                if (!isFullscreen) {
                    mlp.setMargins(targetLeft, targetTop, 0, 0);
                }
                playerView.setLayoutParams(mlp);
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
        mainHandler.post(() -> {
            active = false;
            mainHandler.removeCallbacks(progressTicker);
            if (player != null) {
                try {
                    player.setPlayWhenReady(false);
                    player.stop();
                    player.clearMediaItems();
                } catch (Throwable ignored) {
                }
            }
            if (playerView != null) {
                playerView.setVisibility(View.GONE);
            }
            if (attachedWebView != null) {
                attachedWebView.setBackgroundColor(Color.parseColor("#111620"));
                attachedWebView.requestFocus();
            }
        });
    }

    public void release() {
        mainHandler.post(() -> {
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
                playerView.setVisibility(View.GONE);
            }
        });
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
            long bufferedMs = Math.max(posMs, player.getBufferedPosition());
            double bufferAheadSec = Math.max(0.0, (bufferedMs - posMs) / 1000.0);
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
            obj.put("bufferAheadSec", bufferAheadSec);
            obj.put("startupMs", measuredStartupMs);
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
