import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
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
  Search,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildProxyStreamUrl, isNativeIosApp } from '../services/iptvApi';
import { cleanDisplayName } from '../services/parsers';

type FormatOverride = 'auto' | 'm3u8' | 'ts';

function isAppleMobilePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || isNativeIosApp();
}

function hasAndroidHardwarePlayer(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.emsnyAndroid?.hasNativePlayer?.());
  } catch {
    return false;
  }
}

function detectStreamKind(url: string): 'm3u8' | 'ts' | 'other' {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'm3u8';
  if (lower.endsWith('.ts') || lower.includes('.ts?')) return 'ts';
  return 'other';
}

function canConvertLiveFormat(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8') || lower.endsWith('.ts') || lower.includes('.ts?')) {
    return true;
  }
  return /^https?:\/\/[^/]+\/[^/]+\/[^/]+\/\d+(\?.*)?$/i.test(url);
}

function convertLiveFormatUrl(url: string, target: 'm3u8' | 'ts'): string {
  if (target === 'm3u8') {
    if (/\.ts(\?.*)?$/i.test(url)) {
      return url.replace(/\.ts(\?.*)?$/i, '.m3u8$1');
    }
    const xtreamMatch = url.match(/^(https?:\/\/[^/]+)\/([^/]+)\/([^/]+)\/(\d+)(\?.*)?$/i);
    if (xtreamMatch) {
      const [, origin, user, pass, id, query = ''] = xtreamMatch;
      return `${origin}/live/${user}/${pass}/${id}.m3u8${query}`;
    }
    return url;
  }
  if (/\.m3u8(\?.*)?$/i.test(url)) {
    return url.replace(/\.m3u8(\?.*)?$/i, '.ts$1');
  }
  return url;
}

