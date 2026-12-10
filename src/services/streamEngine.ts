import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { buildProxyStreamUrl, isNativeIosApp } from './iptvApi';

export type FormatOverride = 'auto' | 'm3u8' | 'ts';
export type StreamKind = 'm3u8' | 'ts' | 'other';

export interface ResolvedStreamPlan {
  rawUrl: string;
  playbackUrl: string;
  effectiveFormat: StreamKind;
  isDirectPublic: boolean;
}

export interface StreamTelemetry {
  startupMs: number | null;
  bufferAheadSec: number;
  engine: 'hw' | 'apple-hls' | 'hlsjs' | 'mpegts' | 'native';
}

export interface FastStreamSession {
  destroy: () => void;
  setQualityLevel: (levelIdx: number) => void;
  getBufferedAheadSec: () => number;
}

// Remember which live format succeeded per IPTV server origin so subsequent channel zaps start instantly
const originPreferredFormat = new Map<string, 'm3u8' | 'ts'>();
const preconnectedOrigins = new Set<string>();

function getOriginSafe(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}

export function rememberWorkingFormat(rawUrl: string, format: 'm3u8' | 'ts'): void {
  const origin = getOriginSafe(rawUrl);
  if (origin) {
    originPreferredFormat.set(origin, format);
  }
}

/**
 * Pre-warm DNS + TCP handshake for IPTV origin hosts so channel switching skips DNS lookup latency.
 */
export function prewarmStreamOrigin(url: string): void {
  if (typeof document === 'undefined' || !url) return;
  const origin = getOriginSafe(url);
  if (!origin || preconnectedOrigins.has(origin)) return;
  preconnectedOrigins.add(origin);
  try {
    const link = document.createElement('link');
    link.rel = 'preconnect';
    link.href = origin;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  } catch {
    // ignore
  }
}

export function isAppleMobilePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || isNativeIosApp();
}

export function hasAndroidHardwarePlayer(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.emsnyAndroid?.hasNativePlayer?.());
  } catch {
    return false;
  }
}

export function detectStreamKind(url: string): StreamKind {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8')) return 'm3u8';
  if (lower.endsWith('.ts') || lower.includes('.ts?')) return 'ts';
  return 'other';
}

export function canConvertLiveFormat(url: string): boolean {
  const lower = url.toLowerCase();
  if (lower.includes('.m3u8') || lower.endsWith('.ts') || lower.includes('.ts?')) {
    return true;
  }
  return /^https?:\/\/[^/]+\/[^/]+\/[^/]+\/\d+(\?.*)?$/i.test(url);
}

