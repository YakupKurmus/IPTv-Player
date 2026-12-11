import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivePlayback,
  ActiveRoute,
  AppSettings,
  DownloadItem,
  EpgProgram,
  EpgSource,
  EpisodeItem,
  LiveChannel,
  MovieItem,
  Playlist,
  PlaylistType,
  RecordingItem,
  RefreshInterval,
  SeriesItem,
  ToastNotice,
  WatchProgress,
} from '../types/iptv';
import {
  DEMO_CHANNELS,
  DEMO_CONTINUE_WATCHING,
  DEMO_DOWNLOADS,
  DEMO_EPG_SOURCES,
  DEMO_FAVORITES,
  DEMO_MOVIES,
  DEMO_PLAYLIST_ID,
  DEMO_PLAYLISTS,
  DEMO_RECORDINGS,
  DEMO_SERIES,
  generateDemoEpgPrograms,
} from '../services/demoData';
import {
  DEFAULT_SETTINGS,
  exportBackupJson,
  loadPersistedState,
  parseBackupJson,
  savePersistedState,
} from '../services/storage';
import {
  clearAllPlaylistCaches,
  deletePlaylistCache,
  getRefreshIntervalMs,
  loadAllPlaylistCaches,
  savePlaylistCache,
} from '../services/playlistCache';
import {
  fetchEpgFromUrl,
  fetchXtreamSeriesDetails,
  getXtreamEpgUrl,
  loadM3uPlaylistFromUrl,
  loadXtreamPlaylist,
  setCustomProxyUrl,
} from '../services/iptvApi';
import { parseM3UContent } from '../services/parsers';

export type ModalState =
  | null
  | { type: 'settings'; page?: string; playlistId?: string }
  | { type: 'downloads' }
  | { type: 'add-playlist' };

export type DetailTarget =
  | null
  | { type: 'movie'; movie: MovieItem }
  | { type: 'series'; series: SeriesItem };

export interface AddPlaylistInput {
  name: string;
  type: PlaylistType;
  color: string;
  url?: string;
  rawM3uText?: string;
  serverUrl?: string;
  username?: string;
  password?: string;
  epgUrl?: string;
  apiToken?: string;
  autoSyncInterval?: RefreshInterval;
  skipSync?: boolean;
}

interface AppContextValue {
  route: ActiveRoute;
  setRoute: (route: ActiveRoute) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;

  playlists: Playlist[];
  channels: LiveChannel[];
  movies: MovieItem[];
  series: SeriesItem[];
  epgPrograms: EpgProgram[];
  epgSources: EpgSource[];

  favorites: Set<string>;
  watchedIds: Set<string>;
  continueWatching: WatchProgress[];
  downloads: DownloadItem[];
  recordings: RecordingItem[];
  settings: AppSettings;

  activeModal: ModalState;
  setActiveModal: (modal: ModalState) => void;
  detailTarget: DetailTarget;
  openMovieDetail: (movie: MovieItem) => void;
  openSeriesDetail: (series: SeriesItem) => void;
  closeDetail: () => void;

  activePlayback: ActivePlayback | null;
  playChannel: (channel: LiveChannel) => void;
  playMovie: (movie: MovieItem, resume?: boolean) => void;
  playEpisode: (series: SeriesItem, episode: EpisodeItem) => void;
  closePlayer: () => void;
  updatePlaybackProgress: (itemId: string, currentTime: number, duration: number) => void;

  multiViewChannels: LiveChannel[];
  multiViewOpen: boolean;
  openMultiView: (initialChannel?: LiveChannel) => void;
  closeMultiView: () => void;
  setMultiViewChannelAt: (slotIndex: number, channel: LiveChannel) => void;
  addMultiViewSlot: (channel: LiveChannel) => void;
  removeMultiViewSlot: (slotIndex: number) => void;

  toggleFavorite: (itemId: string) => void;
  toggleWatched: (itemId: string) => void;
  startDownload: (item: { title: string; subtitle: string; itemType: 'movie' | 'episode'; streamUrl: string }) => void;
  removeDownload: (id: string) => void;
  scheduleRecording: (channel: LiveChannel, programTitle: string, startTime: number, endTime: number) => void;
  deleteRecording: (id: string) => void;

  addPlaylist: (input: AddPlaylistInput) => Promise<void>;
  updatePlaylist: (playlistId: string, input: Partial<AddPlaylistInput>, resync?: boolean) => Promise<void>;
  refreshPlaylist: (playlistId: string) => Promise<void>;
  refreshAllPlaylists: () => Promise<void>;
  deletePlaylist: (playlistId: string) => void;
  addManualEpgSource: (name: string, url: string) => Promise<void>;
  refreshAllEpg: () => Promise<void>;
  clearEpgCache: () => void;
  clearTempCache: () => void;

  updateSettings: (patch: Partial<AppSettings>) => void;
  exportBackup: () => string;
  importBackup: (jsonText: string) => void;

  getChannelPrograms: (channel: LiveChannel) => EpgProgram[];
  getCurrentProgram: (channel: LiveChannel) => EpgProgram | undefined;
  getPlaylistName: (playlistId: string) => string;
  getPlaylistColor: (playlistId: string) => string;
  formatClockTime: (dateOrMs?: number | Date) => string;

  parentalUnlocked: boolean;
  unlockParental: (pin: string) => boolean;
  lockParental: () => void;
  isAdultCategory: (categoryName: string) => boolean;

  toast: ToastNotice | null;
  showToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: () => void;
  isSyncing: boolean;
  debugLogs: string[];
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const persisted = useMemo(() => loadPersistedState(), []);

