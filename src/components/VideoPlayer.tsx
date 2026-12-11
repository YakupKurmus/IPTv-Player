import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  AudioWaveform,
  CalendarClock,
  Check,
  ChevronDown,
  Columns2,
  Download,
  ExternalLink,
  Heart,
  List,
  ListVideo,
  Maximize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cleanDisplayName } from '../services/parsers';
import {
  canConvertLiveFormat,
  hasAndroidHardwarePlayer,
  isAppleMobilePlatform,
  rememberWorkingFormat,
  resolveFastStreamPlan,
  startFastWebStream,
  type FastStreamSession,
  type FormatOverride,
} from '../services/streamEngine';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const VideoPlayer: React.FC = () => {
  const {
    activePlayback,
    closePlayer,
    channels,
    favorites,
    toggleFavorite,
    playChannel,
    playEpisode,
    openMultiView,
    startDownload,
    scheduleRecording,
    updatePlaybackProgress,
    getCurrentProgram,
    formatClockTime,
    setActiveModal,
    settings,
    showToast,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const webSessionRef = useRef<FastStreamSession | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const switchTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const slowHintTimerRef = useRef<number | null>(null);
  const digitTimerRef = useRef<number | null>(null);
  const gestureHintTimerRef = useRef<number | null>(null);
  const fallbackTriedRef = useRef(false);
  const reconnectTriedRef = useRef(false);
  const lastBackPressRef = useRef<number>(0);
  const failureHandlerRef = useRef<(reason: string) => void>(() => {});
  const lastPlaybackKeyRef = useRef<string>('');
  const lastResolvedUrlRef = useRef<string>('');
  const nativeReadyRef = useRef(false);
  const startClockRef = useRef<number>(0);

  // Touch gesture refs
  const lastTapRef = useRef<{ time: number; side: 'left' | 'center' | 'right' }>({
    time: 0,
    side: 'center',
  });
  const singleTapTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const [isPlaying, setIsPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [fillMode, setFillMode] = useState(() => settings.defaultAspectRatio !== 'fit');
  const [qualityLevels, setQualityLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [selectedQuality, setSelectedQuality] = useState(-1);
  const [openMenu, setOpenMenu] = useState<'quality' | 'subtitles' | 'audio' | 'more' | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerCategory, setDrawerCategory] = useState<string>('');
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);
  const [slowBufferHint, setSlowBufferHint] = useState(false);
  const [formatOverride, setFormatOverride] = useState<FormatOverride>('auto');
  const [retryNonce, setRetryNonce] = useState(0);
  const [activeFormatLabel, setActiveFormatLabel] = useState<'HLS' | 'TS' | 'NATIV' | 'HW'>('HLS');
  const [startupMs, setStartupMs] = useState<number | null>(null);
  const [bufferAheadSec, setBufferAheadSec] = useState<number>(0);
  const [nativeVideoCodec, setNativeVideoCodec] = useState('');
  const [nativeAudioCodec, setNativeAudioCodec] = useState('');
  const [nativeResolution, setNativeResolution] = useState('');
  const [nativeAudioTracks, setNativeAudioTracks] = useState<Array<{ index: number; label: string }>>([]);
  const [gestureFeedback, setGestureFeedback] = useState<string | null>(null);
  const [channelDigits, setChannelDigits] = useState<string>('');

  const isLive = activePlayback?.type === 'live';
  const useAndroidHwPlayer = hasAndroidHardwarePlayer();

  const flashGestureFeedback = useCallback((label: string) => {
    setGestureFeedback(label);
    if (gestureHintTimerRef.current) window.clearTimeout(gestureHintTimerRef.current);
    gestureHintTimerRef.current = window.setTimeout(() => {
      setGestureFeedback(null);
    }, 900);
  }, []);

  // Keep defaultAspectRatio synced when user updates Playback settings
  useEffect(() => {
    setFillMode(settings.defaultAspectRatio !== 'fit');
  }, [settings.defaultAspectRatio]);

  // Reset per-channel format override & fallback state when switching items
  const playbackKey = activePlayback ? `${activePlayback.itemId}::${activePlayback.streamUrl}` : '';
  useEffect(() => {
    if (playbackKey !== lastPlaybackKeyRef.current) {
      lastPlaybackKeyRef.current = playbackKey;
      fallbackTriedRef.current = false;
      reconnectTriedRef.current = false;
      setFormatOverride('auto');
      setRetryNonce(0);
    }
  }, [playbackKey]);

  // Sync drawer category to active channel's category whenever channel changes
  useEffect(() => {
    if (activePlayback?.type === 'live' && activePlayback.channel?.category) {
      setDrawerCategory(activePlayback.channel.category);
      setCatPickerOpen(false);
    }
  }, [activePlayback?.itemId, activePlayback?.type, activePlayback?.channel?.category]);

  // Channels belonging to active playlist (respecting channelSorting setting)
  const playlistChannels = useMemo(() => {
    const base = !activePlayback
      ? channels
      : (() => {
          const samePl = channels.filter((c) => c.playlistId === activePlayback.playlistId);
          return samePl.length > 0 ? samePl : channels;
        })();
    if (settings.channelSorting === 'name-asc') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }
    if (settings.channelSorting === 'name-desc') {
      return [...base].sort((a, b) => b.name.localeCompare(a.name, 'de'));
    }
    return base;
  }, [channels, activePlayback, settings.channelSorting]);

  const categoryList = useMemo(() => {
    const counts = new Map<string, number>();
    playlistChannels.forEach((ch) => {
      counts.set(ch.category, (counts.get(ch.category) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [playlistChannels]);

  const activeDrawerCategory =
    drawerCategory || activePlayback?.channel?.category || categoryList[0]?.name || '__all__';

  const drawerChannels = useMemo(() => {
    let base = playlistChannels;
    if (activeDrawerCategory === '__favorites__') {
      base = playlistChannels.filter((c) => favorites.has(c.id));
    } else if (activeDrawerCategory !== '__all__') {
      base = playlistChannels.filter((c) => c.category === activeDrawerCategory);
    }
    const q = drawerSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) => c.name.toLowerCase().includes(q));
  }, [playlistChannels, activeDrawerCategory, favorites, drawerSearch]);

  const zappingList = useMemo(() => {
    if (!isLive) return [];
    const currentCat = activePlayback?.channel?.category;
    if (currentCat) {
      const inCat = playlistChannels.filter((c) => c.category === currentCat);
      if (inCat.length > 1) return inCat;
    }
    return playlistChannels;
  }, [isLive, activePlayback?.channel?.category, playlistChannels]);

  const switchChannel = useCallback(
    (delta: -1 | 1) => {
      if (!isLive || zappingList.length === 0 || !activePlayback) return;
      const idx = zappingList.findIndex((c) => c.id === activePlayback.itemId);
      const nextIdx =
        idx === -1
          ? 0
          : (idx + delta + zappingList.length) % zappingList.length;
      const nextCh = zappingList[nextIdx];
      if (!nextCh || nextCh.id === activePlayback.itemId) return;

      if (switchTimerRef.current) window.clearTimeout(switchTimerRef.current);
      const delay = settings.channelSwitchDelayMs || 0;
      if (delay > 0) {
        switchTimerRef.current = window.setTimeout(() => playChannel(nextCh), delay);
      } else {
        playChannel(nextCh);
      }
    },
    [isLive, zappingList, activePlayback, settings.channelSwitchDelayMs, playChannel]
  );

  const clearLoadingTimers = useCallback(() => {
    if (stallTimerRef.current) {
      window.clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
    if (slowHintTimerRef.current) {
      window.clearTimeout(slowHintTimerRef.current);
      slowHintTimerRef.current = null;
    }
    setSlowBufferHint(false);
  }, []);

  const markStreamReady = useCallback(() => {
    clearLoadingTimers();
    setIsBuffering(false);
    setStreamError(null);
    setStartupMs((prev) =>
      prev === null && startClockRef.current > 0
        ? Math.max(50, Math.round(performance.now() - startClockRef.current))
        : prev
    );
  }, [clearLoadingTimers]);

  // Keep Android native hardware player volume/mute & fillMode synced
  useEffect(() => {
    if (!useAndroidHwPlayer || !activePlayback) return;
    window.emsnyAndroid?.setNativeVolume?.(muted ? 0 : volume);
  }, [useAndroidHwPlayer, activePlayback, muted, volume]);

  useEffect(() => {
    if (!useAndroidHwPlayer || !activePlayback) return;
    window.emsnyAndroid?.setNativeFillMode?.(fillMode);
  }, [useAndroidHwPlayer, activePlayback, fillMode]);

  // Reset transient overlays whenever player closes so reopening always starts cleanly
  useEffect(() => {
    if (!activePlayback) {
      setDrawerOpen(false);
      setOpenMenu(null);
      setCatPickerOpen(false);
      setDrawerSearch('');
      setChannelDigits('');
      setHudVisible(true);
    }
  }, [activePlayback]);

  // Main Ultra-Fast Stream Loading Effect
  useEffect(() => {
    if (!activePlayback || !videoRef.current) return;
    const video = videoRef.current;
    let cancelled = false;

    startClockRef.current = performance.now();
    setStreamError(null);
    setIsBuffering(true);
    setSlowBufferHint(false);
    setStartupMs(null);
    setBufferAheadSec(0);
    setQualityLevels([]);
    setSelectedQuality(-1);
    setNativeVideoCodec('');
    setNativeAudioCodec('');
    setNativeResolution('');
    setNativeAudioTracks([]);
    nativeReadyRef.current = false;

    const rawUrl = activePlayback.streamUrl;
    const isAppleMobile = isAppleMobilePlatform();
    const plan = resolveFastStreamPlan({
      rawUrl,
      isLive,
      formatOverride,
      preferredLiveFormat: settings.preferredLiveFormat,
      userAgent: settings.userAgent,
    });
    lastResolvedUrlRef.current = plan.rawUrl;

    setActiveFormatLabel(
      useAndroidHwPlayer
        ? 'HW'
        : plan.effectiveFormat === 'm3u8'
        ? 'HLS'
        : plan.effectiveFormat === 'ts'
        ? 'TS'
        : 'NATIV'
    );

    const handleFailure = (reason: string) => {
      if (cancelled) return;
      clearLoadingTimers();

      if (settings.fallbackPlayer && isLive && !fallbackTriedRef.current && canConvertLiveFormat(rawUrl)) {
        const nextFormat: 'm3u8' | 'ts' | null = isAppleMobile
          ? plan.effectiveFormat !== 'm3u8'
            ? 'm3u8'
            : null
          : plan.effectiveFormat === 'm3u8'
          ? 'ts'
          : 'm3u8';

        if (nextFormat) {
          fallbackTriedRef.current = true;
          showToast({
            variant: 'info',
            message: `Schnellwechsel auf ${nextFormat.toUpperCase()}-Stream…`,
          });
          setFormatOverride(nextFormat);
          return;
        }
      }

      if (settings.autoReconnectStream && !reconnectTriedRef.current) {
        reconnectTriedRef.current = true;
        showToast({ variant: 'info', message: 'Verbindung wird automatisch wiederhergestellt…' });
        window.setTimeout(() => {
          if (!cancelled) setRetryNonce((n) => n + 1);
        }, 1200);
        return;
      }

      setStreamError(reason);
      setIsBuffering(false);
    };

    failureHandlerRef.current = handleFailure;

    const removeNativePlayerClasses = () => {
      document.documentElement.classList.remove('native-player-active');
      document.body.classList.remove('native-player-active');
    };

    let onNativeEvent: ((evt: Event) => void) | null = null;
    let bufferPollTimer: number | null = null;

    const cleanup = () => {
      cancelled = true;
      clearLoadingTimers();
      if (bufferPollTimer) {
        window.clearInterval(bufferPollTimer);
        bufferPollTimer = null;
      }
      if (onNativeEvent) {
        window.removeEventListener('emsny-native-player', onNativeEvent);
        onNativeEvent = null;
      }
      if (useAndroidHwPlayer) {
        try {
          window.emsnyAndroid?.stopNativePlayer?.();
        } catch {
          // ignore
        }
        removeNativePlayerClasses();
      }
      if (webSessionRef.current) {
        webSessionRef.current.destroy();
        webSessionRef.current = null;
      }
    };

    cleanup();
    cancelled = false;

    // External player handoff if user configured "Externer Player" on Android/TV
    if (
      useAndroidHwPlayer &&
      window.emsnyAndroid?.openExternalPlayer &&
      (settings.useExternalPlayer === 'always' ||
        (settings.useExternalPlayer === 'vod' && !isLive))
    ) {
      window.emsnyAndroid.openExternalPlayer(plan.rawUrl, activePlayback.title);
      closePlayer();
      return cleanup;
    }

    // Show quick recovery helper after 3.2s if stream hasn't rendered first frame yet
    slowHintTimerRef.current = window.setTimeout(() => {
      if (!cancelled && (useAndroidHwPlayer ? !nativeReadyRef.current : video.readyState < 2)) {
        setSlowBufferHint(true);
      }
    }, 3200);

    // Fail-fast 10s stall watchdog triggers automatic M3U8 <-> TS fallback
    stallTimerRef.current = window.setTimeout(() => {
      if (!cancelled && (useAndroidHwPlayer ? !nativeReadyRef.current : video.readyState < 2)) {
        handleFailure(
          'Stream antwortet nicht rechtzeitig. Format wechseln (M3U8/TS) oder erneut versuchen.'
        );
      }
    }, 10000);

    // 1. Android / Android TV: Warm Hardware Media3 ExoPlayer (with configured bufferPreset, tunneling & decoder)
    if (useAndroidHwPlayer && window.emsnyAndroid?.playNative) {
      document.documentElement.classList.add('native-player-active');
      document.body.classList.add('native-player-active');

      window.emsnyAndroid.setNativeVideoRect?.(0, 0, 1, 1);
      window.emsnyAndroid.configureNativePlayer?.(
        settings.bufferPreset || 'small',
        Boolean(settings.tunneledPlayback),
        settings.videoDecoder === 'software',
        settings.defaultAspectRatio || 'fit'
      );

      onNativeEvent = (evt: Event) => {
        if (cancelled) return;
        const data = (evt as CustomEvent<{
          type: 'state' | 'error';
          isBuffering?: boolean;
          isPlaying?: boolean;
          currentTime?: number;
          duration?: number;
          bufferAheadSec?: number;
          startupMs?: number;
          width?: number;
          height?: number;
          videoCodec?: string;
          audioCodec?: string;
          audioTracks?: Array<{ index: number; label: string }>;
          message?: string;
        }>).detail;
        if (!data) return;

        if (data.type === 'error') {
          handleFailure(data.message || 'Hardware-Player konnte den Stream nicht starten.');
          return;
        }

        if (typeof data.isPlaying === 'boolean') {
          setIsPlaying(data.isPlaying);
        }
        if (typeof data.bufferAheadSec === 'number' && Number.isFinite(data.bufferAheadSec)) {
          setBufferAheadSec(data.bufferAheadSec);
        }
        if (typeof data.startupMs === 'number' && data.startupMs >= 0) {
          setStartupMs(data.startupMs);
        }
        if (typeof data.isBuffering === 'boolean') {
          if (!data.isBuffering || data.isPlaying) {
            nativeReadyRef.current = true;
            if (plan.effectiveFormat === 'm3u8' || plan.effectiveFormat === 'ts') {
              rememberWorkingFormat(rawUrl, plan.effectiveFormat);
            }
            markStreamReady();
          } else {
            setIsBuffering(true);
          }
        }
        if (typeof data.currentTime === 'number' && Number.isFinite(data.currentTime)) {
          setCurrentTime(data.currentTime);
        }
        if (typeof data.duration === 'number' && Number.isFinite(data.duration) && data.duration > 0) {
          setDuration(data.duration);
          if (!isLive && typeof data.currentTime === 'number' && Math.floor(data.currentTime) % 5 === 0) {
            updatePlaybackProgress(activePlayback.itemId, data.currentTime, data.duration);
          }
        }
        if (data.height && data.height > 0) {
          setNativeResolution(data.height >= 2160 ? '4K' : `${data.height}p`);
        }
        if (data.videoCodec) setNativeVideoCodec(data.videoCodec);
        if (data.audioCodec) setNativeAudioCodec(data.audioCodec);
        if (Array.isArray(data.audioTracks)) setNativeAudioTracks(data.audioTracks);
      };

      window.addEventListener('emsny-native-player', onNativeEvent);
      window.emsnyAndroid.playNative(
        plan.rawUrl,
        settings.userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
        isLive,
        Math.round((activePlayback.startAtSeconds || 0) * 1000),
        fillMode
      );
      window.emsnyAndroid.setNativeVolume?.(muted ? 0 : volume);

      return cleanup;
    }

    // 2. macOS / Windows / iOS / Web: Ground-Up Fast Stream Engine
    const presetSeconds: Record<string, number> = {
      none: 1,
      small: 2,
      normal: 4,
      large: 8,
      'very-large': 14,
    };
    const effectiveBufferSec =
      presetSeconds[settings.bufferPreset] ?? settings.bufferDurationSec ?? 2;

    const session = startFastWebStream({
      video,
      plan,
      isLive,
      startAtSeconds: activePlayback.startAtSeconds,
      bufferDurationSec: effectiveBufferSec,
      playerEngine: settings.playerEngine,
      onQualityLevels: (lvls) => {
        if (!cancelled) setQualityLevels(lvls);
      },
      onEngineSelected: () => {},
      onFatalError: (reason) => handleFailure(reason),
    });
    webSessionRef.current = session;

    bufferPollTimer = window.setInterval(() => {
      if (!cancelled && webSessionRef.current) {
        setBufferAheadSec(webSessionRef.current.getBufferedAheadSec());
      }
    }, 900);

    return cleanup;
  }, [
    activePlayback,
    isLive,
    useAndroidHwPlayer,
    formatOverride,
    retryNonce,
    settings.bufferPreset,
    settings.bufferDurationSec,
    settings.playerEngine,
    settings.preferredLiveFormat,
    settings.userAgent,
    settings.fallbackPlayer,
    settings.autoReconnectStream,
    settings.tunneledPlayback,
    settings.videoDecoder,
    settings.defaultAspectRatio,
    settings.useExternalPlayer,
    clearLoadingTimers,
    closePlayer,
    markStreamReady,
    showToast,
    updatePlaybackProgress,
  ]);

  const defaultHudTimeoutMs = Math.max(2000, (settings.hudTimeoutSec || 5) * 1000);
  const bumpHud = useCallback(
    (timeoutMs?: number) => {
      setHudVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        if (!drawerOpen && !openMenu) setHudVisible(false);
      }, timeoutMs ?? defaultHudTimeoutMs);
    },
    [drawerOpen, openMenu, defaultHudTimeoutMs]
  );

  const seekByDelta = useCallback(
    (deltaSec: number) => {
      if (useAndroidHwPlayer) {
        const target = Math.max(
          0,
          Math.min(duration || currentTime + Math.max(0, deltaSec), currentTime + deltaSec)
        );
        setCurrentTime(target);
        window.emsnyAndroid?.seekNative?.(Math.round(target * 1000));
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      const target = Math.max(0, Math.min(v.duration || v.currentTime + Math.max(0, deltaSec), v.currentTime + deltaSec));
      v.currentTime = target;
      setCurrentTime(target);
    },
    [useAndroidHwPlayer, duration, currentTime]
  );

  const togglePlay = useCallback(() => {
    if (useAndroidHwPlayer) {
      const nextPlaying = !isPlaying;
      setIsPlaying(nextPlaying);
      window.emsnyAndroid?.setNativePaused?.(!nextPlaying);
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [useAndroidHwPlayer, isPlaying]);

  // Keyboard & Android TV Remote Pro Handler (incl. 0-9 numeric channel zapping!)
  useEffect(() => {
    if (!activePlayback) return;

    const showHudAndFocusCenter = () => {
      bumpHud(5200);
      window.setTimeout(() => {
        document.getElementById('player-play-pause-btn')?.focus();
      }, 40);
    };

    const handleBackAction = () => {
      if (openMenu) {
        setOpenMenu(null);
      } else if (catPickerOpen) {
        setCatPickerOpen(false);
      } else if (drawerOpen) {
        setDrawerOpen(false);
      } else if (hudVisible && document.body.classList.contains('tv-mode') && !streamError) {
        setHudVisible(false);
      } else if (settings.remoteBackAction === 'confirm' && !streamError) {
        const now = Date.now();
        if (now - lastBackPressRef.current < 2200) {
          lastBackPressRef.current = 0;
          closePlayer();
        } else {
          lastBackPressRef.current = now;
          flashGestureFeedback('Nochmals Zurück zum Beenden');
        }
      } else {
        closePlayer();
      }
    };

    const handleNumericDigit = (digit: string) => {
      if (!isLive || zappingList.length === 0) return;
      setChannelDigits((prev) => {
        const next = (prev + digit).slice(-4);
        if (digitTimerRef.current) window.clearTimeout(digitTimerRef.current);
        digitTimerRef.current = window.setTimeout(() => {
          const num = parseInt(next, 10);
          if (num >= 1 && num <= zappingList.length) {
            playChannel(zappingList[num - 1]);
          } else {
            showToast({ variant: 'info', message: `Kanal #${num} nicht vorhanden (1–${zappingList.length})` });
          }
          setChannelDigits('');
        }, settings.numericZapTimeoutMs || 1200);
        return next;
      });
    };

    const handleRemoteAction = (remoteKey: string) => {
      if (remoteKey.startsWith('Digit')) {
        handleNumericDigit(remoteKey.replace('Digit', ''));
        return;
      }
      if (remoteKey === 'ChannelUp' && isLive) {
        switchChannel(-1);
        bumpHud(3200);
      } else if (remoteKey === 'ChannelDown' && isLive) {
        switchChannel(1);
        bumpHud(3200);
      } else if (remoteKey === 'RemoteGuide' && isLive) {
        if (activePlayback.channel?.category) setDrawerCategory(activePlayback.channel.category);
        setDrawerOpen((o) => !o);
        setHudVisible(true);
      } else if (remoteKey === 'RemoteMenu') {
        if (hudVisible) setHudVisible(false);
        else showHudAndFocusCenter();
      } else if (remoteKey === 'MediaPlayPause') {
        togglePlay();
        bumpHud();
      } else if (remoteKey === 'MediaPlay') {
        if (useAndroidHwPlayer) {
          setIsPlaying(true);
          window.emsnyAndroid?.setNativePaused?.(false);
        } else {
          videoRef.current?.play().catch(() => {});
        }
      } else if (remoteKey === 'MediaPause') {
        if (useAndroidHwPlayer) {
          setIsPlaying(false);
          window.emsnyAndroid?.setNativePaused?.(true);
        } else {
          videoRef.current?.pause();
        }
        bumpHud();
      } else if (remoteKey === 'MediaFastForward' && !isLive) {
        seekByDelta(10);
        flashGestureFeedback('+10 Sek.');
        bumpHud();
      } else if (remoteKey === 'MediaRewind' && !isLive) {
        seekByDelta(-10);
        flashGestureFeedback('−10 Sek.');
        bumpHud();
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' ||
          document.activeElement.tagName === 'TEXTAREA')
      ) {
        if (e.key === 'Escape') {
          (document.activeElement as HTMLElement).blur();
        }
        return;
      }
      if (/^[0-9]$/.test(e.key) && isLive) {
        e.preventDefault();
        handleNumericDigit(e.key);
        return;
      }
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        e.preventDefault();
        handleBackAction();
      } else if (e.key === 'ChannelUp' || e.key === 'ChannelDown' || e.key.startsWith('Media')) {
        e.preventDefault();
        handleRemoteAction(e.key);
      } else if (e.key === 'Enter' && !hudVisible && !drawerOpen && !streamError) {
        e.preventDefault();
        if (settings.remoteOkAction === 'list' && isLive) {
          if (activePlayback.channel?.category) setDrawerCategory(activePlayback.channel.category);
          setDrawerOpen(true);
          setHudVisible(true);
        } else if (settings.remoteOkAction === 'playpause') {
          togglePlay();
          bumpHud();
        } else {
          showHudAndFocusCenter();
        }
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
        bumpHud();
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
      } else if (isLive && !drawerOpen && !hudVisible && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        if (settings.remoteUpDownAction === 'list') {
          if (activePlayback.channel?.category) setDrawerCategory(activePlayback.channel.category);
          setDrawerOpen(true);
          setHudVisible(true);
        } else {
          const isUp = e.key === 'ArrowUp';
          const delta: -1 | 1 =
            settings.remoteUpDownAction === 'zap-reverse'
              ? isUp ? 1 : -1
              : isUp ? -1 : 1;
          switchChannel(delta);
          bumpHud(2800);
        }
      } else if (isLive && (e.key === 'PageUp' || e.key === 'PageDown')) {
        e.preventDefault();
        switchChannel(e.key === 'PageUp' ? -1 : 1);
      } else if (isLive && !drawerOpen && !hudVisible && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (settings.remoteLeftRightAction === 'hud') {
          showHudAndFocusCenter();
        } else if (settings.remoteLeftRightAction === 'zap') {
          switchChannel(e.key === 'ArrowLeft' ? -1 : 1);
          bumpHud(2800);
        } else {
          if (activePlayback.channel?.category) {
            setDrawerCategory(activePlayback.channel.category);
          }
          setDrawerOpen(true);
          setHudVisible(true);
        }
      } else if (e.key === 'ArrowRight' && !isLive && !hudVisible) {
        seekByDelta(10);
        flashGestureFeedback('+10 Sek.');
      } else if (e.key === 'ArrowLeft' && !isLive && !hudVisible) {
        seekByDelta(-10);
        flashGestureFeedback('−10 Sek.');
      } else if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      }
    };

    const onTvBack = () => handleBackAction();
    const onRemoteKey = (evt: Event) => {
      const detail = (evt as CustomEvent<{ key: string }>).detail;
      if (detail?.key) handleRemoteAction(detail.key);
    };

    window.addEventListener('keydown', onKey);
    window.addEventListener('emsny-tv-back', onTvBack);
    window.addEventListener('emsny-remote-key', onRemoteKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('emsny-tv-back', onTvBack);
      window.removeEventListener('emsny-remote-key', onRemoteKey);
    };
  }, [
    activePlayback,
    closePlayer,
    drawerOpen,
    openMenu,
    catPickerOpen,
    hudVisible,
    streamError,
    isLive,
    zappingList,
    useAndroidHwPlayer,
    settings.remoteBackAction,
    settings.numericZapTimeoutMs,
    settings.remoteOkAction,
    settings.remoteUpDownAction,
    settings.remoteLeftRightAction,
    switchChannel,
    togglePlay,
    seekByDelta,
    bumpHud,
    playChannel,
    showToast,
    flashGestureFeedback,
  ]);

  if (!activePlayback) return null;

  const isFav = favorites.has(activePlayback.itemId);

  const handleQualityPick = (levelIdx: number) => {
    setSelectedQuality(levelIdx);
    webSessionRef.current?.setQualityLevel(levelIdx);
    setOpenMenu(null);
  };

  const handlePiP = async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await v.requestPictureInPicture();
      }
    } catch {
      showToast({ variant: 'info', message: 'Bild-in-Bild wird auf diesem Gerät nicht unterstützt.' });
    }
  };

  const canSwitchLiveFormat = isLive && canConvertLiveFormat(activePlayback.streamUrl);
  const nextToggleFormat: 'm3u8' | 'ts' =
    (lastResolvedUrlRef.current || activePlayback.streamUrl).toLowerCase().includes('.m3u8')
      ? 'ts'
      : 'm3u8';

  const handleToggleFormat = () => {
    fallbackTriedRef.current = true;
    setFormatOverride(nextToggleFormat);
    setOpenMenu(null);
    showToast({
      variant: 'info',
      message: `Stream-Format gewechselt auf ${nextToggleFormat.toUpperCase()}`,
    });
  };

  const handleRetryStream = () => {
    setStreamError(null);
    setIsBuffering(true);
    setRetryNonce((n) => n + 1);
    setOpenMenu(null);
  };

  const handleOpenExternalPlayer = () => {
    const target = lastResolvedUrlRef.current || activePlayback.streamUrl;
    window.emsnyAndroid?.stopNativePlayer?.();
    window.emsnyAndroid?.openExternalPlayer?.(target, activePlayback.title);
    setOpenMenu(null);
  };

  // Mobile Touch Gesture Surface Handlers (Tap HUD toggle, Double-Tap Seek/Zap, Vertical Swipe Zap)
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || drawerOpen || openMenu) return;

    const changed = e.changedTouches[0];
    if (!changed) return;

    const dx = changed.clientX - start.x;
    const dy = changed.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    // Vertical swipe on Live TV -> fast channel zap (when enabled in settings)
    if (settings.touchSwipeZap && isLive && absY > 75 && absY > absX * 1.4 && Date.now() - start.time < 600) {
      if (dy < 0) {
        switchChannel(1);
        flashGestureFeedback('Nächster Kanal');
      } else {
        switchChannel(-1);
        flashGestureFeedback('Vorheriger Kanal');
      }
      bumpHud(2800);
      return;
    }

    // Tap detection (ignore drags)
    if (absX < 18 && absY < 18) {
      const w = window.innerWidth || 400;
      const side: 'left' | 'center' | 'right' =
        changed.clientX < w * 0.34 ? 'left' : changed.clientX > w * 0.66 ? 'right' : 'center';
      const now = Date.now();

      if (
        settings.touchDoubleTapAction &&
        now - lastTapRef.current.time < 290 &&
        lastTapRef.current.side === side &&
        side !== 'center'
      ) {
        if (singleTapTimerRef.current) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = { time: 0, side: 'center' };
        if (isLive) {
          switchChannel(side === 'left' ? -1 : 1);
          flashGestureFeedback(side === 'left' ? 'Vorheriger Kanal' : 'Nächster Kanal');
        } else {
          seekByDelta(side === 'left' ? -10 : 10);
          flashGestureFeedback(side === 'left' ? '−10 Sek.' : '+10 Sek.');
        }
        return;
      }

      lastTapRef.current = { time: now, side };
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = window.setTimeout(() => {
        setHudVisible((vis) => {
          if (!vis) bumpHud();
          return !vis;
        });
      }, settings.touchDoubleTapAction ? 220 : 40);
    }
  };

  const currentQualityLabel =
    selectedQuality === -1
      ? nativeResolution || activePlayback.quality || 'Auto'
      : qualityLevels.find((q) => q.index === selectedQuality)?.label || 'Auto';

  const activeCategoryLabel =
    activeDrawerCategory === '__all__'
      ? `Alle Kategorien (${playlistChannels.length})`
      : activeDrawerCategory === '__favorites__'
      ? `Favoriten (${playlistChannels.filter((c) => favorites.has(c.id)).length})`
      : activeDrawerCategory;

  const nowClock = formatClockTime();
  const currentChannelIndex = isLive
    ? zappingList.findIndex((c) => c.id === activePlayback.itemId)
    : -1;

  return (
    <div
      className="player-overlay"
      onMouseMove={() => bumpHud()}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={() => {
        if (openMenu) {
          setOpenMenu(null);
          return;
        }
        if (catPickerOpen) {
          setCatPickerOpen(false);
          return;
        }
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        // Desktop click toggles HUD cleanly
        if (!('ontouchstart' in window)) {
          setHudVisible((vis) => !vis);
        }
      }}
    >
      <video
        ref={videoRef}
        className={`player-video ${fillMode ? 'fill' : ''}`}
        muted={muted}
        playsInline
        preload="auto"
        onLoadedData={markStreamReady}
        onCanPlay={markStreamReady}
        onPlay={() => {
          setIsPlaying(true);
          markStreamReady();
        }}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={markStreamReady}
        onError={(e) => {
          const v = e.currentTarget;
          if (!v.getAttribute('src') && !webSessionRef.current) return;
          failureHandlerRef.current(
            'Stream konnte nicht abgespielt werden. Versuche das Format (M3U8/TS) zu wechseln.'
          );
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          if (isBuffering && v.currentTime > 0 && v.readyState >= 2) {
            markStreamReady();
          }
          setCurrentTime(v.currentTime);
          if (Number.isFinite(v.duration)) {
            setDuration(v.duration);
            if (!isLive && Math.floor(v.currentTime) % 5 === 0) {
              updatePlaybackProgress(activePlayback.itemId, v.currentTime, v.duration);
            }
          }
        }}
      />

      {/* Numeric TV Remote Channel Entry OSD */}
      {channelDigits && (
        <div className="player-digit-osd">
          <span>Kanal</span>
          <strong>{channelDigits}</strong>
        </div>
      )}

      {/* Touch / Remote Gesture Feedback Pill */}
      {gestureFeedback && (
        <div className="player-gesture-osd">{gestureFeedback}</div>
      )}

      {subtitlesOn && (
        <div
          className="player-subtitle-box"
          style={{ fontSize: settings.subtitleFontSizePx }}
        >
          Untertitel aktiv ({settings.preferredSubtitleLang})
        </div>
      )}

      {/* Fast Buffering Indicator */}
      {isBuffering && !streamError && (
        <div className="player-buffer-overlay">
          <div className="player-buffer-pill">
            <span className="buffer-spinner" />
            <span>
              Schnellstart ({useAndroidHwPlayer ? 'Hardware' : activeFormatLabel})…
            </span>
          </div>
          {slowBufferHint && (
            <div
              className="player-buffer-actions"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="apple-glass-pill-btn"
                onClick={handleRetryStream}
              >
                <RefreshCw size={13} />
                <span>Neu laden</span>
              </button>
              {canSwitchLiveFormat && (
                <button
                  className="apple-glass-pill-btn"
                  onClick={handleToggleFormat}
                >
                  <ArrowLeftRight size={13} />
                  <span>Auf {nextToggleFormat.toUpperCase()} wechseln</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Stream Error Overlay */}
      {streamError && (
        <div
          data-player-error="true"
          className="player-error-overlay"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="player-error-text">{streamError}</div>
          <div className="player-error-actions">
            <button className="apple-glass-pill-btn accent" onClick={handleRetryStream}>
              <RefreshCw size={14} />
              <span>Erneut versuchen</span>
            </button>
            {canSwitchLiveFormat && (
              <button className="apple-glass-pill-btn" onClick={handleToggleFormat}>
                <ArrowLeftRight size={14} />
                <span>Auf {nextToggleFormat.toUpperCase()} wechseln</span>
              </button>
            )}
            {useAndroidHwPlayer && (
              <button className="apple-glass-pill-btn" onClick={handleOpenExternalPlayer}>
                <ExternalLink size={14} />
                <span>Externer Player (VLC / System)</span>
              </button>
            )}
            <button className="apple-glass-pill-btn" onClick={closePlayer}>
              Zurück
            </button>
          </div>
        </div>
      )}

      {/* ================= APPLE TV LIQUID GLASS PLAYER HUD ================= */}
      <div className={`player-hud ${hudVisible || drawerOpen ? '' : 'hidden-hud'}`}>
        {/* TOP BAR — Left Grouped Glass Pill & Right Inline Volume Pill */}
        <div className="player-top-bar" onClick={(e) => e.stopPropagation()}>
          <div className="player-glass-capsule">
            <button
              id="player-back-btn"
              className="player-capsule-btn"
              onClick={closePlayer}
              aria-label="Player schließen"
              title="Zurück (Esc)"
            >
              <ArrowLeft size={17} />
            </button>
            <button
              className="player-capsule-btn"
              onClick={handlePiP}
              aria-label="Bild-in-Bild"
              title="Bild-in-Bild"
            >
              <PictureInPicture2 size={16} />
            </button>
            <button
              className="player-capsule-btn"
              onClick={() => openMultiView(activePlayback.channel || channels[0])}
              aria-label="Multi-View"
              title="Multi-View"
            >
              <Columns2 size={16} />
            </button>
            {isLive ? (
              <button
                className="player-capsule-btn"
                onClick={() => {
                  if (activePlayback.channel) {
                    const durMin =
                      (settings.recordingDefaultDurationMin || 60) +
                      (settings.recordingTrailMin || 0);
                    scheduleRecording(
                      activePlayback.channel,
                      activePlayback.subtitle || activePlayback.title,
                      Date.now(),
                      Date.now() + durMin * 60 * 1000
                    );
                  }
                }}
                aria-label="Aufnehmen"
                title="Sendung aufnehmen"
              >
                <CalendarClock size={16} />
              </button>
            ) : (
              <button
                className="player-capsule-btn"
                onClick={() =>
                  startDownload({
                    title: activePlayback.title,
                    subtitle: activePlayback.subtitle || 'VOD',
                    itemType: activePlayback.type === 'episode' ? 'episode' : 'movie',
                    streamUrl: activePlayback.streamUrl,
                  })
                }
                aria-label="Herunterladen"
                title="Herunterladen"
              >
                <Download size={16} />
              </button>
            )}
          </div>

          <div className="player-top-controls">
            {qualityLevels.length > 1 && (
              <div style={{ position: 'relative' }}>
                <button
                  className="player-quality-pill"
                  onClick={() => setOpenMenu(openMenu === 'quality' ? null : 'quality')}
                >
                  <span>{currentQualityLabel}</span>
                  <ChevronDown size={13} />
                </button>
                {openMenu === 'quality' && (
                  <div className="player-popover">
                    <button className="dropdown-item" onClick={() => handleQualityPick(-1)}>
                      <span>Auto</span>
                    </button>
                    {qualityLevels.map((lvl) => (
                      <button
                        key={lvl.index}
                        className="dropdown-item"
                        onClick={() => handleQualityPick(lvl.index)}
                      >
                        <span>{lvl.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Apple TV style inline Volume Capsule */}
            <div className="player-volume-capsule">
              <input
                className="player-volume-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="Lautstärke"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setVolume(val);
                  setMuted(val === 0);
                  if (videoRef.current) videoRef.current.volume = val;
                }}
              />
              <button
                className="player-capsule-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? 'Ton an' : 'Stumm'}
                title="Ton umschalten (M)"
              >
                {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
            </div>
          </div>
        </div>

        {/* CENTER APPLE TV TRANSPORT CONTROLS (Prev/Rewind · Play/Pause · Next/Forward) */}
        <div
          className="player-center-transport"
          onClick={(e) => e.stopPropagation()}
        >
          {isLive ? (
            <button
              id="player-prev-channel-btn"
              className="player-transport-side"
              onClick={() => switchChannel(-1)}
              title="Vorheriger Kanal (↑)"
              aria-label="Vorheriger Kanal"
            >
              <SkipBack size={22} fill="currentColor" />
            </button>
          ) : (
            <button
              id="player-rewind-btn"
              className="player-transport-side"
              onClick={() => {
                seekByDelta(-10);
                flashGestureFeedback('−10 Sek.');
              }}
              title="10 Sekunden zurück"
              aria-label="10 Sekunden zurück"
            >
              <RotateCcw size={22} />
              <span className="transport-sec-tag">10</span>
            </button>
          )}

          <button
            id="player-play-pause-btn"
            className="player-transport-main"
            onClick={togglePlay}
            title={isPlaying ? 'Pause' : 'Abspielen'}
            aria-label={isPlaying ? 'Pause' : 'Abspielen'}
          >
            {isPlaying ? (
              <Pause size={28} fill="currentColor" />
            ) : (
              <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
            )}
          </button>

          {isLive ? (
            <button
              id="player-next-channel-btn"
              className="player-transport-side"
              onClick={() => switchChannel(1)}
              title="Nächster Kanal (↓)"
              aria-label="Nächster Kanal"
            >
              <SkipForward size={22} fill="currentColor" />
            </button>
          ) : (
            <button
              id="player-forward-btn"
              className="player-transport-side"
              onClick={() => {
                seekByDelta(10);
                flashGestureFeedback('+10 Sek.');
              }}
              title="10 Sekunden vor"
              aria-label="10 Sekunden vor"
            >
              <RotateCw size={22} />
              <span className="transport-sec-tag">10</span>
            </button>
          )}
        </div>

        {/* BOTTOM AREA — Title Stack + Right Glass Pill + Full-Width Apple Scrubber */}
        <div className="player-bottom-area" onClick={(e) => e.stopPropagation()}>
          <div className="player-bottom-row">
            <div className="player-info-block">
              <span className="player-sub-label">
                {isLive
                  ? `${settings.showChannelNumbers && currentChannelIndex >= 0 ? `#${currentChannelIndex + 1} · ` : ''}${
                      activePlayback.channel?.category || activePlayback.playlistName
                    }`
                  : activePlayback.subtitle || activePlayback.playlistName}
              </span>
              <h2 className="player-main-title">
                {cleanDisplayName(activePlayback.title, settings.cleanNames)}
              </h2>
              <div className="player-tech-badges">
                <span className="tech-badge">
                  {useAndroidHwPlayer
                    ? nativeVideoCodec
                      ? `HW · ${nativeVideoCodec}`
                      : 'HW PLAYER'
                    : activeFormatLabel}
                </span>
                {(nativeResolution || activePlayback.quality) && (
                  <span className="tech-badge">{nativeResolution || activePlayback.quality}</span>
                )}
                {(nativeAudioCodec || activePlayback.audioFormat) && (
                  <span className="tech-badge">{nativeAudioCodec || activePlayback.audioFormat}</span>
                )}
                {settings.showStreamTelemetry && startupMs !== null && (
                  <span className="tech-badge tech-badge-fast">
                    ⚡ {(startupMs / 1000).toFixed(1)}s
                  </span>
                )}
                {settings.showStreamTelemetry && bufferAheadSec > 0.2 && (
                  <span className="tech-badge">
                    Puffer {bufferAheadSec.toFixed(1)}s
                  </span>
                )}
              </div>
            </div>

            <div className="player-right-actions">
              <div className="player-glass-capsule">
                <button
                  id="player-favorite-btn"
                  className="player-capsule-btn"
                  onClick={() => toggleFavorite(activePlayback.itemId)}
                  style={{ color: isFav ? 'var(--accent-red)' : '#ffffff' }}
                  title="Favorit"
                  aria-label="Favorit"
                >
                  <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
                </button>

                {/* Kanalliste direkt neben Favoriten */}
                <button
                  id="player-channellist-btn"
                  className="player-capsule-btn"
                  onClick={() => {
                    if (!drawerOpen && activePlayback.channel?.category) {
                      setDrawerCategory(activePlayback.channel.category);
                    }
                    setDrawerOpen((o) => !o);
                  }}
                  style={{
                    color: drawerOpen ? 'var(--accent-blue)' : '#ffffff',
                    background: drawerOpen ? 'rgba(10, 132, 255, 0.22)' : 'transparent',
                  }}
                  title={isLive ? 'Kanalliste' : 'Episoden'}
                  aria-label={isLive ? 'Kanalliste' : 'Episoden'}
                >
                  {isLive ? <ListVideo size={17} /> : <List size={17} />}
                </button>

                <button
                  className="player-capsule-btn"
                  onClick={() => {
                    setSubtitlesOn((s) => !s);
                    showToast({
                      variant: 'info',
                      message: subtitlesOn
                        ? 'Untertitel deaktiviert'
                        : `Untertitel aktiviert (${settings.preferredSubtitleLang})`,
                    });
                  }}
                  style={{ color: subtitlesOn ? 'var(--accent-blue)' : '#ffffff' }}
                  title="Untertitel"
                  aria-label="Untertitel"
                >
                  <Subtitles size={16} />
                </button>

                <div style={{ position: 'relative' }}>
                  <button
                    className="player-capsule-btn"
                    onClick={() => {
                      if (useAndroidHwPlayer && nativeAudioTracks.length > 0) {
                        setOpenMenu(openMenu === 'audio' ? null : 'audio');
                      } else {
                        showToast({
                          variant: 'info',
                          message: `Audiospur: ${settings.preferredAudioLang} (${
                            nativeAudioCodec || activePlayback.audioFormat || 'STEREO'
                          })`,
                        });
                      }
                    }}
                    title="Audiospur"
                    aria-label="Audiospur"
                  >
                    <AudioWaveform size={16} />
                  </button>
                  {openMenu === 'audio' && nativeAudioTracks.length > 0 && (
                    <div className="player-popover" style={{ top: 'auto', bottom: 44, right: 0 }}>
                      {nativeAudioTracks.map((trk) => (
                        <button
                          key={trk.index}
                          className="dropdown-item"
                          onClick={() => {
                            window.emsnyAndroid?.selectNativeAudioTrack?.(trk.index);
                            setOpenMenu(null);
                            showToast({ variant: 'info', message: `Hardware-Audio: ${trk.label}` });
                          }}
                        >
                          <span>{trk.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ position: 'relative' }}>
                  <button
                    className="player-capsule-btn"
                    onClick={() => setOpenMenu(openMenu === 'more' ? null : 'more')}
                    title="Weitere Optionen"
                    aria-label="Weitere Optionen"
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {openMenu === 'more' && (
                    <div className="player-popover" style={{ top: 'auto', bottom: 44, right: 0 }}>
                      <button className="dropdown-item" onClick={handleRetryStream}>
                        <RefreshCw size={14} />
                        <span>Stream neu laden</span>
                      </button>
                      {canSwitchLiveFormat && (
                        <button className="dropdown-item" onClick={handleToggleFormat}>
                          <ArrowLeftRight size={14} />
                          <span>Auf {nextToggleFormat.toUpperCase()} wechseln</span>
                        </button>
                      )}
                      <button
                        className="dropdown-item"
                        onClick={() => {
                          setFillMode((f) => !f);
                          setOpenMenu(null);
                        }}
                      >
                        <Maximize2 size={14} />
                        <span>Bild: {fillMode ? 'Ausfüllen' : 'Original'}</span>
                      </button>
                      {useAndroidHwPlayer && (
                        <button className="dropdown-item" onClick={handleOpenExternalPlayer}>
                          <ExternalLink size={14} />
                          <span>Externer Player (VLC / System)</span>
                        </button>
                      )}
                      <button
                        className="dropdown-item"
                        onClick={() => {
                          setOpenMenu(null);
                          setActiveModal({ type: 'settings' });
                        }}
                      >
                        <Settings size={14} />
                        <span>Einstellungen</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Apple TV Full-Width Inline Scrubber Row */}
          <div className="player-scrubber-row">
            <span className="player-time-stamp">
              {isLive ? (
                <>
                  <span className="live-dot" />
                  <strong>LIVE</strong>
                </>
              ) : (
                formatTime(currentTime)
              )}
            </span>

            <input
              className="player-scrubber"
              type="range"
              min={0}
              max={isLive ? 100 : duration || 100}
              value={isLive ? 100 : currentTime}
              onChange={(e) => {
                if (isLive) return;
                const t = Number(e.target.value);
                if (useAndroidHwPlayer) {
                  window.emsnyAndroid?.seekNative?.(Math.round(t * 1000));
                  setCurrentTime(t);
                } else if (videoRef.current) {
                  videoRef.current.currentTime = t;
                  setCurrentTime(t);
                }
              }}
            />

            <span className="player-time-stamp right">
              {isLive
                ? `${settings.showClockInPlayer ? nowClock : ''}${
                    settings.showClockInPlayer && activePlayback.subtitle ? ' · ' : ''
                  }${activePlayback.subtitle || ''}`
                : `-${formatTime(Math.max(0, duration - currentTime))}`}
            </span>
          </div>

          {/* Subtle Android TV Remote Guide Hint */}
          {settings.showTvRemoteHints && (
            <div className="tv-remote-hint-bar">
              <span><strong>OK</strong> Steuern</span>
              <span><strong>↑ ↓ / CH</strong> Sender wechseln</span>
              <span><strong>← →</strong> Kanalliste</span>
              <span><strong>0–9</strong> Kanalnummer</span>
              <span><strong>Zurück</strong> Schließen</span>
            </div>
          )}
        </div>
      </div>

      {/* Kanalliste / Episoden Drawer */}
      {drawerOpen && (
        <div
          id="player-channel-drawer"
          className="player-drawer"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="player-drawer-header">
            <strong>{isLive ? 'Kanalliste' : 'Episoden'}</strong>
            <button
              className="icon-btn"
              onClick={() => setDrawerOpen(false)}
              aria-label="Schließen"
            >
              <X size={16} />
            </button>
          </div>

          {isLive ? (
            <>
              {/* Kategorie-Auswahl ganz oben in der Kanalliste */}
              <div style={{ position: 'relative' }}>
                <button
                  id="player-drawer-category-btn"
                  type="button"
                  className="player-drawer-cat-btn"
                  onClick={() => setCatPickerOpen((o) => !o)}
                >
                  <span className="truncate">{activeCategoryLabel}</span>
                  <ChevronDown
                    size={15}
                    style={{
                      flexShrink: 0,
                      transform: catPickerOpen ? 'rotate(180deg)' : 'none',
                      transition: 'transform 0.15s ease',
                    }}
                  />
                </button>

                {catPickerOpen && (
                  <div id="player-drawer-category-menu" className="player-drawer-cat-menu">
                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setDrawerCategory('__all__');
                        setCatPickerOpen(false);
                      }}
                    >
                      <span style={{ width: 16 }}>
                        {activeDrawerCategory === '__all__' && <Check size={14} color="var(--accent-blue)" />}
                      </span>
                      <span style={{ flex: 1 }}>Alle Kategorien</span>
                      <span className="muted-count">{playlistChannels.length}</span>
                    </button>

                    <button
                      type="button"
                      className="dropdown-item"
                      onClick={() => {
                        setDrawerCategory('__favorites__');
                        setCatPickerOpen(false);
                      }}
                    >
                      <span style={{ width: 16 }}>
                        {activeDrawerCategory === '__favorites__' && <Check size={14} color="var(--accent-blue)" />}
                      </span>
                      <span style={{ flex: 1 }}>Favoriten</span>
                      <span className="muted-count">
                        {playlistChannels.filter((c) => favorites.has(c.id)).length}
                      </span>
                    </button>

                    <div className="drawer-divider" />

                    {categoryList.map((cat) => (
                      <button
                        key={cat.name}
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          setDrawerCategory(cat.name);
                          setCatPickerOpen(false);
                        }}
                      >
                        <span style={{ width: 16 }}>
                          {activeDrawerCategory === cat.name && <Check size={14} color="var(--accent-blue)" />}
                        </span>
                        <span className="truncate" style={{ flex: 1 }}>{cat.name}</span>
                        <span className="muted-count">{cat.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="player-drawer-search">
                <Search size={14} className="drawer-search-icon" />
                <input
                  type="text"
                  placeholder="Kanal suchen..."
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                />
                {drawerSearch && (
                  <button type="button" onClick={() => setDrawerSearch('')} aria-label="Leeren">
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="player-drawer-list">
                {drawerChannels.map((ch, idx) => {
                  const isActive = ch.id === activePlayback.itemId;
                  const prog = getCurrentProgram(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className={`channel-drawer-item ${isActive ? 'active' : ''}`}
                      onClick={() => playChannel(ch)}
                    >
                      {settings.showChannelNumbers && (
                        <span className="drawer-ch-num">{idx + 1}</span>
                      )}
                      <span
                        className="drawer-ch-logo"
                        style={{
                          background: ch.logoBg || '#25252b',
                          color: ch.logoAccent || '#fff',
                        }}
                      >
                        {ch.logo ? (
                          <img src={ch.logo} alt="" />
                        ) : (
                          ch.logoText?.slice(0, 5)
                        )}
                      </span>
                      <div className="drawer-ch-meta">
                        <div className="drawer-ch-name">
                          {cleanDisplayName(ch.name, settings.cleanNames)}
                        </div>
                        <div className="drawer-ch-sub">
                          {prog ? prog.title : ch.category}
                        </div>
                      </div>
                      {ch.quality && <span className="quality-mini-badge">{ch.quality}</span>}
                    </button>
                  );
                })}
                {drawerChannels.length === 0 && (
                  <div className="drawer-empty">Keine Kanäle in dieser Kategorie.</div>
                )}
              </div>
            </>
          ) : (
            <div className="player-drawer-list">
              {activePlayback.series?.seasons.flatMap((s) =>
                s.episodes.map((ep) => (
                  <button
                    key={ep.id}
                    className="channel-drawer-item"
                    onClick={() => {
                      if (activePlayback.series) playEpisode(activePlayback.series, ep);
                      setDrawerOpen(false);
                    }}
                  >
                    <span className="drawer-ch-num">{ep.code}</span>
                    <span className="drawer-ch-name">{ep.title}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
