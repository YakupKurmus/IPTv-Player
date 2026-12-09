import type {
  AppSettings,
  DownloadItem,
  EpgSource,
  Playlist,
  RecordingItem,
  WatchProgress,
} from '../types/iptv';

const STORAGE_KEY = 'emsny_iptv_state_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  refreshInterval: 'manual',
  userAgent: 'VLC/3.0.18 LibVLC/3.0.18',
  customProxyUrl: '',
  xtreamRemoteSettings: true,
  preferredLiveFormat: 'm3u8',
  debugMode: false,

  homeSections: {
    continueWatching: true,
    epgPreview: true,
    favoriteMovies: true,
    popularSeries: true,
  },
  startAction: 'start',
  groupSimilarItems: false,
  cleanNames: true,
  showFavoritesInSidebar: true,
  expandSectionsByDefault: true,
  theme: 'dark',
  epgStyle: 'colorful',
  epgLayout: 'list',

  autoPlayNextEpisode: true,
  showNextEpisodeButton: true,
  autoSelectFirstFile: false,
  fallbackPlayer: true,
  playerEngine: 'hlsjs',
  bufferDurationSec: 3,
  channelSwitchDelayMs: 0,
  adaptiveFrameRate: false,
  hardwareDecoding: true,
  asyncDecompression: false,
  atmosVod: false,
  atmosLive: false,
  preferredAudioLang: 'Deutsch',
  preferredSubtitleLang: 'Deutsch',
  subtitleFontSizePx: 22,

  epgAutoRefresh: true,
  vpnEnabled: false,
  vpnProvider: 'WireGuard / System-VPN',
  dvrServerUrl: 'http://127.0.0.1:4789',
  traktConnected: false,
  traktUsername: '',
  openSubtitlesApiKey: '',
};

export interface PersistedState {
  playlists: Playlist[];
  favorites: string[];
  watchedIds: string[];
  continueWatching: WatchProgress[];
  downloads: DownloadItem[];
  recordings: RecordingItem[];
  epgSources: EpgSource[];
  settings: AppSettings;
}

export function loadPersistedState(): Partial<PersistedState> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
        homeSections: {
          ...DEFAULT_SETTINGS.homeSections,
          ...(parsed.settings?.homeSections || {}),
        },
      },
    };
  } catch {
    return null;
  }
}

export function savePersistedState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function exportBackupJson(state: PersistedState): string {
  return JSON.stringify(
    {
      app: 'Emsny-IpTv',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state,
    },
    null,
    2
  );
}

export function parseBackupJson(raw: string): Partial<PersistedState> {
  const parsed = JSON.parse(raw);
  const data = parsed.data || parsed;
  if (!data || typeof data !== 'object') {
    throw new Error('Ungültige Backup-Datei.');
  }
  return data as Partial<PersistedState>;
}