  const [playlists, setPlaylists] = useState<Playlist[]>(
    () => (persisted?.playlists && persisted.playlists.length > 0 ? persisted.playlists : DEMO_PLAYLISTS)
  );
  const [channels, setChannels] = useState<LiveChannel[]>(DEMO_CHANNELS);
  const [movies, setMovies] = useState<MovieItem[]>(DEMO_MOVIES);
  const [series, setSeries] = useState<SeriesItem[]>(DEMO_SERIES);
  const [epgPrograms, setEpgPrograms] = useState<EpgProgram[]>(() => generateDemoEpgPrograms());
  const [epgSources, setEpgSources] = useState<EpgSource[]>(
    () => (persisted?.epgSources && persisted.epgSources.length > 0 ? persisted.epgSources : DEMO_EPG_SOURCES)
  );

  const [favoritesList, setFavoritesList] = useState<string[]>(
    () => persisted?.favorites ?? DEMO_FAVORITES
  );
  const [watchedList, setWatchedList] = useState<string[]>(
    () => persisted?.watchedIds ?? []
  );
  const [continueWatching, setContinueWatching] = useState<WatchProgress[]>(
    () => persisted?.continueWatching ?? DEMO_CONTINUE_WATCHING
  );
  const [downloads, setDownloads] = useState<DownloadItem[]>(
    () => persisted?.downloads ?? DEMO_DOWNLOADS
  );
  const [recordings, setRecordings] = useState<RecordingItem[]>(
    () => persisted?.recordings ?? DEMO_RECORDINGS
  );
  const [settings, setSettings] = useState<AppSettings>(
    () => persisted?.settings ?? DEFAULT_SETTINGS
  );