export function convertLiveFormatUrl(url: string, target: 'm3u8' | 'ts'): string {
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

export function resolveFastStreamPlan(params: {
  rawUrl: string;
  isLive: boolean;
  formatOverride: FormatOverride;
  preferredLiveFormat: 'ts' | 'm3u8';
  userAgent?: string;
}): ResolvedStreamPlan {
  const { rawUrl, isLive, formatOverride, preferredLiveFormat, userAgent } = params;
  const isAppleMobile = isAppleMobilePlatform();
  const origin = getOriginSafe(rawUrl);

  let targetRaw = rawUrl;
  let effectiveFormat: StreamKind = detectStreamKind(rawUrl);

  if (isLive) {
    if (formatOverride === 'm3u8') {
      targetRaw = convertLiveFormatUrl(rawUrl, 'm3u8');
      effectiveFormat = detectStreamKind(targetRaw);
    } else if (formatOverride === 'ts') {
      targetRaw = convertLiveFormatUrl(rawUrl, 'ts');
      effectiveFormat = detectStreamKind(targetRaw);
    } else if (isAppleMobile && effectiveFormat !== 'm3u8' && canConvertLiveFormat(rawUrl)) {
      // iOS AVPlayer natively accelerates HLS (.m3u8) and cannot play raw .ts
      targetRaw = convertLiveFormatUrl(rawUrl, 'm3u8');
      effectiveFormat = detectStreamKind(targetRaw);
    } else if (!isAppleMobile && canConvertLiveFormat(rawUrl)) {
      const remembered = origin ? originPreferredFormat.get(origin) : undefined;
      const desired = remembered || (preferredLiveFormat === 'm3u8' && rawUrl.includes('/live/') ? 'm3u8' : null);
      if (desired && desired !== effectiveFormat) {
        targetRaw = convertLiveFormatUrl(rawUrl, desired);
        effectiveFormat = detectStreamKind(targetRaw);
      }
    }
  }

  const isDirectPublic =
    targetRaw.includes('mux.dev') ||
    targetRaw.includes('akamaihd.net') ||
    targetRaw.includes('apple.com') ||
    targetRaw.includes('unified-streaming.com');

  const playbackUrl = isDirectPublic
    ? targetRaw
    : buildProxyStreamUrl(targetRaw, userAgent);

  prewarmStreamOrigin(playbackUrl);

  return {
    rawUrl: targetRaw,
    playbackUrl,
    effectiveFormat,
    isDirectPublic,
  };
}

export function getVideoBufferAhead(video: HTMLVideoElement | null): number {
  if (!video || !video.buffered || video.buffered.length === 0) return 0;
  try {
    const ct = video.currentTime;
    for (let i = video.buffered.length - 1; i >= 0; i--) {
      const start = video.buffered.start(i);
      const end = video.buffered.end(i);
      if (ct >= start - 0.5 && ct <= end + 0.5) {
        return Math.max(0, end - ct);
      }
    }
    return Math.max(0, video.buffered.end(video.buffered.length - 1) - ct);
  } catch {
    return 0;
  }
}

export interface StartWebStreamOptions {
  video: HTMLVideoElement;
  plan: ResolvedStreamPlan;
  isLive: boolean;
  startAtSeconds?: number;
  bufferDurationSec: number;
  playerEngine: 'hlsjs' | 'native';
  onQualityLevels: (levels: Array<{ index: number; label: string }>) => void;
  onEngineSelected: (engine: StreamTelemetry['engine']) => void;
  onFatalError: (reason: string) => void;
}

/**
 * Ground-up ultra-fast web/desktop/iOS stream loader with:
 * - Two-stage adaptive HLS fast-start (instant first frame, then steady expanded buffer)
 * - Ultra-low-latency mpegts.js live chasing (zero stash delay)
 * - Automatic micro-stall live-edge nudge recovery without tearing down playback
 */
export function startFastWebStream(opts: StartWebStreamOptions): FastStreamSession {
  const {
    video,
    plan,
    isLive,
    startAtSeconds,
    bufferDurationSec,
    playerEngine,
    onQualityLevels,
    onEngineSelected,
    onFatalError,
  } = opts;

  let hls: Hls | null = null;
  let tsPlayer: mpegts.Player | null = null;
  let stallWatchdog: number | null = null;
  let destroyed = false;
  let mediaRecoveryCount = 0;
  let networkRecoveryCount = 0;
  let lastProgressTime = -1;
  let stuckTicks = 0;

  // Immediately sever any previous connection so single-connection IPTV servers free the slot at once
  try {
    video.pause();
    video.removeAttribute('src');
    video.load();
  } catch {
    // ignore
  }

  const isAppleMobile = isAppleMobilePlatform();
  const isHls = plan.effectiveFormat === 'm3u8';
  const isTs = plan.effectiveFormat === 'ts';

  const isAppleNativeHls =
    isHls &&
    isAppleMobile &&
    Boolean(video.canPlayType('application/vnd.apple.mpegurl'));

  if (isAppleNativeHls) {
    onEngineSelected('apple-hls');
    video.src = plan.playbackUrl;
    video.load();
    video.play().catch(() => {});
  } else if (isTs && mpegts.isSupported()) {
    onEngineSelected('mpegts');
    tsPlayer = mpegts.createPlayer(
      {
        type: 'mpegts',
        isLive,
        url: plan.playbackUrl,
      },
      {
        enableWorker: true,
        enableStashBuffer: false,
        stashInitialSize: 64,
        lazyLoad: false,
        deferLoadAfterSourceOpen: false,
        autoCleanupSourceBuffer: true,
        autoCleanupMaxBackwardDuration: 8,
        autoCleanupMinBackwardDuration: 4,
        fixAudioTimestampGap: false,
        liveBufferLatencyChasing: isLive,
        liveBufferLatencyMaxLatency: 1.6,
        liveBufferLatencyMinRemain: 0.35,
      }
    );
    tsPlayer.attachMediaElement(video);
    tsPlayer.on(mpegts.Events.ERROR, (_errType, errDetail) => {
      if (destroyed) return;
      onFatalError(`TS-Stream-Fehler (${String(errDetail || 'Verbindung')}).`);
    });
    tsPlayer.load();
    video.play().catch(() => {});
  } else if (isHls && playerEngine === 'hlsjs' && Hls.isSupported()) {
    onEngineSelected('hlsjs');
    const steadyTarget = Math.max(6, Math.min((bufferDurationSec || 3) * 3, 18));
    let promotedToSteady = false;

    // Stage 1: Instant First-Frame Fast-Start Profile
    hls = new Hls({
      enableWorker: true,
      lowLatencyMode: isLive,
      progressive: true,
      startFragPrefetch: true,
      testBandwidth: false,
      initialLiveManifestSize: 1,
      liveSyncDurationCount: 1,
      liveMaxLatencyDurationCount: 4,
      maxBufferLength: isLive ? 3 : 8,
      maxMaxBufferLength: isLive ? 14 : 30,
      maxBufferHole: 0.5,
      backBufferLength: isLive ? 4 : 20,
      manifestLoadingTimeOut: 7500,
      manifestLoadingMaxRetry: 2,
      manifestLoadingRetryDelay: 400,
      levelLoadingTimeOut: 7500,
      levelLoadingMaxRetry: 2,
      fragLoadingTimeOut: 10000,
      fragLoadingMaxRetry: 3,
      fragLoadingRetryDelay: 350,
      startLevel: 0, // Boot immediately on fastest segment, then auto-promote right after first frag
    });

    hls.loadSource(plan.playbackUrl);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
      if (destroyed) return;
      const lvls = data.levels.map((l, idx) => ({
        index: idx,
        label: l.height >= 2160 ? '4K' : l.height ? `${l.height}p` : `Stufe ${idx + 1}`,
      }));
      onQualityLevels(lvls);
      if (!isLive && startAtSeconds && startAtSeconds > 5) {
        video.currentTime = startAtSeconds;
      }
      video.play().catch(() => {});
    });

    // Stage 2: Right after the first fragment loads, expand steady buffer & unlock full Auto ABR (HD/4K)
    hls.on(Hls.Events.FRAG_LOADED, () => {
      if (destroyed || promotedToSteady || !hls) return;
      promotedToSteady = true;
      hls.config.maxBufferLength = steadyTarget;
      hls.nextLevel = -1;
      rememberWorkingFormat(plan.rawUrl, 'm3u8');
    });

    hls.on(Hls.Events.ERROR, (_evt, data) => {
      if (!data.fatal || destroyed || !hls) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveryCount < 2) {
        mediaRecoveryCount++;
        hls.recoverMediaError();
        return;
      }
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRecoveryCount < 1) {
        networkRecoveryCount++;
        hls.startLoad();
        return;
      }
      onFatalError('HLS-Stream konnte nicht geladen werden. Wechsle das Format oder versuche es erneut.');
    });
  } else {
    onEngineSelected('native');
    video.src = plan.playbackUrl;
    video.load();
    video.play().catch(() => {});
  }

  // Micro-stall recovery watchdog: nudges playhead if playback freezes mid-stream
  stallWatchdog = window.setInterval(() => {
    if (destroyed || video.paused || video.readyState < 2) {
      stuckTicks = 0;
      return;
    }
    const ct = video.currentTime;
    if (lastProgressTime >= 0 && Math.abs(ct - lastProgressTime) < 0.05) {
      stuckTicks++;
      if (stuckTicks >= 3) {
        stuckTicks = 0;
        if (video.buffered && video.buffered.length > 0) {
          const end = video.buffered.end(video.buffered.length - 1);
          if (end - ct > 0.35) {
            try {
              video.currentTime = Math.max(ct + 0.2, end - 0.3);
            } catch {
              // ignore
            }
          }
        }
        if (hls) {
          try {
            hls.startLoad();
          } catch {
            // ignore
          }
        }
      }
    } else {
      stuckTicks = 0;
    }
    lastProgressTime = ct;
  }, 1100);

  return {
    destroy: () => {
      destroyed = true;
      if (stallWatchdog) {
        window.clearInterval(stallWatchdog);
        stallWatchdog = null;
      }
      if (hls) {
        try {
          hls.destroy();
        } catch {
          // ignore
        }
        hls = null;
      }
      if (tsPlayer) {
        try {
          tsPlayer.pause();
          tsPlayer.unload();
          tsPlayer.detachMediaElement();
          tsPlayer.destroy();
        } catch {
          // ignore
        }
        tsPlayer = null;
      }
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore
      }
    },
    setQualityLevel: (levelIdx: number) => {
      if (hls) {
        hls.currentLevel = levelIdx;
      }
    },
    getBufferedAheadSec: () => getVideoBufferAhead(video),
  };
}
