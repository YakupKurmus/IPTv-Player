import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarRange,
  CircleDot,
  Columns2,
  Film,
  Heart,
  Maximize2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Star,
  Tv,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { cleanDisplayName } from '../services/parsers';
import {
  hasAndroidHardwarePlayer,
  resolveFastStreamPlan,
  startFastWebStream,
  type FastStreamSession,
} from '../services/streamEngine';
import type { LiveChannel } from '../types/iptv';
import { ChannelLogoTile, PosterCard } from './MediaCards';

type TvSection = 'tv' | 'movies' | 'series' | 'favorites' | 'recordings' | 'search';

const TIMELINE_HOURS = 4;
const PX_PER_HOUR = 240;

export const TvWorkspace: React.FC = () => {
  const {
    playlists,
    channels,
    movies,
    series,
    favorites,
    continueWatching,
    recordings,
    settings,
    activePlayback,
    activeModal,
    detailTarget,
    multiViewOpen,
    setActiveModal,
    playChannel,
    openMovieDetail,
    openSeriesDetail,
    openMultiView,
    toggleFavorite,
    refreshAllPlaylists,
    getChannelPrograms,
    getCurrentProgram,
    formatClockTime,
    parentalUnlocked,
    isAdultCategory,
    isSyncing,
  } = useApp();

  const [section, setSection] = useState<TvSection>('tv');
  const [railExpanded, setRailExpanded] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>('__all__');
  const [selectedVodCategory, setSelectedVodCategory] = useState<string>('__all__');
  const [searchQuery, setSearchQuery] = useState('');
  const [focusedChannelId, setFocusedChannelId] = useState<string | null>(null);
  const [previewChannelId, setPreviewChannelId] = useState<string | null>(null);
  const [previewMuted, setPreviewMuted] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [visibleRowLimit, setVisibleRowLimit] = useState(80);
  const [clockText, setClockText] = useState(() => formatClockTime());

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const previewSessionRef = useRef<FastStreamSession | null>(null);

  const useAndroidHwPlayer = hasAndroidHardwarePlayer();

  // Reset rendered row limit when switching groups for instant 60fps scrolling on Fire TV
  useEffect(() => {
    setVisibleRowLimit(80);
  }, [selectedGroup]);

  // Keep live TV clock ticking every 20s
  useEffect(() => {
    setClockText(formatClockTime());
    const id = window.setInterval(() => setClockText(formatClockTime()), 20000);
    return () => window.clearInterval(id);
  }, [formatClockTime]);

  const playlistNameMap = useMemo(() => {
    const m = new Map<string, string>();
    playlists.forEach((p) => m.set(p.id, p.name));
    return m;
  }, [playlists]);

  // Filter & sort channels respecting Parental Control + Channel Sorting settings
  const visibleChannels = useMemo(() => {
    let base = channels;
    if (settings.parentalEnabled && settings.parentalLockAdultCategories && !parentalUnlocked) {
      base = base.filter((c) => !isAdultCategory(c.category));
    }
    if (settings.channelSorting === 'name-asc') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }
    if (settings.channelSorting === 'name-desc') {
      return [...base].sort((a, b) => b.name.localeCompare(a.name, 'de'));
    }
    return base;
  }, [
    channels,
    settings.parentalEnabled,
    settings.parentalLockAdultCategories,
    settings.channelSorting,
    parentalUnlocked,
    isAdultCategory,
  ]);

  // Group list for Column 2 (All, Favorites, Recent, then every Playlist -> Category)
  const groups = useMemo(() => {
    const recentIds = new Set(
      continueWatching.filter((w) => w.itemType === 'live').map((w) => w.itemId)
    );
    let favCount = 0;
    let recentCount = 0;
    const catMap = new Map<string, { label: string; count: number; plName: string }>();
    const showBadge = playlists.length > 1;

    for (let i = 0; i < visibleChannels.length; i++) {
      const ch = visibleChannels[i];
      if (favorites.has(ch.id)) favCount += 1;
      if (recentIds.has(ch.id)) recentCount += 1;
      const key = `${ch.playlistId}::${ch.category}`;
      const existing = catMap.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        catMap.set(key, {
          label: ch.category,
          count: 1,
          plName: showBadge ? (playlistNameMap.get(ch.playlistId) || '') : '',
        });
      }
    }

    const items: Array<{ id: string; label: string; count: number; badge?: string }> = [
      { id: '__all__', label: 'Alle Kanäle', count: visibleChannels.length },
      { id: '__favorites__', label: 'Favoriten', count: favCount },
      { id: '__recent__', label: 'Kürzlich', count: recentCount },
    ];

    catMap.forEach((info, key) => {
      items.push({
        id: key,
        label: info.label,
        count: info.count,
        badge: showBadge ? info.plName : undefined,
      });
    });

    return items;
  }, [visibleChannels, favorites, continueWatching, playlists.length, playlistNameMap]);

  const groupChannels = useMemo(() => {
    if (selectedGroup === '__all__') return visibleChannels;
    if (selectedGroup === '__favorites__') {
      return visibleChannels.filter((c) => favorites.has(c.id));
    }
    if (selectedGroup === '__recent__') {
      const recentIds = new Set(
        continueWatching.filter((w) => w.itemType === 'live').map((w) => w.itemId)
      );
      return visibleChannels.filter((c) => recentIds.has(c.id));
    }
    const [plId, ...catParts] = selectedGroup.split('::');
    const catName = catParts.join('::');
    return visibleChannels.filter((c) => c.playlistId === plId && c.category === catName);
  }, [visibleChannels, selectedGroup, favorites, continueWatching]);

  // Ensure initial preview & focused channel point to a valid channel
  useEffect(() => {
    if (visibleChannels.length === 0) return;
    if (!previewChannelId || !visibleChannels.some((c) => c.id === previewChannelId)) {
      const lastLive = continueWatching.find((w) => w.itemType === 'live');
      const initial =
        (lastLive && visibleChannels.find((c) => c.id === lastLive.itemId)) || visibleChannels[0];
      if (initial) {
        setPreviewChannelId(initial.id);
        setFocusedChannelId(initial.id);
      }
    }
  }, [visibleChannels, previewChannelId, continueWatching]);

  const previewChannel: LiveChannel | null = useMemo(
    () => visibleChannels.find((c) => c.id === previewChannelId) || groupChannels[0] || null,
    [visibleChannels, previewChannelId, groupChannels]
  );

  const infoChannel: LiveChannel | null = useMemo(
    () =>
      visibleChannels.find((c) => c.id === focusedChannelId) ||
      previewChannel ||
      groupChannels[0] ||
      null,
    [visibleChannels, focusedChannelId, previewChannel, groupChannels]
  );

  const shouldRunPreview =
    section === 'tv' &&
    Boolean(previewChannel) &&
    !activePlayback &&
    !activeModal &&
    !detailTarget &&
    !multiViewOpen;

  // Sync Android Media3 PlayerView rect with the top-right preview box cutout
  const syncNativePreviewRect = useCallback(() => {
    if (!useAndroidHwPlayer || !window.emsnyAndroid?.setNativeVideoRect) return;
    const box = previewBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    if (rect.width > 40 && rect.height > 40) {
      window.emsnyAndroid.setNativeVideoRect(
        rect.left / vw,
        rect.top / vh,
        rect.width / vw,
        rect.height / vh
      );
    }
  }, [useAndroidHwPlayer]);

  const previewChannelUrl = previewChannel?.streamUrl || '';
  const previewMutedRef = useRef(previewMuted);
  previewMutedRef.current = previewMuted;

  // Run Live Video Preview in Top-Right Preview Box (Android Hardware ExoPlayer OR Fast Web Engine)
  useEffect(() => {
    let cancelled = false;
    let startTimer: number | null = null;
    let rectTimer: number | null = null;
    let onResize: (() => void) | null = null;
    let onNativeEvt: ((evt: Event) => void) | null = null;

    const cleanupPreview = () => {
      cancelled = true;
      if (startTimer) window.clearTimeout(startTimer);
      if (rectTimer) window.clearTimeout(rectTimer);
      if (onResize) window.removeEventListener('resize', onResize);
      if (onNativeEvt) window.removeEventListener('emsny-native-player', onNativeEvt);
      if (previewSessionRef.current) {
        previewSessionRef.current.destroy();
        previewSessionRef.current = null;
      }
      if (useAndroidHwPlayer) {
        document.documentElement.classList.remove('tv-preview-native');
        document.body.classList.remove('tv-preview-native');
        if (!activePlayback) {
          try {
            window.emsnyAndroid?.stopNativePlayer?.();
          } catch {
            // ignore
          }
        }
      }
    };

    if (!shouldRunPreview || !previewChannelUrl) {
      cleanupPreview();
      return cleanupPreview;
    }

    setPreviewReady(false);

    // Debounce 320ms so cold-boot & rapid channel browsing never freeze Fire TV UI thread
    startTimer = window.setTimeout(() => {
      if (cancelled) return;
      const plan = resolveFastStreamPlan({
        rawUrl: previewChannelUrl,
        isLive: true,
        formatOverride: 'auto',
        preferredLiveFormat: settings.preferredLiveFormat,
        userAgent: settings.userAgent,
      });

      if (useAndroidHwPlayer && window.emsnyAndroid?.playNative) {
        document.documentElement.classList.add('tv-preview-native');
        document.body.classList.add('tv-preview-native');

        window.emsnyAndroid.configureNativePlayer?.(
          settings.bufferPreset || 'small',
          Boolean(settings.tunneledPlayback),
          settings.videoDecoder === 'software',
          'fill'
        );
        syncNativePreviewRect();
        window.emsnyAndroid.playNative(
          plan.rawUrl,
          settings.userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
          true,
          0,
          true
        );
        window.emsnyAndroid.setNativeVolume?.(previewMutedRef.current ? 0 : 1);

        onResize = () => syncNativePreviewRect();
        onNativeEvt = (evt: Event) => {
          const d = (evt as CustomEvent<{ isBuffering?: boolean; isPlaying?: boolean }>).detail;
          if (d && (!d.isBuffering || d.isPlaying)) {
            setPreviewReady((prev) => (prev ? prev : true));
          }
        };
        window.addEventListener('resize', onResize);
        window.addEventListener('emsny-native-player', onNativeEvt);
        rectTimer = window.setTimeout(syncNativePreviewRect, 250);
        return;
      }

      const video = previewVideoRef.current;
      if (!video) return;

      const session = startFastWebStream({
        video,
        plan,
        isLive: true,
        bufferDurationSec: 2,
        playerEngine: settings.playerEngine,
        onQualityLevels: () => {},
        onEngineSelected: () => {},
        onFatalError: () => {},
      });
      previewSessionRef.current = session;
    }, 320);

    return cleanupPreview;
  }, [
    shouldRunPreview,
    previewChannelUrl,
    useAndroidHwPlayer,
    activePlayback,
    settings.preferredLiveFormat,
    settings.userAgent,
    settings.bufferPreset,
    settings.tunneledPlayback,
    settings.videoDecoder,
    settings.playerEngine,
    syncNativePreviewRect,
  ]);

  useEffect(() => {
    if (useAndroidHwPlayer && shouldRunPreview) {
      window.emsnyAndroid?.setNativeVolume?.(previewMuted ? 0 : 1);
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.muted = previewMuted;
    }
  }, [previewMuted, useAndroidHwPlayer, shouldRunPreview]);

  // 2-step classic TV remote channel selection:
  // 1st OK tunes preview; 2nd OK on already-playing channel expands to Fullscreen TV!
  const handleChannelActivate = (ch: LiveChannel) => {
    setFocusedChannelId(ch.id);
    if (previewChannelId === ch.id) {
      // Reset Android native bounds to fullscreen immediately before launching VideoPlayer
      window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
      playChannel(ch);
    } else {
      setPreviewChannelId(ch.id);
    }
  };

  // EPG timeline geometry
  const nowMs = Date.now();
  const timelineStart = useMemo(() => {
    const d = new Date(nowMs);
    d.setMinutes(d.getMinutes() >= 30 ? 30 : 0, 0, 0);
    return d.getTime() - 30 * 60 * 1000;
  }, [Math.floor(nowMs / 60000)]);
  const timelineEnd = timelineStart + TIMELINE_HOURS * 3600 * 1000;
  const totalTrackPx = TIMELINE_HOURS * PX_PER_HOUR;
  const nowLinePx = Math.max(
    0,
    Math.min(totalTrackPx, ((nowMs - timelineStart) / (3600 * 1000)) * PX_PER_HOUR)
  );
  const timeTicks = useMemo(() => {
    const list: number[] = [];
    for (let i = 0; i <= TIMELINE_HOURS * 2; i++) {
      list.push(timelineStart + i * 30 * 60 * 1000);
    }
    return list;
  }, [timelineStart]);

  const infoProgram = infoChannel ? getCurrentProgram(infoChannel) : undefined;
  const infoProgress = infoProgram
    ? Math.max(
        0,
        Math.min(100, ((nowMs - infoProgram.start) / Math.max(1, infoProgram.end - infoProgram.start)) * 100)
      )
    : 0;

  // VOD helpers for Movies / Series sections
  const visibleMovies = useMemo(() => {
    let base = movies;
    if (settings.parentalEnabled && settings.parentalLockAdultCategories && !parentalUnlocked) {
      base = base.filter((m) => !isAdultCategory(m.category));
    }
    return base;
  }, [movies, settings.parentalEnabled, settings.parentalLockAdultCategories, parentalUnlocked, isAdultCategory]);

  const visibleSeries = useMemo(() => {
    let base = series;
    if (settings.parentalEnabled && settings.parentalLockAdultCategories && !parentalUnlocked) {
      base = base.filter((s) => !isAdultCategory(s.category));
    }
    return base;
  }, [series, settings.parentalEnabled, settings.parentalLockAdultCategories, parentalUnlocked, isAdultCategory]);

  const vodCategories = useMemo(() => {
    const list = section === 'movies' ? visibleMovies : visibleSeries;
    const map = new Map<string, number>();
    list.forEach((item) => map.set(item.category, (map.get(item.category) || 0) + 1));
    return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
  }, [section, visibleMovies, visibleSeries]);

  const filteredMovies = useMemo(
    () =>
      selectedVodCategory === '__all__'
        ? visibleMovies
        : visibleMovies.filter((m) => m.category === selectedVodCategory),
    [visibleMovies, selectedVodCategory]
  );

  const filteredSeries = useMemo(
    () =>
      selectedVodCategory === '__all__'
        ? visibleSeries
        : visibleSeries.filter((s) => s.category === selectedVodCategory),
    [visibleSeries, selectedVodCategory]
  );

  // Search results
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { ch: visibleChannels.slice(0, 24), mov: visibleMovies.slice(0, 12), ser: visibleSeries.slice(0, 12) };
    return {
      ch: visibleChannels.filter((c) => c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)).slice(0, 40),
      mov: visibleMovies.filter((m) => m.title.toLowerCase().includes(q)).slice(0, 24),
      ser: visibleSeries.filter((s) => s.title.toLowerCase().includes(q)).slice(0, 24),
    };
  }, [searchQuery, visibleChannels, visibleMovies, visibleSeries]);

  const railItems: Array<{ id: TvSection | 'settings'; label: string; icon: React.ReactNode }> = [
    { id: 'search', label: 'Suchen', icon: <Search size={19} /> },
    { id: 'tv', label: 'TV', icon: <Tv size={19} /> },
    { id: 'movies', label: 'Filme', icon: <Film size={19} /> },
    { id: 'series', label: 'Serien', icon: <CalendarRange size={19} /> },
    { id: 'recordings', label: 'Aufnahmen', icon: <CircleDot size={19} /> },
    { id: 'favorites', label: 'Favoriten', icon: <Heart size={19} /> },
    { id: 'settings', label: 'Einstellungen', icon: <Settings size={19} /> },
  ];

  return (
    <div className="tvm-shell">
      {/* ================= COLUMN 1: COLLAPSIBLE TV LEFT NAVIGATION RAIL ================= */}
      <aside
        className={`tvm-rail ${railExpanded ? 'expanded' : ''}`}
        onMouseEnter={() => setRailExpanded(true)}
        onMouseLeave={() => setRailExpanded(false)}
        onFocusCapture={() => setRailExpanded(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setRailExpanded(false);
          }
        }}
        aria-label="TV Hauptnavigation"
      >
        <div className="tvm-rail-brand">
          <span className="tvm-rail-logo">tv</span>
          <span className="tvm-rail-brand-text">Emsny-IpTv</span>
        </div>

        <div className="tvm-rail-items">
          {railItems.map((item) => {
            const isActive = item.id !== 'settings' && section === item.id;
            return (
              <button
                key={item.id}
                id={`tvm-rail-${item.id}`}
                type="button"
                className={`tvm-rail-btn ${isActive ? 'active' : ''}`}
                onClick={() => {
                  if (item.id === 'settings') {
                    setActiveModal({ type: 'settings' });
                  } else {
                    setSection(item.id);
                    setSelectedVodCategory('__all__');
                  }
                }}
              >
                <span className="tvm-rail-icon">{item.icon}</span>
                <span className="tvm-rail-label">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="tvm-rail-footer">
          <button
            type="button"
            className="tvm-rail-btn"
            onClick={() => setActiveModal({ type: 'add-playlist' })}
            title="Playlist hinzufügen"
          >
            <span className="tvm-rail-icon">
              <Plus size={18} />
            </span>
            <span className="tvm-rail-label">Playlist +</span>
          </button>
          <button
            type="button"
            className="tvm-rail-btn"
            onClick={() => void refreshAllPlaylists()}
            title="Playlists synchronisieren"
          >
            <span className="tvm-rail-icon">
              <RefreshCw size={17} className={isSyncing ? 'spin' : ''} />
            </span>
            <span className="tvm-rail-label">Aktualisieren</span>
          </button>
        </div>
      </aside>

      {/* ================= SECTION: CLASSIC 3-COLUMN LIVE TV & EPG GUIDE ================= */}
      {section === 'tv' && (
        <div className="tvm-tv-layout">
          {/* COLUMN 2: GROUPS / CATEGORIES */}
          <section className="tvm-groups-col" aria-label="Sendergruppen">
            <div className="tvm-col-header">
              <span>Gruppen</span>
              <span className="tvm-col-count">{groups.length}</span>
            </div>
            <div className="tvm-groups-scroll">
              {groups.map((grp) => {
                const isSelected = selectedGroup === grp.id;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    className={`tvm-group-row ${isSelected ? 'active' : ''}`}
                    onClick={() => setSelectedGroup(grp.id)}
                  >
                    <div className="tvm-group-name-wrap">
                      <span className="tvm-group-name">{grp.label}</span>
                      {grp.badge && <span className="tvm-group-pl-tag">{grp.badge}</span>}
                    </div>
                    <span className="tvm-group-count">{grp.count}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* COLUMN 3 + 4: TOP PROGRAM INFO + LIVE PREVIEW / BOTTOM EPG GUIDE */}
          <section className="tvm-right-stage">
            {/* TOP BAND: INFO PANEL + LIVE PREVIEW WINDOW */}
            <div className="tvm-top-band">
              <div className="tvm-info-pane">
                <div className="tvm-info-header">
                  <div className="tvm-info-channel-meta">
                    {infoChannel && (
                      <ChannelLogoTile channel={infoChannel} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div className="tvm-info-ch-name">
                        {infoChannel
                          ? cleanDisplayName(infoChannel.name, settings.cleanNames)
                          : 'Kein Kanal ausgewählt'}
                      </div>
                      <div className="tvm-info-ch-cat">
                        {infoChannel?.category || 'Live TV'}
                      </div>
                    </div>
                  </div>
                  <div className="tvm-clock-pill">{clockText}</div>
                </div>

                <div className="tvm-info-prog-title">
                  {infoProgram ? infoProgram.title : 'Live-Übertragung'}
                </div>

                <div className="tvm-info-time-row">
                  <span>
                    {infoProgram
                      ? `${formatClockTime(infoProgram.start)} – ${formatClockTime(infoProgram.end)}`
                      : 'LIVE'}
                  </span>
                  <div className="tvm-info-progress-track">
                    <div
                      className="tvm-info-progress-fill"
                      style={{ width: `${infoProgram ? infoProgress : 100}%` }}
                    />
                  </div>
                </div>

                <p className="tvm-info-desc">
                  {infoProgram?.description ||
                    'Drücke OK auf den laufenden Sender für Vollbild, ↑/↓ zum Blättern oder wähle links eine Sendergruppe.'}
                </p>

                <div className="tvm-info-actions-row">
                  <div className="tvm-tech-chips">
                    {infoChannel?.quality && (
                      <span className="tvm-chip accent">{infoChannel.quality}</span>
                    )}
                    {infoChannel?.fps && <span className="tvm-chip">{infoChannel.fps}</span>}
                    <span className="tvm-chip">{infoChannel?.audioFormat || 'STEREO'}</span>
                    <span className="tvm-chip">
                      {useAndroidHwPlayer ? 'HW PLAYER' : settings.preferredLiveFormat.toUpperCase()}
                    </span>
                  </div>

                  {previewChannel && (
                    <div className="tvm-quick-btns">
                      <button
                        type="button"
                        className="tvm-mini-btn primary"
                        onClick={() => {
                          window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
                          playChannel(previewChannel);
                        }}
                      >
                        <Maximize2 size={13} />
                        <span>Vollbild</span>
                      </button>
                      <button
                        type="button"
                        className="tvm-mini-btn"
                        onClick={() => openMultiView(previewChannel)}
                      >
                        <Columns2 size={13} />
                        <span>Multi-View</span>
                      </button>
                      <button
                        type="button"
                        className="tvm-mini-btn"
                        onClick={() => toggleFavorite(previewChannel.id)}
                      >
                        <Star
                          size={13}
                          fill={favorites.has(previewChannel.id) ? '#facc15' : 'none'}
                          color={favorites.has(previewChannel.id) ? '#facc15' : 'currentColor'}
                        />
                      </button>
                      <button
                        type="button"
                        className="tvm-mini-btn"
                        onClick={() => setPreviewMuted((m) => !m)}
                        aria-label={previewMuted ? 'Ton an' : 'Stumm'}
                      >
                        {previewMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* TOP-RIGHT LIVE PREVIEW BOX (Hardware cutout on Android TV, <video> on Web/Desktop) */}
              <div
                ref={previewBoxRef}
                className={`tvm-preview-box ${useAndroidHwPlayer && shouldRunPreview ? 'hw-cutout' : ''}`}
                onClick={() => {
                  if (previewChannel) {
                    window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
                    playChannel(previewChannel);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && previewChannel) {
                    window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
                    playChannel(previewChannel);
                  }
                }}
                aria-label="Live-Vorschau im Vollbild öffnen"
              >
                {!useAndroidHwPlayer && (
                  <video
                    ref={previewVideoRef}
                    className="tvm-preview-video"
                    muted={previewMuted}
                    playsInline
                    autoPlay
                    onPlaying={() => setPreviewReady(true)}
                  />
                )}
                {!previewReady && previewChannel && (
                  <div className="tvm-preview-loading">
                    <span className="buffer-spinner" />
                    <span>{cleanDisplayName(previewChannel.name, settings.cleanNames)}</span>
                  </div>
                )}
                <div className="tvm-preview-badge">
                  <span className="live-dot" />
                  <span>
                    {previewChannel
                      ? `${cleanDisplayName(previewChannel.name, settings.cleanNames)} · OK für Vollbild`
                      : 'Vorschau'}
                  </span>
                </div>
              </div>
            </div>

            {/* BOTTOM BAND: SYNCHRONIZED CHANNELS + EPG TIMELINE GRID */}
            <div className="tvm-guide-band">
              <div className="tvm-guide-ruler">
                <div className="tvm-ruler-ch-head">
                  <span>Kanäle ({groupChannels.length})</span>
                </div>
                <div className="tvm-ruler-times" style={{ width: totalTrackPx }}>
                  {timeTicks.map((t, idx) => (
                    <span
                      key={t}
                      className="tvm-ruler-tick"
                      style={{ left: idx * (PX_PER_HOUR / 2) }}
                    >
                      {formatClockTime(t)}
                    </span>
                  ))}
                  <div className="tvm-now-head-dot" style={{ left: nowLinePx }} />
                </div>
              </div>

              <div className="tvm-guide-rows">
                {groupChannels.slice(0, visibleRowLimit).map((ch, idx) => {
                  const isPlayingHere = previewChannel?.id === ch.id;
                  const isFav = favorites.has(ch.id);
                  const progs = getChannelPrograms(ch).filter(
                    (p) => p.end > timelineStart && p.start < timelineEnd
                  );

                  return (
                    <div
                      key={ch.id}
                      className={`tvm-epg-row ${isPlayingHere ? 'playing' : ''}`}
                    >
                      <button
                        type="button"
                        className={`tvm-ch-cell ${isPlayingHere ? 'playing' : ''}`}
                        onFocus={() => setFocusedChannelId(ch.id)}
                        onMouseEnter={() => setFocusedChannelId(ch.id)}
                        onClick={() => handleChannelActivate(ch)}
                      >
                        {settings.showChannelNumbers && (
                          <span className="tvm-ch-num">{idx + 1}</span>
                        )}
                        <span
                          className="tvm-ch-logo"
                          style={{
                            background: ch.logoBg || '#202938',
                            color: ch.logoAccent || '#ffffff',
                          }}
                        >
                          {ch.logo ? (
                            <img src={ch.logo} alt="" />
                          ) : (
                            ch.logoText?.slice(0, 5)
                          )}
                        </span>
                        <span className="tvm-ch-title">
                          {cleanDisplayName(ch.name, settings.cleanNames)}
                        </span>
                        {isPlayingHere && <Play size={12} fill="currentColor" className="tvm-playing-ico" />}
                        {isFav && <Star size={12} fill="#facc15" color="#facc15" style={{ flexShrink: 0 }} />}
                      </button>

                      <div className="tvm-epg-track" style={{ width: totalTrackPx }}>
                        <div className="tvm-now-vline" style={{ left: nowLinePx }} />
                        {progs.length > 0 ? (
                          progs.map((p) => {
                            const startClamped = Math.max(timelineStart, p.start);
                            const endClamped = Math.min(timelineEnd, p.end);
                            const leftPx = ((startClamped - timelineStart) / (3600 * 1000)) * PX_PER_HOUR;
                            const widthPx = Math.max(
                              64,
                              ((endClamped - startClamped) / (3600 * 1000)) * PX_PER_HOUR - 4
                            );
                            const isLiveNow = p.start <= nowMs && p.end > nowMs;
                            const pct = isLiveNow
                              ? Math.min(100, ((nowMs - p.start) / Math.max(1, p.end - p.start)) * 100)
                              : 0;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                className={`tvm-epg-block ${isLiveNow ? 'live-now' : ''} ${
                                  settings.twoLineProgramTitles ? 'two-line' : ''
                                }`}
                                style={{ left: leftPx, width: widthPx }}
                                onFocus={() => setFocusedChannelId(ch.id)}
                                onClick={() => handleChannelActivate(ch)}
                              >
                                <span className="tvm-epg-block-title">{p.title}</span>
                                {settings.showChannelProgress && isLiveNow && (
                                  <span className="tvm-epg-mini-bar">
                                    <span style={{ width: `${pct}%` }} />
                                  </span>
                                )}
                              </button>
                            );
                          })
                        ) : (
                          <button
                            type="button"
                            className="tvm-epg-block empty"
                            style={{ left: 0, width: totalTrackPx - 8 }}
                            onFocus={() => setFocusedChannelId(ch.id)}
                            onClick={() => handleChannelActivate(ch)}
                          >
                            <span className="tvm-epg-block-title">
                              Keine EPG-Daten · {ch.category}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {groupChannels.length > visibleRowLimit && (
                  <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'flex-start' }}>
                    <button
                      type="button"
                      className="tvm-mini-btn primary"
                      style={{ height: 38, padding: '0 18px', fontSize: 13 }}
                      onClick={() => setVisibleRowLimit((n) => n + 100)}
                    >
                      Weitere Kanäle laden ({groupChannels.length - visibleRowLimit} übrig)
                    </button>
                  </div>
                )}
                {groupChannels.length === 0 && (
                  <div className="empty-state">
                    <div>Keine Kanäle in dieser Gruppe.</div>
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ================= SECTION: MOVIES & SERIES (TV 10-FOOT GRID) ================= */}
      {(section === 'movies' || section === 'series') && (
        <div className="tvm-tv-layout">
          <section className="tvm-groups-col">
            <div className="tvm-col-header">
              <span>{section === 'movies' ? 'Film-Kategorien' : 'Serien-Kategorien'}</span>
              <span className="tvm-col-count">{vodCategories.length}</span>
            </div>
            <div className="tvm-groups-scroll">
              <button
                type="button"
                className={`tvm-group-row ${selectedVodCategory === '__all__' ? 'active' : ''}`}
                onClick={() => setSelectedVodCategory('__all__')}
              >
                <span className="tvm-group-name">Alle</span>
                <span className="tvm-group-count">
                  {section === 'movies' ? visibleMovies.length : visibleSeries.length}
                </span>
              </button>
              {vodCategories.map((cat) => (
                <button
                  key={cat.name}
                  type="button"
                  className={`tvm-group-row ${selectedVodCategory === cat.name ? 'active' : ''}`}
                  onClick={() => setSelectedVodCategory(cat.name)}
                >
                  <span className="tvm-group-name">{cat.name}</span>
                  <span className="tvm-group-count">{cat.count}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="tvm-vod-stage">
            <div className="tvm-stage-header">
              <h2>
                {section === 'movies' ? 'Filme' : 'Serien'}
                {selectedVodCategory !== '__all__' ? ` · ${selectedVodCategory}` : ''}
              </h2>
              <div className="tvm-clock-pill">{clockText}</div>
            </div>
            <div className="poster-grid" style={{ paddingBottom: 24 }}>
              {section === 'movies'
                ? filteredMovies.slice(0, 120).map((m) => (
                    <PosterCard
                      key={m.id}
                      item={m}
                      showRatingBadge
                      onClick={() => openMovieDetail(m)}
                    />
                  ))
                : filteredSeries.slice(0, 120).map((s) => (
                    <PosterCard
                      key={s.id}
                      item={s}
                      showRatingBadge
                      onClick={() => void openSeriesDetail(s)}
                    />
                  ))}
            </div>
          </section>
        </div>
      )}

      {/* ================= SECTION: FAVORITES ================= */}
      {section === 'favorites' && (
        <section className="tvm-vod-stage" style={{ flex: 1 }}>
          <div className="tvm-stage-header">
            <h2>Favoriten</h2>
            <div className="tvm-clock-pill">{clockText}</div>
          </div>
          <div className="tvm-fav-channels-grid">
            {visibleChannels
              .filter((c) => favorites.has(c.id))
              .map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="tvm-fav-card"
                  onClick={() => {
                    window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
                    playChannel(ch);
                  }}
                >
                  <ChannelLogoTile channel={ch} />
                  <div style={{ minWidth: 0, textAlign: 'left' }}>
                    <div className="tvm-ch-title">{cleanDisplayName(ch.name, settings.cleanNames)}</div>
                    <div className="tvm-info-ch-cat">{ch.category}</div>
                  </div>
                </button>
              ))}
          </div>
          <div className="poster-grid" style={{ marginTop: 18 }}>
            {visibleMovies
              .filter((m) => favorites.has(m.id))
              .map((m) => (
                <PosterCard
                  key={m.id}
                  item={m}
                  showRatingBadge
                  onClick={() => openMovieDetail(m)}
                />
              ))}
          </div>
        </section>
      )}

      {/* ================= SECTION: RECORDINGS ================= */}
      {section === 'recordings' && (
        <section className="tvm-vod-stage" style={{ flex: 1 }}>
          <div className="tvm-stage-header">
            <h2>Aufnahmen (DVR)</h2>
            <div className="tvm-clock-pill">{clockText}</div>
          </div>
          <div className="settings-group" style={{ maxWidth: 720 }}>
            {recordings.length === 0 ? (
              <div className="empty-state">Noch keine Aufnahmen geplant.</div>
            ) : (
              recordings.map((rec) => (
                <div key={rec.id} className="settings-row">
                  <div>
                    <div style={{ fontWeight: 700 }}>{rec.programTitle}</div>
                    <div className="settings-row-sub">
                      {rec.channelName} · {rec.durationLabel} · {rec.status}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* ================= SECTION: SEARCH ================= */}
      {section === 'search' && (
        <section className="tvm-vod-stage" style={{ flex: 1 }}>
          <div className="tvm-stage-header">
            <h2>Suche</h2>
            <div className="tvm-clock-pill">{clockText}</div>
          </div>
          <input
            type="text"
            className="modal-input"
            style={{ maxWidth: 460, height: 46, fontSize: 15, marginBottom: 18 }}
            placeholder="Sender, Film oder Serie suchen…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoFocus
          />

          {searchResults.ch.length > 0 && (
            <>
              <div className="settings-group-label" style={{ marginBottom: 8 }}>
                Live TV ({searchResults.ch.length})
              </div>
              <div className="tvm-fav-channels-grid" style={{ marginBottom: 18 }}>
                {searchResults.ch.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    className="tvm-fav-card"
                    onClick={() => {
                      window.emsnyAndroid?.setNativeVideoRect?.(0, 0, 1, 1);
                      playChannel(ch);
                    }}
                  >
                    <ChannelLogoTile channel={ch} />
                    <div style={{ minWidth: 0, textAlign: 'left' }}>
                      <div className="tvm-ch-title">{cleanDisplayName(ch.name, settings.cleanNames)}</div>
                      <div className="tvm-info-ch-cat">{ch.category}</div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {searchResults.mov.length > 0 && (
            <>
              <div className="settings-group-label" style={{ marginBottom: 8 }}>
                Filme ({searchResults.mov.length})
              </div>
              <div className="poster-grid" style={{ marginBottom: 18 }}>
                {searchResults.mov.map((m) => (
                  <PosterCard
                    key={m.id}
                    item={m}
                    showRatingBadge
                    onClick={() => openMovieDetail(m)}
                  />
                ))}
              </div>
            </>
          )}

          {searchResults.ser.length > 0 && (
            <>
              <div className="settings-group-label" style={{ marginBottom: 8 }}>
                Serien ({searchResults.ser.length})
              </div>
              <div className="poster-grid">
                {searchResults.ser.map((s) => (
                  <PosterCard
                    key={s.id}
                    item={s}
                    showRatingBadge
                    onClick={() => void openSeriesDetail(s)}
                  />
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