function resolveLiveStreamUrl(
  rawUrl: string,
  isLive: boolean,
  formatOverride: FormatOverride,
  preferredLiveFormat: 'ts' | 'm3u8',
  isAppleMobile: boolean
): { url: string; effectiveFormat: 'm3u8' | 'ts' | 'other' } {
  if (!isLive) {
    return { url: rawUrl, effectiveFormat: detectStreamKind(rawUrl) };
  }
  if (formatOverride === 'm3u8') {
    const converted = convertLiveFormatUrl(rawUrl, 'm3u8');
    return { url: converted, effectiveFormat: detectStreamKind(converted) };
  }
  if (formatOverride === 'ts') {
    const converted = convertLiveFormatUrl(rawUrl, 'ts');
    return { url: converted, effectiveFormat: detectStreamKind(converted) };
  }
  const kind = detectStreamKind(rawUrl);
  // On iPhone/iPad (AVPlayer), raw .ts cannot play -> always prefer HLS (.m3u8)
  if (isAppleMobile && kind !== 'm3u8' && canConvertLiveFormat(rawUrl)) {
    const converted = convertLiveFormatUrl(rawUrl, 'm3u8');
    return { url: converted, effectiveFormat: detectStreamKind(converted) };
  }
  // On Desktop/Web, if preferredLiveFormat is m3u8, upgrade legacy saved Xtream .ts URLs automatically
  if (!isAppleMobile && preferredLiveFormat === 'm3u8' && kind === 'ts' && rawUrl.includes('/live/')) {
    const converted = convertLiveFormatUrl(rawUrl, 'm3u8');
    return { url: converted, effectiveFormat: detectStreamKind(converted) };
  }
  return { url: rawUrl, effectiveFormat: kind };
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
    settings,
    showToast,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const switchTimerRef = useRef<number | null>(null);
  const stallTimerRef = useRef<number | null>(null);
  const slowHintTimerRef = useRef<number | null>(null);
  const fallbackTriedRef = useRef(false);
  const mediaRecoveryTriedRef = useRef(false);
  const failureHandlerRef = useRef<(reason: string) => void>(() => {});
  const lastPlaybackKeyRef = useRef<string>('');
  const lastResolvedUrlRef = useRef<string>('');
  const nativeReadyRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [fillMode, setFillMode] = useState(false);
  const [qualityLevels, setQualityLevels] = useState<Array<{ index: number; label: string }>>([]);
  const [selectedQuality, setSelectedQuality] = useState(-1);
  const [openMenu, setOpenMenu] = useState<'quality' | 'volume' | 'subtitles' | 'audio' | 'more' | null>(null);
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
  const [nativeVideoCodec, setNativeVideoCodec] = useState('');
  const [nativeAudioCodec, setNativeAudioCodec] = useState('');
  const [nativeResolution, setNativeResolution] = useState('');
  const [nativeAudioTracks, setNativeAudioTracks] = useState<Array<{ index: number; label: string }>>([]);

  const isLive = activePlayback?.type === 'live';
  const useAndroidHwPlayer = hasAndroidHardwarePlayer();

  // Reset per-channel format override and fallback state when switching items
  const playbackKey = activePlayback ? `${activePlayback.itemId}::${activePlayback.streamUrl}` : '';
  useEffect(() => {
    if (playbackKey !== lastPlaybackKeyRef.current) {
      lastPlaybackKeyRef.current = playbackKey;
      fallbackTriedRef.current = false;
      mediaRecoveryTriedRef.current = false;
      setFormatOverride('auto');
      setRetryNonce(0);
    }
  }, [playbackKey]);

  // Sync drawer category to the active channel's category whenever channel changes
  useEffect(() => {
    if (activePlayback?.type === 'live' && activePlayback.channel?.category) {
      setDrawerCategory(activePlayback.channel.category);
      setCatPickerOpen(false);
    }
  }, [activePlayback?.itemId, activePlayback?.type, activePlayback?.channel?.category]);

  // Channels belonging to the active playlist (fallback to all channels)
  const playlistChannels = useMemo(() => {
    if (!activePlayback) return channels;
    const samePl = channels.filter((c) => c.playlistId === activePlayback.playlistId);
    return samePl.length > 0 ? samePl : channels;
  }, [channels, activePlayback]);

  // Distinct categories in the active playlist with counts
  const categoryList = useMemo(() => {
    const counts = new Map<string, number>();
    playlistChannels.forEach((ch) => {
      counts.set(ch.category, (counts.get(ch.category) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [playlistChannels]);

  // Effective selected category for the drawer (defaults to current channel's category)
  const activeDrawerCategory =
    drawerCategory || activePlayback?.channel?.category || categoryList[0]?.name || '__all__';

  // Channels shown in the Kanalliste drawer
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

  // Channel list used for Prev / Next channel stepping (current category, fallback to playlist)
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
  }, [clearLoadingTimers]);

  // Keep native hardware player volume/mute and fillMode synced
  useEffect(() => {
    if (!useAndroidHwPlayer || !activePlayback) return;
    window.emsnyAndroid?.setNativeVolume?.(muted ? 0 : volume);
  }, [useAndroidHwPlayer, activePlayback, muted, volume]);

  useEffect(() => {
    if (!useAndroidHwPlayer || !activePlayback) return;
    window.emsnyAndroid?.setNativeFillMode?.(fillMode);
  }, [useAndroidHwPlayer, activePlayback, fillMode]);

  useEffect(() => {
    if (!activePlayback || !videoRef.current) return;
    const video = videoRef.current;
    let cancelled = false;

    setStreamError(null);
    setIsBuffering(true);
    setSlowBufferHint(false);
    setQualityLevels([]);
    setSelectedQuality(-1);
    setNativeVideoCodec('');
    setNativeAudioCodec('');
    setNativeResolution('');
    setNativeAudioTracks([]);
    mediaRecoveryTriedRef.current = false;
    nativeReadyRef.current = false;

    const rawUrl = activePlayback.streamUrl;
    const isAppleMobile = isAppleMobilePlatform();
    const { url: resolvedRawUrl, effectiveFormat } = resolveLiveStreamUrl(
      rawUrl,
      isLive,
      formatOverride,
      settings.preferredLiveFormat,
      isAppleMobile
    );
    lastResolvedUrlRef.current = resolvedRawUrl;

    const isDirectPublicHls =
      resolvedRawUrl.includes('mux.dev') ||
      resolvedRawUrl.includes('akamaihd.net') ||
      resolvedRawUrl.includes('apple.com') ||
      resolvedRawUrl.includes('unified-streaming.com');

    const streamUrl = isDirectPublicHls
      ? resolvedRawUrl
      : buildProxyStreamUrl(resolvedRawUrl, settings.userAgent);

    const isTs = effectiveFormat === 'ts';
    const isHls = effectiveFormat === 'm3u8';
    setActiveFormatLabel(useAndroidHwPlayer ? 'HW' : isHls ? 'HLS' : isTs ? 'TS' : 'NATIV');

    const handleFailure = (reason: string) => {
      if (cancelled) return;
      clearLoadingTimers();

      // Automatic fallback between M3U8 and TS for live streams (once per channel)
      if (isLive && !fallbackTriedRef.current && canConvertLiveFormat(rawUrl)) {
        const nextFormat: 'm3u8' | 'ts' | null = isAppleMobile
          ? effectiveFormat !== 'm3u8'
            ? 'm3u8'
            : null
          : effectiveFormat === 'm3u8'
          ? 'ts'
          : 'm3u8';

        if (nextFormat) {
          fallbackTriedRef.current = true;
          showToast({
            variant: 'info',
            message: `Wechsle automatisch auf ${nextFormat.toUpperCase()}-Stream…`,
          });
          setFormatOverride(nextFormat);
          return;
        }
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

    const cleanup = () => {
      cancelled = true;
      clearLoadingTimers();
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
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy();
        } catch {
          // ignore
        }
        hlsRef.current = null;
      }
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.pause();
          mpegtsRef.current.unload();
          mpegtsRef.current.detachMediaElement();
          mpegtsRef.current.destroy();
        } catch {
          // ignore
        }
        mpegtsRef.current = null;
      }
      // Abort previous native <video> connection immediately so IPTV single-connection servers free the slot
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore
      }
    };

    cleanup();
    cancelled = false;

    // Show quick format/retry helper if stream takes longer than 4.5s
    slowHintTimerRef.current = window.setTimeout(() => {
      if (!cancelled && (useAndroidHwPlayer ? !nativeReadyRef.current : video.readyState < 2)) {
        setSlowBufferHint(true);
      }
    }, 4500);

    // Watchdog: if initial buffering stalls for 14s, try fallback format automatically
    stallTimerRef.current = window.setTimeout(() => {
      if (!cancelled && (useAndroidHwPlayer ? !nativeReadyRef.current : video.readyState < 2)) {
        handleFailure(
          'Stream reagiert sehr langsam oder antwortet nicht. Wechsle das Format (M3U8/TS) oder versuche es erneut.'
        );
      }
    }, 14000);

    // 1. Android / Android TV: Native Media3 Hardware Audio & Video Player (MediaCodec + AudioTrack!)
    if (useAndroidHwPlayer && window.emsnyAndroid?.playNative) {
      document.documentElement.classList.add('native-player-active');
      document.body.classList.add('native-player-active');

      onNativeEvent = (evt: Event) => {
        if (cancelled) return;
        const data = (evt as CustomEvent<{
          type: 'state' | 'error';
          isBuffering?: boolean;
          isPlaying?: boolean;
          currentTime?: number;
          duration?: number;
          width?: number;
          height?: number;
          videoCodec?: string;
          audioCodec?: string;
          audioTracks?: Array<{ index: number; label: string }>;
          message?: string;
        }>).detail;
        if (!data) return;

        if (data.type === 'error') {
          handleFailure(data.message || 'Hardware-Player konnte den Stream nicht abspielen.');
          return;
        }

        if (typeof data.isPlaying === 'boolean') {
          setIsPlaying(data.isPlaying);
        }
        if (typeof data.isBuffering === 'boolean') {
          if (!data.isBuffering || data.isPlaying) {
            nativeReadyRef.current = true;
            clearLoadingTimers();
            setIsBuffering(false);
            setStreamError(null);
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
        resolvedRawUrl,
        settings.userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
        isLive,
        Math.round((activePlayback.startAtSeconds || 0) * 1000),
        fillMode
      );
      window.emsnyAndroid.setNativeVolume?.(muted ? 0 : volume);

      return cleanup;
    }

    const isAppleNativeHls =
      isHls &&
      isAppleMobile &&
      Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

    if (isAppleNativeHls) {
      video.src = streamUrl;
      video.load();
      video.play().catch(() => {});
    } else if (isTs && mpegts.isSupported()) {
      const player = mpegts.createPlayer(
        {
          type: 'mpegts',
          isLive,
          url: streamUrl,
        },
        {
          enableWorker: true,
          enableStashBuffer: false,
          stashInitialSize: 128,
          lazyLoad: false,
          autoCleanupSourceBuffer: true,
          autoCleanupMaxBackwardDuration: 12,
          autoCleanupMinBackwardDuration: 6,
          liveBufferLatencyChasing: isLive,
          liveBufferLatencyMaxLatency: 3.5,
          liveBufferLatencyMinRemain: 0.8,
        }
      );
      mpegtsRef.current = player;
      player.attachMediaElement(video);
      player.on(mpegts.Events.ERROR, (_errType, errDetail) => {
        handleFailure(`TS-Stream-Fehler (${String(errDetail || 'Verbindung')}).`);
      });
      player.load();
      video.play().catch(() => {});
    } else if (isHls && settings.playerEngine === 'hlsjs' && Hls.isSupported()) {
      const targetBuf = Math.max(2, Math.min(settings.bufferDurationSec || 3, 6));
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: isLive,
        startFragPrefetch: true,
        maxBufferLength: isLive ? Math.max(4, targetBuf * 2) : Math.max(10, targetBuf * 4),
        maxMaxBufferLength: isLive ? 15 : 30,
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 5,
        backBufferLength: isLive ? 8 : 30,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 2,
        levelLoadingTimeOut: 12000,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 3,
        startLevel: -1,
      });
      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
        if (cancelled) return;
        const lvls = data.levels.map((l, idx) => ({
          index: idx,
          label: l.height >= 2160 ? '4K' : l.height ? `${l.height}p` : `Stufe ${idx + 1}`,
        }));
        setQualityLevels(lvls);
        if (activePlayback.startAtSeconds && activePlayback.startAtSeconds > 5) {
          video.currentTime = activePlayback.startAtSeconds;
        }
        video.play().catch(() => {});
      });
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal || cancelled) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !mediaRecoveryTriedRef.current) {
          mediaRecoveryTriedRef.current = true;
          hls.recoverMediaError();
          return;
        }
        handleFailure('HLS-Stream konnte nicht geladen werden. Prüfe Format oder Verbindung.');
      });
    } else {
      video.src = streamUrl;
      video.load();
      video.play().catch(() => {});
    }

    return cleanup;
  }, [
    activePlayback,
    isLive,
    useAndroidHwPlayer,
    formatOverride,
    retryNonce,
    settings.bufferDurationSec,
    settings.playerEngine,
    settings.preferredLiveFormat,
    settings.userAgent,
    clearLoadingTimers,
    showToast,
    updatePlaybackProgress,
  ]);

  // Keyboard & Android TV Remote shortcuts
  useEffect(() => {
    if (!activePlayback) return;

    const showHudAndFocus = () => {
      setHudVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = window.setTimeout(() => {
        if (!drawerOpen && !openMenu) setHudVisible(false);
      }, 4800);
      window.setTimeout(() => {
        const btn = document.getElementById('player-play-pause-btn');
        btn?.focus();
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
      } else {
        closePlayer();
      }
    };

    const togglePlayState = () => {
      if (useAndroidHwPlayer) {
        const nextPlaying = !isPlaying;
        setIsPlaying(nextPlaying);
        window.emsnyAndroid?.setNativePaused?.(!nextPlaying);
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    };

    const seekByDelta = (deltaSec: number) => {
      if (useAndroidHwPlayer) {
        const target = Math.max(0, Math.min(duration || currentTime + Math.max(0, deltaSec), currentTime + deltaSec));
        setCurrentTime(target);
        window.emsnyAndroid?.seekNative?.(Math.round(target * 1000));
        return;
      }
      const v = videoRef.current;
      if (!v) return;
      v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + deltaSec));
    };

    const handleRemoteAction = (remoteKey: string) => {
      if (remoteKey === 'ChannelUp' && isLive) {
        switchChannel(-1);
        setHudVisible(true);
      } else if (remoteKey === 'ChannelDown' && isLive) {
        switchChannel(1);
        setHudVisible(true);
      } else if (remoteKey === 'MediaPlayPause') {
        togglePlayState();
        setHudVisible(true);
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
        setHudVisible(true);
      } else if (remoteKey === 'MediaFastForward' && !isLive) {
        seekByDelta(15);
        setHudVisible(true);
      } else if (remoteKey === 'MediaRewind' && !isLive) {
        seekByDelta(-15);
        setHudVisible(true);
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
      if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack') {
        e.preventDefault();
        handleBackAction();
      } else if (e.key === 'ChannelUp' || e.key === 'ChannelDown' || e.key.startsWith('Media')) {
        e.preventDefault();
        handleRemoteAction(e.key);
      } else if (e.key === 'Enter' && !hudVisible && !drawerOpen && !streamError) {
        e.preventDefault();
        showHudAndFocus();
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlayState();
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
      } else if (isLive && !drawerOpen && !hudVisible && (e.key === 'ArrowUp' || e.key === 'PageUp')) {
        e.preventDefault();
        switchChannel(-1);
      } else if (isLive && !drawerOpen && !hudVisible && (e.key === 'ArrowDown' || e.key === 'PageDown')) {
        e.preventDefault();
        switchChannel(1);
      } else if (isLive && (e.key === 'PageUp' || e.key === 'PageDown')) {
        e.preventDefault();
        switchChannel(e.key === 'PageUp' ? -1 : 1);
      } else if (isLive && !drawerOpen && !hudVisible && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (activePlayback.channel?.category) {
          setDrawerCategory(activePlayback.channel.category);
        }
        setDrawerOpen(true);
        setHudVisible(true);
      } else if (e.key === 'ArrowRight' && !isLive && !hudVisible) {
        seekByDelta(10);
      } else if (e.key === 'ArrowLeft' && !isLive && !hudVisible) {
        seekByDelta(-10);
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
    isPlaying,
    currentTime,
    duration,
    useAndroidHwPlayer,
    switchChannel,
  ]);

  if (!activePlayback) return null;

  const isFav = favorites.has(activePlayback.itemId);

  const bumpHud = () => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!drawerOpen && !openMenu) setHudVisible(false);
    }, 4200);
  };

  const togglePlay = () => {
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
  };

  const handleQualityPick = (levelIdx: number) => {
    setSelectedQuality(levelIdx);
    if (hlsRef.current) {
      hlsRef.current.currentLevel = levelIdx;
    }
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
      showToast({ variant: 'info', message: 'Bild-in-Bild wird in diesem Browser nicht unterstützt.' });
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

  const currentQualityLabel =
    selectedQuality === -1
      ? activePlayback.quality || '4K'
      : qualityLevels.find((q) => q.index === selectedQuality)?.label || 'Auto';

  const activeCategoryLabel =
    activeDrawerCategory === '__all__'
      ? `Alle Kategorien (${playlistChannels.length})`
      : activeDrawerCategory === '__favorites__'
      ? `Favoriten (${playlistChannels.filter((c) => favorites.has(c.id)).length})`
      : activeDrawerCategory;

  const nowClock = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="player-overlay"
      onMouseMove={bumpHud}
      onClick={() => {
        if (openMenu) setOpenMenu(null);
        if (catPickerOpen) setCatPickerOpen(false);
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
          // Ignore synthetic error fired when cleanup removes src
          if (!v.getAttribute('src') && !hlsRef.current && !mpegtsRef.current) return;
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

      {subtitlesOn && (
        <div
          style={{
            position: 'fixed',
            bottom: 120,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.72)',
            padding: '6px 14px',
            borderRadius: 8,
            fontSize: settings.subtitleFontSizePx,
            zIndex: 15,
            pointerEvents: 'none',
          }}
        >
          Untertitel aktiv ({settings.preferredSubtitleLang})
        </div>
      )}

      {isBuffering && !streamError && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            pointerEvents: 'none',
            zIndex: 12,
          }}
        >
          <div
            style={{
              padding: '10px 18px',
              borderRadius: 999,
              background: 'rgba(20,20,24,0.82)',
              backdropFilter: 'blur(12px)',
              fontSize: 13,
              fontWeight: 600,
              border: '1px solid rgba(255,255,255,0.1)',
            }}
          >
            Stream wird geladen ({activeFormatLabel})…
          </div>
          {slowBufferHint && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                pointerEvents: 'auto',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className="pill-action-btn"
                style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={handleRetryStream}
              >
                <RefreshCw size={13} />
                <span>Neu laden</span>
              </button>
              {canSwitchLiveFormat && (
                <button
                  className="pill-action-btn"
                  style={{ fontSize: 12, padding: '6px 12px', display: 'inline-flex', alignItems: 'center', gap: 6 }}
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

      {streamError && (
        <div
          data-player-error="true"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: '0 24px',
            textAlign: 'center',
            zIndex: 15,
            background: 'rgba(0,0,0,0.8)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div style={{ fontSize: 15, fontWeight: 700, maxWidth: 420 }}>{streamError}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10 }}>
            <button
              className="pill-action-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={handleRetryStream}
            >
              <RefreshCw size={14} />
              <span>Erneut versuchen</span>
            </button>
            {canSwitchLiveFormat && (
              <button
                className="pill-action-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={handleToggleFormat}
              >
                <ArrowLeftRight size={14} />
                <span>Auf {nextToggleFormat.toUpperCase()} wechseln</span>
              </button>
            )}
            {useAndroidHwPlayer && (
              <button
                className="pill-action-btn"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                onClick={handleOpenExternalPlayer}
              >
                <ExternalLink size={14} />
                <span>Externer Player (VLC / System)</span>
              </button>
            )}
            <button className="pill-action-btn" onClick={closePlayer}>
              Zurück zur Übersicht
            </button>
          </div>
        </div>
      )}

      <div className={`player-hud ${hudVisible || drawerOpen ? '' : 'hidden-hud'}`}>
        {/* TOP BAR */}
        <div className="player-top-bar">
          <button
            id="player-back-btn"
            className="player-circle-btn"
            onClick={closePlayer}
            aria-label="Player schließen"
          >
            <ArrowLeft size={18} />
          </button>

          <div
            className="player-top-controls"
            onClick={(e) => e.stopPropagation()}
          >
            {isLive && (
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
                    <button
                      className="dropdown-item"
                      onClick={() => handleQualityPick(-1)}
                    >
                      <span>Auto ({activePlayback.quality || '4K'})</span>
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

            <div style={{ position: 'relative' }}>
              <button
                className="player-circle-btn"
                onClick={() => setOpenMenu(openMenu === 'volume' ? null : 'volume')}
                title="Lautstärke"
              >
                {muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
              {openMenu === 'volume' && (
                <div className="player-popover" style={{ padding: 12, minWidth: 180 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button onClick={() => setMuted((m) => !m)}>
                      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={muted ? 0 : volume}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setVolume(val);
                        setMuted(val === 0);
                        if (videoRef.current) videoRef.current.volume = val;
                      }}
                      style={{ flex: 1, accentColor: '#ffffff' }}
                    />
                  </div>
                </div>
              )}
            </div>

            <button className="player-circle-btn" onClick={handlePiP} title="Bild-in-Bild">
              <PictureInPicture2 size={17} />
            </button>

            {isLive ? (
              <button
                className="player-circle-btn"
                onClick={() => {
                  if (activePlayback.channel) {
                    scheduleRecording(
                      activePlayback.channel,
                      activePlayback.subtitle || activePlayback.title,
                      Date.now(),
                      Date.now() + 3600 * 1000
                    );
                  }
                }}
                title="Sendung aufnehmen"
              >
                <CalendarClock size={17} />
              </button>
            ) : (
              <button
                className="player-circle-btn"
                onClick={() =>
                  startDownload({
                    title: activePlayback.title,
                    subtitle: activePlayback.subtitle || 'VOD',
                    itemType: activePlayback.type === 'episode' ? 'episode' : 'movie',
                    streamUrl: activePlayback.streamUrl,
                  })
                }
                title="Herunterladen"
              >
                <Download size={17} />
              </button>
            )}

            <button
              className="player-circle-btn"
              onClick={() => setDrawerOpen((o) => !o)}
              title={isLive ? 'Kanalliste' : 'Episoden'}
            >
              <List size={17} />
            </button>

            <div style={{ position: 'relative' }}>
              <button
                className="player-circle-btn"
                onClick={() => setOpenMenu(openMenu === 'more' ? null : 'more')}
                title="Weitere Optionen"
              >
                <MoreHorizontal size={17} />
              </button>
              {openMenu === 'more' && (
                <div className="player-popover">
                  <button
                    className="dropdown-item"
                    onClick={handleRetryStream}
                  >
                    <RefreshCw size={14} />
                    <span>Stream neu laden</span>
                  </button>
                  {canSwitchLiveFormat && (
                    <button
                      className="dropdown-item"
                      onClick={handleToggleFormat}
                    >
                      <ArrowLeftRight size={14} />
                      <span>Format: {activeFormatLabel} → {nextToggleFormat.toUpperCase()}</span>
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
                    <span>Seitenverhältnis: {fillMode ? 'Ausfüllen' : 'Original'}</span>
                  </button>
                  {useAndroidHwPlayer && (
                    <button
                      className="dropdown-item"
                      onClick={handleOpenExternalPlayer}
                    >
                      <ExternalLink size={14} />
                      <span>Externer Player (VLC / System)</span>
                    </button>
                  )}
                  <button
                    className="dropdown-item"
                    onClick={() => {
                      setOpenMenu(null);
                      openMultiView(activePlayback.channel || channels[0]);
                    }}
                  >
                    <Columns2 size={14} />
                    <span>In Multi-View öffnen</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* BOTTOM AREA */}
        <div className="player-bottom-area" onClick={(e) => e.stopPropagation()}>
          <div className="player-bottom-row">
            <div className="player-info-block">
              {isLive && (
                <div
                  className="player-channel-logo-badge"
                  style={{
                    background: activePlayback.logoBg || '#ffffff',
                    color: activePlayback.logoAccent || '#111111',
                  }}
                >
                  {activePlayback.logo ? (
                    <img
                      src={activePlayback.logo}
                      alt={activePlayback.title}
                      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <span>{activePlayback.logoText || activePlayback.title.slice(0, 6)}</span>
                  )}
                </div>
              )}
              <span className="player-sub-label">
                {isLive
                  ? `${cleanDisplayName(activePlayback.title, settings.cleanNames)}${
                      activePlayback.channel?.category
                        ? ` • ${activePlayback.channel.category}`
                        : ''
                    }`
                  : activePlayback.subtitle}
              </span>
              <h2 className="player-main-title">
                {isLive ? activePlayback.subtitle || 'Daten nicht verfügbar' : activePlayback.title}
              </h2>
              <div className="player-tech-badges">
                <span className="tech-badge">{activePlayback.playlistName}</span>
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
                {activePlayback.fps && <span className="tech-badge">{activePlayback.fps}</span>}
                {(nativeAudioCodec || activePlayback.audioFormat) && (
                  <span className="tech-badge">{nativeAudioCodec || activePlayback.audioFormat}</span>
                )}
              </div>
            </div>

            <div className="player-right-actions">
              {/* Prev Channel / Play-Pause / Next Channel */}
              {isLive && (
                <button
                  id="player-prev-channel-btn"
                  className="player-circle-btn"
                  onClick={() => switchChannel(-1)}
                  title="Vorheriger Kanal (↑)"
                  aria-label="Vorheriger Kanal"
                >
                  <SkipBack size={16} fill="currentColor" />
                </button>
              )}

              <button
                id="player-play-pause-btn"
                className="player-circle-btn"
                onClick={togglePlay}
                title={isPlaying ? 'Pause' : 'Abspielen'}
                aria-label={isPlaying ? 'Pause' : 'Abspielen'}
              >
                {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              </button>

              {isLive && (
                <button
                  id="player-next-channel-btn"
                  className="player-circle-btn"
                  onClick={() => switchChannel(1)}
                  title="Nächster Kanal (↓)"
                  aria-label="Nächster Kanal"
                >
                  <SkipForward size={16} fill="currentColor" />
                </button>
              )}

              <div className="player-grouped-pill">
                <button
                  id="player-favorite-btn"
                  className="player-pill-icon"
                  onClick={() => toggleFavorite(activePlayback.itemId)}
                  style={{ color: isFav ? 'var(--accent-red)' : '#ffffff' }}
                  title="Favorit"
                  aria-label="Favorit"
                >
                  <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
                </button>

                {/* Kanalliste Button direkt neben Favoriten */}
                {isLive && (
                  <button
                    id="player-channellist-btn"
                    className="player-pill-icon"
                    onClick={() => {
                      if (!drawerOpen && activePlayback.channel?.category) {
                        setDrawerCategory(activePlayback.channel.category);
                      }
                      setDrawerOpen((o) => !o);
                    }}
                    style={{
                      color: drawerOpen ? 'var(--accent-red)' : '#ffffff',
                      background: drawerOpen ? 'rgba(255,255,255,0.14)' : 'transparent',
                    }}
                    title="Kanalliste"
                    aria-label="Kanalliste"
                  >
                    <ListVideo size={16} />
                  </button>
                )}

                <button
                  className="player-pill-icon"
                  onClick={() => openMultiView(activePlayback.channel || channels[0])}
                  title="Multi-View"
                >
                  <Columns2 size={16} />
                </button>
                <button
                  className="player-pill-icon"
                  onClick={() => {
                    setSubtitlesOn((s) => !s);
                    showToast({
                      variant: 'info',
                      message: subtitlesOn
                        ? 'Untertitel deaktiviert'
                        : `Untertitel aktiviert (${settings.preferredSubtitleLang}, ${settings.subtitleFontSizePx}px)`,
                    });
                  }}
                  style={{ color: subtitlesOn ? 'var(--accent-red)' : '#ffffff' }}
                  title="Untertitel"
                >
                  <Subtitles size={16} />
                </button>
                <div style={{ position: 'relative' }}>
                  <button
                    className="player-pill-icon"
                    onClick={() => {
                      if (useAndroidHwPlayer && nativeAudioTracks.length > 0) {
                        setOpenMenu(openMenu === 'audio' ? null : 'audio');
                      } else {
                        showToast({
                          variant: 'info',
                          message: `Audiospur: ${settings.preferredAudioLang} (${nativeAudioCodec || activePlayback.audioFormat || 'STEREO'})`,
                        });
                      }
                    }}
                    title="Audiospur"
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
              </div>
            </div>
          </div>

          <input
            className="player-scrubber"
            type="range"
            min={0}
            max={isLive ? 100 : duration || 100}
            value={isLive ? 94 : currentTime}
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

          <div className="player-time-row">
            {isLive ? (
              <>
                <span />
                <span>
                  <span className="live-dot" />
                  <strong>LIVE</strong> &nbsp;{nowClock}&nbsp;{' '}
                  <span style={{ color: 'rgba(255,255,255,0.65)' }}>
                    {activePlayback.subtitle || 'Daten nicht verfügbar'}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span>{formatTime(currentTime)}</span>
                <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Kanalliste / Episoden Drawer */}
      {drawerOpen && (
        <div
          id="player-channel-drawer"
          className="player-drawer"
          style={{ width: 340, overflow: 'hidden' }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Drawer Header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 14 }}>
              {isLive ? 'Kanalliste' : 'Episoden'}
            </strong>
            <button
              className="icon-btn"
              style={{ width: 26, height: 26, color: 'rgba(255,255,255,0.7)' }}
              onClick={() => setDrawerOpen(false)}
              aria-label="Schließen"
            >
              <X size={15} />
            </button>
          </div>

          {isLive ? (
            <>
              {/* Kategorie-Auswahl ganz oben in der Kanalliste */}
              <div style={{ position: 'relative' }}>
                <button
                  id="player-drawer-category-btn"
                  type="button"
                  onClick={() => setCatPickerOpen((o) => !o)}
                  style={{
                    width: '100%',
                    height: 36,
                    padding: '0 12px',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.1)',
                    border: '1px solid rgba(255,255,255,0.14)',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {activeCategoryLabel}
                  </span>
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
                  <div
                    id="player-drawer-category-menu"
                    style={{
                      position: 'absolute',
                      top: 40,
                      left: 0,
                      right: 0,
                      maxHeight: 280,
                      overflowY: 'auto',
                      background: 'rgba(20, 20, 24, 0.98)',
                      backdropFilter: 'blur(20px)',
                      border: '1px solid rgba(255,255,255,0.16)',
                      borderRadius: 12,
                      padding: 5,
                      zIndex: 250,
                      boxShadow: '0 18px 42px rgba(0,0,0,0.72)',
                    }}
                  >
                    <button
                      type="button"
                      className="dropdown-item"
                      style={{ color: '#ffffff' }}
                      onClick={() => {
                        setDrawerCategory('__all__');
                        setCatPickerOpen(false);
                      }}
                    >
                      <span style={{ width: 15 }}>
                        {activeDrawerCategory === '__all__' && <Check size={13} />}
                      </span>
                      <span style={{ flex: 1 }}>Alle Kategorien</span>
                      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                        {playlistChannels.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="dropdown-item"
                      style={{ color: '#ffffff' }}
                      onClick={() => {
                        setDrawerCategory('__favorites__');
                        setCatPickerOpen(false);
                      }}
                    >
                      <span style={{ width: 15 }}>
                        {activeDrawerCategory === '__favorites__' && <Check size={13} />}
                      </span>
                      <span style={{ flex: 1 }}>Favoriten</span>
                      <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                        {playlistChannels.filter((c) => favorites.has(c.id)).length}
                      </span>
                    </button>

                    <div
                      style={{
                        height: 1,
                        background: 'rgba(255,255,255,0.1)',
                        margin: '5px 8px',
                      }}
                    />

                    {categoryList.map((cat) => (
                      <button
                        key={cat.name}
                        type="button"
                        className="dropdown-item"
                        style={{ color: '#ffffff' }}
                        onClick={() => {
                          setDrawerCategory(cat.name);
                          setCatPickerOpen(false);
                        }}
                      >
                        <span style={{ width: 15 }}>
                          {activeDrawerCategory === cat.name && <Check size={13} />}
                        </span>
                        <span
                          style={{
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {cat.name}
                        </span>
                        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.5)' }}>
                          {cat.count}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Schnelle Kanalsuche */}
              <div style={{ position: 'relative' }}>
                <Search
                  size={13}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'rgba(255,255,255,0.45)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  placeholder="Kanal suchen..."
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                  style={{
                    width: '100%',
                    height: 32,
                    borderRadius: 9,
                    background: 'rgba(255,255,255,0.07)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    padding: '0 28px 0 30px',
                    fontSize: 12,
                    color: '#ffffff',
                    outline: 'none',
                  }}
                />
                {drawerSearch && (
                  <button
                    type="button"
                    onClick={() => setDrawerSearch('')}
                    style={{
                      position: 'absolute',
                      right: 6,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: 'rgba(255,255,255,0.55)',
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* Scrollbare Liste der Kanäle aus der gewählten Kategorie */}
              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
                {drawerChannels.map((ch) => {
                  const isActive = ch.id === activePlayback.itemId;
                  const prog = getCurrentProgram(ch);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      className="dropdown-item"
                      style={{
                        color: '#ffffff',
                        padding: '8px 9px',
                        background: isActive ? 'rgba(255, 59, 31, 0.18)' : 'transparent',
                        border: isActive
                          ? '1px solid rgba(255, 59, 31, 0.42)'
                          : '1px solid transparent',
                      }}
                      onClick={() => playChannel(ch)}
                    >
                      <span
                        style={{
                          width: 40,
                          height: 26,
                          borderRadius: 6,
                          background: ch.logoBg || '#25252b',
                          color: ch.logoAccent || '#fff',
                          fontSize: 9,
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          padding: 2,
                          flexShrink: 0,
                        }}
                      >
                        {ch.logo ? (
                          <img
                            src={ch.logo}
                            alt=""
                            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          ch.logoText?.slice(0, 5)
                        )}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: isActive ? 700 : 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {cleanDisplayName(ch.name, settings.cleanNames)}
                        </div>
                        <div
                          style={{
                            fontSize: 10.5,
                            color: 'rgba(255,255,255,0.55)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {prog ? prog.title : ch.category}
                        </div>
                      </div>
                      {ch.quality && (
                        <span
                          className="quality-mini-badge"
                          style={{ color: 'rgba(255,255,255,0.75)', borderColor: 'rgba(255,255,255,0.22)' }}
                        >
                          {ch.quality}
                        </span>
                      )}
                    </button>
                  );
                })}
                {drawerChannels.length === 0 && (
                  <div style={{ padding: '24px 10px', textAlign: 'center', fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>
                    Keine Kanäle in dieser Kategorie.
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 3 }}>
              {activePlayback.series?.seasons.flatMap((s) =>
                s.episodes.map((ep) => (
                  <button
                    key={ep.id}
                    className="dropdown-item"
                    style={{ color: '#ffffff' }}
                    onClick={() => {
                      if (activePlayback.series) playEpisode(activePlayback.series, ep);
                      setDrawerOpen(false);
                    }}
                  >
                    <span style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11 }}>{ep.code}</span>
                    <span>{ep.title}</span>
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