  const [route, setRoute] = useState<ActiveRoute>(() =>
    (persisted?.settings?.startAction ?? DEFAULT_SETTINGS.startAction) === 'epg'
      ? { view: 'epg' }
      : { view: 'start' }
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalState>(null);
  const [detailTarget, setDetailTarget] = useState<DetailTarget>(null);
  const [activePlayback, setActivePlayback] = useState<ActivePlayback | null>(null);
  const [parentalUnlocked, setParentalUnlocked] = useState(false);

  const [multiViewOpen, setMultiViewOpen] = useState(false);
  const [multiViewChannels, setMultiViewChannels] = useState<LiveChannel[]>(() =>
    DEMO_CHANNELS.slice(0, 2)
  );

  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [debugLogs, setDebugLogs] = useState<string[]>([
    `[${new Date().toLocaleTimeString('de-DE')}] Emsny-IpTv gestartet (Demo-Playlist geladen)`,
  ]);

  const addLog = useCallback((msg: string) => {
    const line = `[${new Date().toLocaleTimeString('de-DE')}] ${msg}`;
    setDebugLogs((prev) => [line, ...prev].slice(0, 120));
  }, []);

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = `toast-${Date.now()}`;
    setToast({ ...notice, id });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  // Auto-dismiss info/success toasts after 5s (keep warnings with actions longer)
  useEffect(() => {
    if (!toast) return;
    const ms = toast.actionLabel ? 9000 : 4200;
    const timer = window.setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, ms);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Keep iptvApi custom HTTPS proxy URL synchronized immediately
  setCustomProxyUrl(settings.customProxyUrl || '');

  // Apply theme, accent color, and font scale to document live
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') {
      const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
      root.setAttribute('data-theme', prefersLight ? 'light' : 'dark');
    } else {
      root.setAttribute('data-theme', settings.theme);
    }

    const accentHexMap: Record<AppSettings['accentColor'], string> = {
      blue: '#0a84ff',
      red: '#ff3b30',
      teal: '#14b8a6',
      purple: '#bf5af2',
      amber: '#ff9f0a',
    };
    const hex = accentHexMap[settings.accentColor] || '#0a84ff';
    root.style.setProperty('--accent-blue', hex);
    root.style.setProperty('--accent-red-pill', hex);
    root.setAttribute('data-font-scale', settings.fontSizeScale || 'normal');
  }, [settings.theme, settings.accentColor, settings.fontSizeScale]);

  // Persist lightweight state whenever it changes
  useEffect(() => {
    savePersistedState({
      playlists,
      favorites: favoritesList,
      watchedIds: watchedList,
      continueWatching,
      downloads,
      recordings,
      epgSources,
      settings,
    });
  }, [playlists, favoritesList, watchedList, continueWatching, downloads, recordings, epgSources, settings]);

  const favorites = useMemo(() => new Set(favoritesList), [favoritesList]);
  const watchedIds = useMemo(() => new Set(watchedList), [watchedList]);

  const getPlaylistName = useCallback(
    (playlistId: string) => playlists.find((p) => p.id === playlistId)?.name || 'Emsny',
    [playlists]
  );

  const getPlaylistColor = useCallback(
    (playlistId: string) => playlists.find((p) => p.id === playlistId)?.color || '#14b8a6',
    [playlists]
  );

  const formatClockTime = useCallback(
    (dateOrMs?: number | Date) => {
      const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs ?? Date.now());
      return d.toLocaleTimeString(settings.clockFormat === '12h' ? 'en-US' : 'de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: settings.clockFormat === '12h',
      });
    },
    [settings.clockFormat]
  );

  const unlockParental = useCallback(
    (pin: string) => {
      const expected = (settings.parentalPin || '0000').trim();
      if (pin.trim() === expected) {
        setParentalUnlocked(true);
        showToast({ variant: 'success', message: 'Jugendschutz vorübergehend entsperrt' });
        return true;
      }
      showToast({ variant: 'error', message: 'Falscher Jugendschutz-PIN' });
      return false;
    },
    [settings.parentalPin, showToast]
  );

  const lockParental = useCallback(() => {
    setParentalUnlocked(false);
    showToast({ variant: 'info', message: 'Jugendschutz gesperrt' });
  }, [showToast]);

  const isAdultCategory = useCallback((categoryName: string) => {
    return /\b(xxx|adult|erotik|erotic|18\+|porn|for adults|sex)\b/i.test(categoryName || '');
  }, []);

  const toggleFavorite = useCallback((itemId: string) => {
    setFavoritesList((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [itemId, ...prev]
    );
  }, []);

  const toggleWatched = useCallback((itemId: string) => {
    setWatchedList((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [itemId, ...prev]
    );
  }, []);

  const epgByChannelMap = useMemo(() => {
    const map = new Map<string, EpgProgram[]>();
    const offsetMs = (settings.epgTimeOffsetMin || 0) * 60 * 1000;
    for (let i = 0; i < epgPrograms.length; i++) {
      const p = epgPrograms[i];
      const key = p.channelId.toLowerCase();
      const entry = offsetMs !== 0 ? { ...p, start: p.start + offsetMs, end: p.end + offsetMs } : p;
      const bucket = map.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        map.set(key, [entry]);
      }
    }
    map.forEach((list) => {
      if (list.length > 1) {
        list.sort((a, b) => a.start - b.start);
      }
    });
    return map;
  }, [epgPrograms, settings.epgTimeOffsetMin]);

  const getChannelPrograms = useCallback(
    (channel: LiveChannel): EpgProgram[] => {
      const epgKey = channel.epgId ? channel.epgId.toLowerCase() : '';
      const idKey = channel.id.toLowerCase();
      const nameKey = channel.name.toLowerCase();
      if (epgKey) {
        const byEpg = epgByChannelMap.get(epgKey);
        if (byEpg) return byEpg;
      }
      const byId = epgByChannelMap.get(idKey);
      if (byId) return byId;
      const byName = epgByChannelMap.get(nameKey);
      if (byName) return byName;
      return [];
    },
    [epgByChannelMap]
  );

  const getCurrentProgram = useCallback(
    (channel: LiveChannel): EpgProgram | undefined => {
      const list = getChannelPrograms(channel);
      if (list.length === 0) return undefined;
      const now = Date.now();
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.start <= now && p.end > now) return p;
      }
      return undefined;
    },
    [getChannelPrograms]
  );

  const openMovieDetail = useCallback((movie: MovieItem) => {
    setDetailTarget({ type: 'movie', movie });
  }, []);

  const openSeriesDetail = useCallback(
    async (ser: SeriesItem) => {
      setDetailTarget({ type: 'series', series: ser });
      if (ser.seasons.length === 0 && ser.seriesId) {
        const pl = playlists.find((p) => p.id === ser.playlistId);
        if (pl && pl.type === 'xtream') {
          try {
            const detailed = await fetchXtreamSeriesDetails(pl, ser, settings.userAgent);
            setSeries((prev) => prev.map((s) => (s.id === ser.id ? detailed : s)));
            setDetailTarget({ type: 'series', series: detailed });
          } catch (err) {
            addLog(`Seriendetails konnten nicht geladen werden: ${String(err)}`);
          }
        }
      }
    },
    [playlists, settings.userAgent, addLog]
  );

  const closeDetail = useCallback(() => setDetailTarget(null), []);

  const playChannel = useCallback(
    (channel: LiveChannel) => {
      const plName = getPlaylistName(channel.playlistId);
      const currentProg = getCurrentProgram(channel);
      setActivePlayback({
        type: 'live',
        itemId: channel.id,
        playlistId: channel.playlistId,
        playlistName: plName,
        title: channel.name,
        subtitle: currentProg?.title || 'Daten nicht verfügbar',
        streamUrl: channel.streamUrl,
        logo: channel.logo,
        logoBg: channel.logoBg,
        logoText: channel.logoText,
        logoAccent: channel.logoAccent,
        quality: channel.quality || 'HD',
        fps: channel.fps || '25 FPS',
        audioFormat: channel.audioFormat || 'STEREO',
        channel,
      });

      setContinueWatching((prev) => {
        const nextEntry: WatchProgress = {
          itemId: channel.id,
          itemType: 'live',
          playlistId: channel.playlistId,
          title: channel.name,
          subtitle: channel.category,
          logo: channel.logo,
          logoBg: channel.logoBg,
          logoText: channel.logoText,
          logoAccent: channel.logoAccent,
          progress: currentProg
            ? Math.min(1, Math.max(0, (Date.now() - currentProg.start) / (currentProg.end - currentProg.start)))
            : 0,
          updatedAt: Date.now(),
        };
        return [nextEntry, ...prev.filter((w) => w.itemId !== channel.id)].slice(0, 24);
      });
      addLog(`Live-Stream gestartet: ${channel.name}`);
    },
    [getPlaylistName, getCurrentProgram, addLog]
  );

  const playMovie = useCallback(
    (movie: MovieItem, resume = true) => {
      const existing = continueWatching.find((w) => w.itemId === movie.id);
      const plName = getPlaylistName(movie.playlistId);
      setActivePlayback({
        type: 'movie',
        itemId: movie.id,
        playlistId: movie.playlistId,
        playlistName: plName,
        title: movie.title,
        subtitle: movie.category,
        streamUrl: movie.streamUrl,
        quality: '4K',
        movie,
        startAtSeconds: resume && existing?.currentTime ? existing.currentTime : 0,
      });

      setContinueWatching((prev) => {
        const entry: WatchProgress = {
          itemId: movie.id,
          itemType: 'movie',
          playlistId: movie.playlistId,
          title: movie.title,
          subtitle: movie.category,
          thumbnail: movie.backdrop || movie.poster,
          progress: existing?.progress || 0.05,
          currentTime: existing?.currentTime || 0,
          duration: existing?.duration || 5400,
          updatedAt: Date.now(),
        };
        return [entry, ...prev.filter((w) => w.itemId !== movie.id)].slice(0, 24);
      });
      addLog(`Film gestartet: ${movie.title}`);
    },
    [continueWatching, getPlaylistName, addLog]
  );

  const playEpisode = useCallback(
    (ser: SeriesItem, ep: EpisodeItem) => {
      const plName = getPlaylistName(ser.playlistId);
      setActivePlayback({
        type: 'episode',
        itemId: ser.id,
        playlistId: ser.playlistId,
        playlistName: plName,
        title: ser.title,
        subtitle: `${ep.code} - ${ep.title}`,
        streamUrl: ep.streamUrl,
        quality: '4K',
        series: ser,
        episode: ep,
      });

      setContinueWatching((prev) => {
        const entry: WatchProgress = {
          itemId: ser.id,
          itemType: 'series',
          playlistId: ser.playlistId,
          title: ser.title,
          subtitle: ser.category,
          thumbnail: ep.thumbnail || ser.backdrop || ser.poster,
          progress: 0.1,
          seasonNumber: ep.seasonNumber,
          episodeNumber: ep.episodeNumber,
          episodeCode: ep.code,
          updatedAt: Date.now(),
        };
        return [entry, ...prev.filter((w) => w.itemId !== ser.id)].slice(0, 24);
      });
      addLog(`Serie gestartet: ${ser.title} (${ep.code})`);
    },
    [getPlaylistName, addLog]
  );

  const closePlayer = useCallback(() => setActivePlayback(null), []);

  const updatePlaybackProgress = useCallback(
    (itemId: string, currentTime: number, duration: number) => {
      if (!duration || duration <= 0) return;
      const ratio = Math.min(1, Math.max(0, currentTime / duration));
      setContinueWatching((prev) =>
        prev.map((item) =>
          item.itemId === itemId
            ? { ...item, progress: ratio, currentTime, duration, updatedAt: Date.now() }
            : item
        )
      );
      if (ratio >= 0.92) {
        setWatchedList((prev) => (prev.includes(itemId) ? prev : [...prev, itemId]));
      }
    },
    []
  );

  const openMultiView = useCallback(
    (initialChannel?: LiveChannel) => {
      if (initialChannel) {
        setMultiViewChannels((prev) => {
          const rest = prev.filter((c) => c.id !== initialChannel.id);
          const second = rest[0] || channels.find((c) => c.id !== initialChannel.id);
          return second ? [initialChannel, second] : [initialChannel];
        });
      }
      setActivePlayback(null);
      setMultiViewOpen(true);
    },
    [channels]
  );

  const closeMultiView = useCallback(() => setMultiViewOpen(false), []);

  const setMultiViewChannelAt = useCallback((slotIndex: number, channel: LiveChannel) => {
    setMultiViewChannels((prev) => {
      const next = [...prev];
      next[slotIndex] = channel;
      return next;
    });
  }, []);

  const addMultiViewSlot = useCallback((channel: LiveChannel) => {
    setMultiViewChannels((prev) => (prev.length >= 4 ? prev : [...prev, channel]));
  }, []);

  const removeMultiViewSlot = useCallback((slotIndex: number) => {
    setMultiViewChannels((prev) => prev.filter((_, idx) => idx !== slotIndex));
  }, []);

  const startDownload = useCallback(
    (item: { title: string; subtitle: string; itemType: 'movie' | 'episode'; streamUrl: string }) => {
      const id = `dl-${Date.now()}`;
      const newDl: DownloadItem = {
        id,
        title: item.title,
        subtitle: item.subtitle,
        itemType: item.itemType,
        streamUrl: item.streamUrl,
        sizeLabel: '1,8 GB',
        progress: 12,
        status: 'downloading',
        createdAt: Date.now(),
      };
      setDownloads((prev) => [newDl, ...prev]);
      showToast({
        variant: 'info',
        message: `Download gestartet: ${item.title}`,
        subMessage: 'Fortschritt unter „Downloads“ sichtbar.',
      });

      // Simulate smooth download completion progress for UI responsiveness
      let pct = 12;
      const interval = window.setInterval(() => {
        pct = Math.min(100, pct + 22);
        setDownloads((prev) =>
          prev.map((d) =>
            d.id === id
              ? { ...d, progress: pct, status: pct >= 100 ? 'completed' : 'downloading' }
              : d
          )
        );
        if (pct >= 100) window.clearInterval(interval);
      }, 850);
    },
    [showToast]
  );

  const removeDownload = useCallback((id: string) => {
    setDownloads((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const scheduleRecording = useCallback(
    (channel: LiveChannel, programTitle: string, startTime: number, endTime: number) => {
      const mins = Math.max(15, Math.round((endTime - startTime) / 60000));
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      const durationLabel = h > 0 ? `${h} Std., ${String(m).padStart(2, '0')} Min.` : `${m} Min.`;
      const rec: RecordingItem = {
        id: `rec-${Date.now()}`,
        channelId: channel.id,
        channelName: channel.name,
        programTitle,
        startTime,
        endTime,
        durationLabel,
        status: startTime <= Date.now() ? 'completed' : 'scheduled',
        fileSize: startTime <= Date.now() ? '2,1 GB' : undefined,
        streamUrl: channel.streamUrl,
      };
      setRecordings((prev) => [rec, ...prev]);
      showToast({
        variant: 'success',
        message: `Aufnahme geplant: ${programTitle}`,
        subMessage: `${channel.name} • ${durationLabel}`,
      });
    },
    [showToast]
  );

  const deleteRecording = useCallback((id: string) => {
    setRecordings((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const isSyncingRef = useRef(false);
  const playlistsRef = useRef(playlists);
  playlistsRef.current = playlists;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const syncPlaylistContent = useCallback(
    async (playlist: Playlist, rawM3uText?: string, opts?: { silent?: boolean }) => {
      const silent = Boolean(opts?.silent);
      isSyncingRef.current = true;
      setIsSyncing(true);
      addLog(
        `${silent ? 'Auto-Sync' : 'Synchronisiere'} Playlist „${playlist.name}“ (${playlist.type})...`
      );
      try {
        let parsed: { channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] };

        if (playlist.isDemo) {
          parsed = { channels: DEMO_CHANNELS, movies: DEMO_MOVIES, series: DEMO_SERIES };
        } else if (rawM3uText) {
          parsed = parseM3UContent(rawM3uText, playlist.id);
        } else if (playlist.type === 'm3u8') {
          parsed = await loadM3uPlaylistFromUrl(playlist, settings.userAgent);
        } else if (playlist.type === 'xtream') {
          parsed = await loadXtreamPlaylist(playlist, settings.preferredLiveFormat, settings.userAgent);
        } else {
          // Plex / Jellyfin / Emby server registered cleanly
          parsed = { channels: [], movies: [], series: [] };
        }

        const nowTs = Date.now();
        const counts = {
          channels: parsed.channels.length,
          movies: parsed.movies.length,
          series: parsed.series.length,
        };

        setChannels((prev) => {
          const existingForPl = prev.filter((c) => c.playlistId === playlist.id);
          const others = prev.filter((c) => c.playlistId !== playlist.id);
          if (parsed.channels.length === 0 && existingForPl.length > 0 && !rawM3uText) {
            return [...others, ...existingForPl];
          }
          return [...others, ...parsed.channels];
        });
        setMovies((prev) => {
          const existingForPl = prev.filter((m) => m.playlistId === playlist.id);
          const others = prev.filter((m) => m.playlistId !== playlist.id);
          if (parsed.movies.length === 0 && existingForPl.length > 0 && !rawM3uText) {
            return [...others, ...existingForPl];
          }
          return [...others, ...parsed.movies];
        });
        setSeries((prev) => {
          const existingForPl = prev.filter((s) => s.playlistId === playlist.id);
          const others = prev.filter((s) => s.playlistId !== playlist.id);
          if (parsed.series.length === 0 && existingForPl.length > 0 && !rawM3uText) {
            return [...others, ...existingForPl];
          }
          return [...others, ...parsed.series];
        });

        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlist.id
              ? { ...p, lastUpdated: nowTs, cachedCounts: counts }
              : p
          )
        );

        // Save full playlist snapshot locally in IndexedDB so startup is instant & offline-ready
        let loadedEpgPrograms: EpgProgram[] = [];
        if (!playlist.isDemo) {
          await savePlaylistCache({
            playlistId: playlist.id,
            savedAt: nowTs,
            channels: parsed.channels,
            movies: parsed.movies,
            series: parsed.series,
          });
        }

        const total = parsed.channels.length + parsed.movies.length + parsed.series.length;
        addLog(
          `Playlist „${playlist.name}“ lokal gespeichert: ${parsed.channels.length} Sender, ${parsed.movies.length} Filme, ${parsed.series.length} Serien`
        );
        if (!silent) {
          showToast({
            variant: 'success',
            message: `Playlist „${playlist.name}“ lokal gespeichert`,
            subMessage: `${total} Einträge bereit (${parsed.channels.length} Live, ${parsed.movies.length} Filme, ${parsed.series.length} Serien)`,
          });
        }

        // Register EPG source if available
        const epgUrl = playlist.epgUrl || getXtreamEpgUrl(playlist);
        if (epgUrl && !playlist.isDemo) {
          const srcId = `epg-pl-${playlist.id}`;
          setEpgSources((prev) => [
            ...prev.filter((s) => s.id !== srcId),
            {
              id: srcId,
              name: playlist.name,
              url: epgUrl,
              origin: 'playlist',
              playlistId: playlist.id,
              status: 'loading',
            },
          ]);
          try {
            const programs = await fetchEpgFromUrl(epgUrl, settings.userAgent);
            loadedEpgPrograms = programs;
            setEpgPrograms((prev) => [...prev, ...programs]);
            setEpgSources((prev) =>
              prev.map((s) =>
                s.id === srcId
                  ? { ...s, status: 'ok', lastSync: Date.now(), programCount: programs.length }
                  : s
              )
            );
            // Update IndexedDB snapshot with EPG programs as well
            await savePlaylistCache({
              playlistId: playlist.id,
              savedAt: nowTs,
              channels: parsed.channels,
              movies: parsed.movies,
              series: parsed.series,
              epgPrograms: loadedEpgPrograms,
            });
          } catch (epgErr) {
            const errMsg = epgErr instanceof Error ? epgErr.message : 'Download fehlgeschlagen';
            setEpgSources((prev) =>
              prev.map((s) =>
                s.id === srcId ? { ...s, status: 'error', errorMessage: errMsg } : s
              )
            );
            if (!silent) {
              showToast({
                variant: 'warning',
                message: `EPG-Synchronisation fehlgeschlagen für: ${playlist.name}`,
                subMessage: 'Möchten Sie es erneut versuchen?',
                actionLabel: 'Ja',
                onAction: () => {
                  void refreshAllEpg();
                },
              });
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Verbindung fehlgeschlagen';
        addLog(`Fehler beim Laden von „${playlist.name}“: ${msg}`);
        if (!silent) {
          showToast({
            variant: 'error',
            message: `Playlist-Fehler (${playlist.name})`,
            subMessage: msg,
          });
        }
        throw err;
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.userAgent, settings.preferredLiveFormat, addLog, showToast]
  );

  const addPlaylist = useCallback(
    async (input: AddPlaylistInput) => {
      const newPlaylist: Playlist = {
        id: `pl-${Date.now()}`,
        name: input.name.trim() || 'Neue Playlist',
        type: input.type,
        color: input.color || '#14b8a6',
        url: input.url?.trim() || undefined,
        serverUrl: input.serverUrl?.trim() || undefined,
        username: input.username?.trim() || undefined,
        password: input.password || undefined,
        epgUrl: input.epgUrl?.trim() || undefined,
        apiToken: input.apiToken?.trim() || undefined,
        autoSyncInterval: input.autoSyncInterval,
        lastUpdated: Date.now(),
      };
      setPlaylists((prev) => [...prev, newPlaylist]);

      if (input.skipSync) {
        showToast({
          variant: 'success',
          message: `Playlist „${newPlaylist.name}“ gespeichert`,
          subMessage: 'Du kannst sie jederzeit synchronisieren oder bearbeiten.',
        });
        setRoute({ view: 'playlist-live', playlistId: newPlaylist.id });
        return;
      }

      try {
        await syncPlaylistContent(newPlaylist, input.rawM3uText);
        setRoute({ view: 'playlist-live', playlistId: newPlaylist.id });
      } catch (err) {
        setPlaylists((prev) => prev.filter((p) => p.id !== newPlaylist.id));
        throw err;
      }
    },
    [syncPlaylistContent, showToast]
  );

  const updatePlaylist = useCallback(
    async (playlistId: string, input: Partial<AddPlaylistInput>, resync = false) => {
      const existing = playlists.find((p) => p.id === playlistId);
      if (!existing) return;

      const connectionChanged =
        (input.type !== undefined && input.type !== existing.type) ||
        (input.url !== undefined && input.url.trim() !== (existing.url || '')) ||
        (input.serverUrl !== undefined && input.serverUrl.trim() !== (existing.serverUrl || '')) ||
        (input.username !== undefined && input.username.trim() !== (existing.username || '')) ||
        (input.password !== undefined && input.password !== (existing.password || '')) ||
        (input.apiToken !== undefined && input.apiToken.trim() !== (existing.apiToken || '')) ||
        Boolean(input.rawM3uText);

      const updated: Playlist = {
        ...existing,
        name: input.name !== undefined ? input.name.trim() || existing.name : existing.name,
        type: input.type ?? existing.type,
        color: input.color ?? existing.color,
        url: input.url !== undefined ? input.url.trim() || undefined : existing.url,
        serverUrl: input.serverUrl !== undefined ? input.serverUrl.trim() || undefined : existing.serverUrl,
        username: input.username !== undefined ? input.username.trim() || undefined : existing.username,
        password: input.password !== undefined ? input.password || undefined : existing.password,
        epgUrl: input.epgUrl !== undefined ? input.epgUrl.trim() || undefined : existing.epgUrl,
        apiToken: input.apiToken !== undefined ? input.apiToken.trim() || undefined : existing.apiToken,
        autoSyncInterval:
          'autoSyncInterval' in input ? input.autoSyncInterval : existing.autoSyncInterval,
        isDemo: connectionChanged ? false : existing.isDemo,
        lastUpdated: Date.now(),
      };

      setPlaylists((prev) => prev.map((p) => (p.id === playlistId ? updated : p)));

      if (resync || input.rawM3uText) {
        await syncPlaylistContent(updated, input.rawM3uText);
      } else {
        showToast({
          variant: 'success',
          message: `Playlist „${updated.name}“ gespeichert`,
        });
      }
    },
    [playlists, syncPlaylistContent, showToast]
  );

  const refreshPlaylist = useCallback(
    async (playlistId: string) => {
      const pl = playlists.find((p) => p.id === playlistId);
      if (!pl) return;
      await syncPlaylistContent(pl);
    },
    [playlists, syncPlaylistContent]
  );

  const refreshAllPlaylists = useCallback(async () => {
    const remotePlaylists = playlistsRef.current.filter(
      (p) => !p.isDemo && (p.url || p.serverUrl)
    );
    if (remotePlaylists.length === 0) {
      showToast({ variant: 'info', message: 'Keine externen Playlists zum Synchronisieren vorhanden.' });
      return;
    }
    let okCount = 0;
    for (const pl of remotePlaylists) {
      try {
        await syncPlaylistContent(pl, undefined, { silent: true });
        okCount++;
      } catch {
        // already logged
      }
    }
    showToast({
      variant: okCount > 0 ? 'success' : 'error',
      message: `${okCount} von ${remotePlaylists.length} Playlists synchronisiert & lokal gespeichert`,
    });
  }, [syncPlaylistContent, showToast]);

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      setChannels((prev) => prev.filter((c) => c.playlistId !== playlistId));
      setMovies((prev) => prev.filter((m) => m.playlistId !== playlistId));
      setSeries((prev) => prev.filter((s) => s.playlistId !== playlistId));
      setEpgSources((prev) => prev.filter((e) => e.playlistId !== playlistId));
      void deletePlaylistCache(playlistId);
      setRoute({ view: 'start' });
      showToast({ variant: 'info', message: 'Wiedergabeliste und lokaler Speicher entfernt' });
    },
    [showToast]
  );

  // 1. Instant Startup: Hydrate locally saved playlists from IndexedDB (< 100ms),
  //    then only sync remote playlists that have no cache yet or whose sync interval elapsed!
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const snapshots = await loadAllPlaylistCaches();
      if (cancelled) return;

      const snapshotMap = new Map(snapshots.map((s) => [s.playlistId, s]));
      const activeIds = new Set(playlistsRef.current.map((p) => p.id));
      const validSnapshots = snapshots.filter((s) => activeIds.has(s.playlistId));

      if (validSnapshots.length > 0) {
        setChannels((prev) => {
          const cachedIds = new Set(validSnapshots.map((s) => s.playlistId));
          const merged = [...prev.filter((c) => !cachedIds.has(c.playlistId))];
          for (const snap of validSnapshots) merged.push(...snap.channels);
          return merged;
        });
        setMovies((prev) => {
          const cachedIds = new Set(validSnapshots.map((s) => s.playlistId));
          const merged = [...prev.filter((m) => !cachedIds.has(m.playlistId))];
          for (const snap of validSnapshots) merged.push(...snap.movies);
          return merged;
        });
        setSeries((prev) => {
          const cachedIds = new Set(validSnapshots.map((s) => s.playlistId));
          const merged = [...prev.filter((s) => !cachedIds.has(s.playlistId))];
          for (const snap of validSnapshots) merged.push(...snap.series);
          return merged;
        });
        const cachedEpg = validSnapshots.flatMap((s) => s.epgPrograms || []);
        if (cachedEpg.length > 0) {
          setEpgPrograms((prev) => [...prev, ...cachedEpg]);
        }
        addLog(`${validSnapshots.length} Playlist(s) sofort aus lokalem Speicher geladen`);
      }

      // Auto-resume last watched Live TV channel if configured ("Beim App-Start -> Letzten Kanal")
      if (!cancelled && settingsRef.current.startAction === 'lastChannel') {
        const lastLive = continueWatching.find((w) => w.itemType === 'live');
        const allCachedChannels = [
          ...DEMO_CHANNELS,
          ...validSnapshots.flatMap((s) => s.channels || []),
        ];
        const match =
          (lastLive && allCachedChannels.find((c) => c.id === lastLive.itemId)) ||
          allCachedChannels[0];
        if (match) {
          playChannel(match);
        }
      }

      // Check which remote playlists need initial download or periodic refresh
      const now = Date.now();
      const customPlaylists = playlistsRef.current.filter(
        (p) => !p.isDemo && (p.url || p.serverUrl)
      );
      for (const pl of customPlaylists) {
        if (cancelled) break;
        const snap = snapshotMap.get(pl.id);
        const effectiveInterval = pl.autoSyncInterval || settingsRef.current.refreshInterval;
        const intervalMs = getRefreshIntervalMs(effectiveInterval);
        const needsInitialSync = !snap;
        const forceOnStart = settingsRef.current.updatePlaylistsOnStart;
        const isDueForSync =
          Boolean(snap) && intervalMs !== null && now - snap!.savedAt >= intervalMs;

        if (needsInitialSync || forceOnStart || isDueForSync) {
          try {
            await syncPlaylistContent(pl, undefined, { silent: Boolean(snap) });
          } catch {
            // Keep locally cached data intact if server is temporarily unreachable
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Periodic Background Auto-Sync Scheduler (checks every 5 min + on app resume)
  useEffect(() => {
    const checkDuePlaylists = async () => {
      if (isSyncingRef.current) return;
      const now = Date.now();
      const due = playlistsRef.current.filter((pl) => {
        if (pl.isDemo || (!pl.url && !pl.serverUrl)) return false;
        const effectiveInterval = pl.autoSyncInterval || settingsRef.current.refreshInterval;
        const intervalMs = getRefreshIntervalMs(effectiveInterval);
        if (intervalMs === null) return false;
        return now - (pl.lastUpdated || 0) >= intervalMs;
      });
      for (const pl of due) {
        if (isSyncingRef.current) break;
        try {
          await syncPlaylistContent(pl, undefined, { silent: true });
        } catch {
          // Logged silently; local copy remains usable
        }
      }
    };

    const timer = window.setInterval(() => {
      void checkDuePlaylists();
    }, 5 * 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkDuePlaylists();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [syncPlaylistContent]);

  const refreshAllEpg = useCallback(async () => {
    setIsSyncing(true);
    addLog('Aktualisiere alle EPG-Quellen...');
    let anyError = false;
    const collected: EpgProgram[] = [];

    for (const src of epgSources) {
      if (src.playlistId === DEMO_PLAYLIST_ID) {
        collected.push(...generateDemoEpgPrograms());
        setEpgSources((prev) =>
          prev.map((s) => (s.id === src.id ? { ...s, status: 'ok', lastSync: Date.now() } : s))
        );
        continue;
      }
      setEpgSources((prev) =>
        prev.map((s) => (s.id === src.id ? { ...s, status: 'loading' } : s))
      );
      try {
        const progs = await fetchEpgFromUrl(src.url, settings.userAgent);
        collected.push(...progs);
        setEpgSources((prev) =>
          prev.map((s) =>
            s.id === src.id
              ? { ...s, status: 'ok', lastSync: Date.now(), programCount: progs.length, errorMessage: undefined }
              : s
          )
        );
      } catch (err) {
        anyError = true;
        const msg = err instanceof Error ? err.message : 'Download fehlgeschlagen';
        setEpgSources((prev) =>
          prev.map((s) => (s.id === src.id ? { ...s, status: 'error', errorMessage: msg } : s))
        );
      }
    }

    if (collected.length > 0) {
      setEpgPrograms(collected);
    }
    setIsSyncing(false);

    if (anyError) {
      showToast({
        variant: 'warning',
        message: 'EPG-Synchronisation für mindestens eine Quelle fehlgeschlagen.',
        subMessage: 'Möchten Sie es erneut versuchen?',
        actionLabel: 'Ja',
        onAction: () => {
          void refreshAllEpg();
        },
      });
    } else {
      showToast({
        variant: 'success',
        message: 'EPG-Quellen aktualisiert',
        subMessage: `${collected.length} Sendungen geladen`,
      });
    }
  }, [epgSources, settings.userAgent, addLog, showToast]);

  const addManualEpgSource = useCallback(
    async (name: string, url: string) => {
      const id = `epg-manual-${Date.now()}`;
      const newSrc: EpgSource = {
        id,
        name: name.trim() || url,
        url: url.trim(),
        origin: 'manual',
        status: 'loading',
      };
      setEpgSources((prev) => [...prev, newSrc]);
      try {
        const progs = await fetchEpgFromUrl(newSrc.url, settings.userAgent);
        setEpgPrograms((prev) => [...prev, ...progs]);
        setEpgSources((prev) =>
          prev.map((s) =>
            s.id === id
              ? { ...s, status: 'ok', lastSync: Date.now(), programCount: progs.length }
              : s
          )
        );
        showToast({
          variant: 'success',
          message: `EPG-Quelle geladen (${progs.length} Sendungen)`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Download fehlgeschlagen';
        setEpgSources((prev) =>
          prev.map((s) => (s.id === id ? { ...s, status: 'error', errorMessage: msg } : s))
        );
        showToast({
          variant: 'warning',
          message: `EPG-Synchronisation fehlgeschlagen für: ${newSrc.url}`,
          subMessage: 'Möchten Sie es erneut versuchen?',
          actionLabel: 'Ja',
          onAction: () => {
            void refreshAllEpg();
          },
        });
      }
    },
    [settings.userAgent, showToast, refreshAllEpg]
  );

  const clearEpgCache = useCallback(() => {
    setEpgPrograms(generateDemoEpgPrograms());
    showToast({ variant: 'info', message: 'EPG-Cache geleert' });
  }, [showToast]);

  const clearTempCache = useCallback(() => {
    void clearAllPlaylistCaches();
    showToast({ variant: 'info', message: 'Lokaler Playlist-Cache & temporäre Dateien wurden bereinigt' });
  }, [showToast]);

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      homeSections: patch.homeSections
        ? { ...prev.homeSections, ...patch.homeSections }
        : prev.homeSections,
    }));
  }, []);

  const exportBackup = useCallback(() => {
    return exportBackupJson({
      playlists,
      favorites: favoritesList,
      watchedIds: watchedList,
      continueWatching,
      downloads,
      recordings,
      epgSources,
      settings,
    });
  }, [playlists, favoritesList, watchedList, continueWatching, downloads, recordings, epgSources, settings]);

  const importBackup = useCallback(
    (jsonText: string) => {
      const data = parseBackupJson(jsonText);
      if (data.playlists) setPlaylists(data.playlists);
      if (data.favorites) setFavoritesList(data.favorites);
      if (data.watchedIds) setWatchedList(data.watchedIds);
      if (data.continueWatching) setContinueWatching(data.continueWatching);
      if (data.downloads) setDownloads(data.downloads);
      if (data.recordings) setRecordings(data.recordings);
      if (data.epgSources) setEpgSources(data.epgSources);
      if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      showToast({ variant: 'success', message: 'Backup erfolgreich wiederhergestellt' });
    },
    [showToast]
  );

  const value: AppContextValue = {
    route,
    setRoute,
    sidebarCollapsed,
    setSidebarCollapsed,
    playlists,
    channels,
    movies,
    series,
    epgPrograms,
    epgSources,
    favorites,
    watchedIds,
    continueWatching,
    downloads,
    recordings,
    settings,
    activeModal,
    setActiveModal,
    detailTarget,
    openMovieDetail,
    openSeriesDetail,
    closeDetail,
    activePlayback,
    playChannel,
    playMovie,
    playEpisode,
    closePlayer,
    updatePlaybackProgress,
    multiViewChannels,
    multiViewOpen,
    openMultiView,
    closeMultiView,
    setMultiViewChannelAt,
    addMultiViewSlot,
    removeMultiViewSlot,
    toggleFavorite,
    toggleWatched,
    startDownload,
    removeDownload,
    scheduleRecording,
    deleteRecording,
    addPlaylist,
    updatePlaylist,
    refreshPlaylist,
    refreshAllPlaylists,
    deletePlaylist,
    addManualEpgSource,
    refreshAllEpg,
    clearEpgCache,
    clearTempCache,
    updateSettings,
    exportBackup,
    importBackup,
    getChannelPrograms,
    getCurrentProgram,
    getPlaylistName,
    getPlaylistColor,
    formatClockTime,
    parentalUnlocked,
    unlockParental,
    lockParental,
    isAdultCategory,
    toast,
    showToast,
    dismissToast,
    isSyncing,
    debugLogs,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
