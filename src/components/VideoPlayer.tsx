import React, { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import {
  ArrowLeft,
  AudioWaveform,
  CalendarClock,
  ChevronDown,
  Columns2,
  Download,
  Heart,
  List,
  Maximize2,
  MoreHorizontal,
  Pause,
  PictureInPicture2,
  Play,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { buildProxyStreamUrl } from '../services/iptvApi';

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
    settings,
    showToast,
  } = useApp();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<mpegts.Player | null>(null);
  const hideTimerRef = useRef<number | null>(null);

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
  const [subtitlesOn, setSubtitlesOn] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [isBuffering, setIsBuffering] = useState(true);

  useEffect(() => {
    if (!activePlayback || !videoRef.current) return;
    const video = videoRef.current;
    setStreamError(null);
    setIsBuffering(true);
    setQualityLevels([]);
    setSelectedQuality(-1);

    const rawUrl = activePlayback.streamUrl;
    const isDirectPublicHls =
      rawUrl.includes('mux.dev') ||
      rawUrl.includes('akamaihd.net') ||
      rawUrl.includes('apple.com') ||
      rawUrl.includes('unified-streaming.com');

    const streamUrl = isDirectPublicHls
      ? rawUrl
      : buildProxyStreamUrl(rawUrl, settings.userAgent);

    const lower = rawUrl.toLowerCase();
    const isTs = lower.endsWith('.ts') || lower.includes('.ts?');
    const isHls = lower.includes('.m3u8');

    const cleanup = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.destroy();
        } catch {
          // ignore
        }
        mpegtsRef.current = null;
      }
    };

    cleanup();

    if (isTs && mpegts.isSupported()) {
      const player = mpegts.createPlayer({
        type: 'mpegts',
        isLive: activePlayback.type === 'live',
        url: streamUrl,
      });
      mpegtsRef.current = player;
      player.attachMediaElement(video);
      player.load();
      video.play().catch(() => {});
    } else if (isHls && settings.playerEngine === 'hlsjs' && Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: Math.max(3, settings.bufferDurationSec * 4),
        enableWorker: true,
      });
      hlsRef.current = hls;
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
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
        if (data.fatal) {
          setStreamError('Stream konnte nicht geladen werden. Prüfe Quelle oder Verbindung.');
          setIsBuffering(false);
        }
      });
    } else {
      video.src = streamUrl;
      video.play().catch(() => {});
    }

    return cleanup;
  }, [activePlayback, settings.bufferDurationSec, settings.playerEngine, settings.userAgent]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!activePlayback) return;
    const onKey = (e: KeyboardEvent) => {
      const v = videoRef.current;
      if (e.key === 'Escape') {
        closePlayer();
      } else if (e.key === ' ' && v) {
        e.preventDefault();
        if (v.paused) v.play().catch(() => {});
        else v.pause();
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
      } else if (e.key === 'ArrowRight' && v && activePlayback.type !== 'live') {
        v.currentTime = Math.min(v.duration || 0, v.currentTime + 10);
      } else if (e.key === 'ArrowLeft' && v && activePlayback.type !== 'live') {
        v.currentTime = Math.max(0, v.currentTime - 10);
      } else if (e.key === 'f' || e.key === 'F') {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        } else {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activePlayback, closePlayer]);

  if (!activePlayback) return null;

  const isLive = activePlayback.type === 'live';
  const isFav = favorites.has(activePlayback.itemId);

  const bumpHud = () => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (!drawerOpen && !openMenu) setHudVisible(false);
    }, 3600);
  };

  const togglePlay = () => {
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

  const currentQualityLabel =
    selectedQuality === -1
      ? activePlayback.quality || '4K'
      : qualityLevels.find((q) => q.index === selectedQuality)?.label || 'Auto';

  const nowClock = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

  return (
    <div
      className="player-overlay"
      onMouseMove={bumpHud}
      onClick={() => {
        if (openMenu) setOpenMenu(null);
      }}
    >
      <video
        ref={videoRef}
        className={`player-video ${fillMode ? 'fill' : ''}`}
        muted={muted}
        playsInline
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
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
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            zIndex: 12,
          }}
        >
          <div
            style={{
              padding: '10px 18px',
              borderRadius: 999,
              background: 'rgba(20,20,24,0.78)',
              backdropFilter: 'blur(12px)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            Stream wird gepuffert ({settings.bufferDurationSec}s)...
          </div>
        </div>
      )}

      {streamError && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            zIndex: 15,
            background: 'rgba(0,0,0,0.75)',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700 }}>{streamError}</div>
          <button className="pill-action-btn" onClick={closePlayer}>
            Zurück zur Übersicht
          </button>
        </div>
      )}

      <div className={`player-hud ${hudVisible ? '' : 'hidden-hud'}`}>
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
              title={isLive ? 'Senderliste' : 'Episoden'}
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
                    onClick={() => {
                      setFillMode((f) => !f);
                      setOpenMenu(null);
                    }}
                  >
                    <Maximize2 size={14} />
                    <span>Seitenverhältnis: {fillMode ? 'Ausfüllen' : 'Original'}</span>
                  </button>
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
                {isLive ? activePlayback.title : activePlayback.subtitle}
              </span>
              <h2 className="player-main-title">
                {isLive ? activePlayback.subtitle || 'Daten nicht verfügbar' : activePlayback.title}
              </h2>
              <div className="player-tech-badges">
                <span className="tech-badge">{activePlayback.playlistName}</span>
                <span className="tech-badge">
                  {settings.playerEngine === 'hlsjs' ? 'HLS' : 'NATIV'}
                </span>
                {activePlayback.quality && (
                  <span className="tech-badge">{activePlayback.quality}</span>
                )}
                {activePlayback.fps && <span className="tech-badge">{activePlayback.fps}</span>}
                {activePlayback.audioFormat && (
                  <span className="tech-badge">{activePlayback.audioFormat}</span>
                )}
              </div>
            </div>

            <div className="player-right-actions">
              <button
                className="player-circle-btn"
                onClick={togglePlay}
                title={isPlaying ? 'Pause' : 'Abspielen'}
              >
                {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
              </button>

              <div className="player-grouped-pill">
                <button
                  className="player-pill-icon"
                  onClick={() => toggleFavorite(activePlayback.itemId)}
                  style={{ color: isFav ? 'var(--accent-red)' : '#ffffff' }}
                  title="Favorit"
                >
                  <Heart size={16} fill={isFav ? 'currentColor' : 'none'} />
                </button>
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
                <button
                  className="player-pill-icon"
                  onClick={() =>
                    showToast({
                      variant: 'info',
                      message: `Audiospur: ${settings.preferredAudioLang} (${activePlayback.audioFormat || 'STEREO'})`,
                    })
                  }
                  title="Audiospur"
                >
                  <AudioWaveform size={16} />
                </button>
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
              if (isLive || !videoRef.current) return;
              const t = Number(e.target.value);
              videoRef.current.currentTime = t;
              setCurrentTime(t);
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

      {/* Quick Channel / Episode Drawer */}
      {drawerOpen && (
        <div className="player-drawer" onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5 }}>
              {isLive ? 'Sender wechseln' : 'Episoden'}
            </strong>
            <button className="section-link" onClick={() => setDrawerOpen(false)}>
              Schließen
            </button>
          </div>
          {isLive
            ? channels.map((ch) => (
                <button
                  key={ch.id}
                  className="dropdown-item"
                  style={{
                    background:
                      ch.id === activePlayback.itemId ? 'rgba(255,255,255,0.14)' : 'transparent',
                  }}
                  onClick={() => {
                    playChannel(ch);
                    setDrawerOpen(false);
                  }}
                >
                  <span
                    style={{
                      width: 34,
                      height: 22,
                      borderRadius: 5,
                      background: ch.logoBg || '#25252b',
                      color: ch.logoAccent || '#fff',
                      fontSize: 9,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {ch.logoText?.slice(0, 5)}
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {ch.name}
                  </span>
                </button>
              ))
            : activePlayback.series?.seasons.flatMap((s) =>
                s.episodes.map((ep) => (
                  <button
                    key={ep.id}
                    className="dropdown-item"
                    onClick={() => {
                      if (activePlayback.series) playEpisode(activePlayback.series, ep);
                      setDrawerOpen(false);
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{ep.code}</span>
                    <span>{ep.title}</span>
                  </button>
                ))
              )}
        </div>
      )}
    </div>
  );
};
