export type PlaylistType = 'm3u8' | 'xtream' | 'plex' | 'jellyfin' | 'emby';
export type RefreshInterval = 'manual' | '1h' | '6h' | '12h' | '24h';

export interface Playlist {
  id: string;
  name: string;
  type: PlaylistType;
  color: string;
  url?: string;
  serverUrl?: string;
  username?: string;
  password?: string;
  epgUrl?: string;
  apiToken?: string;
  autoSyncInterval?: RefreshInterval;
  cachedCounts?: {
    channels: number;
    movies: number;
    series: number;
  };
  lastUpdated: number;
  isDemo?: boolean;
}

export type StreamQualityBadge = '4K' | 'FHD' | 'HD' | 'SD' | 'HEVC' | 'RAW';

export interface LiveChannel {
  id: string;
  playlistId: string;
  name: string;
  category: string;
  streamUrl: string;
  logo?: string;
  logoBg?: string;
  logoText?: string;
  logoAccent?: string;
  epgId?: string;
  quality?: StreamQualityBadge;
  fps?: string;
  audioFormat?: string;
  streamId?: number;
  containerExt?: string;
}

export interface RatingsBreakdown {
  tmdb?: string;
  critics?: string;
  audience?: string;
  trakt?: string;
  imdb?: string;
  metacritic?: string;
}

export interface CastMember {
  name: string;
  character: string;
  initials: string;
  avatarColor: string;
}

export interface MovieItem {
  id: string;
  playlistId: string;
  title: string;
  year: string;
  category: string;
  poster: string;
  backdrop?: string;
  streamUrl: string;
  rating?: number;
  duration?: string;
  genres?: string[];
  description?: string;
  addedAt: number;
  streamId?: number;
  containerExt?: string;
  ratings?: RatingsBreakdown;
  cast?: CastMember[];
}

export interface EpisodeItem {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  code: string; // e.g. S02E01
  title: string;
  airDate?: string;
  duration?: string;
  thumbnail: string;
  streamUrl: string;
  description?: string;
}

export interface SeriesItem {
  id: string;
  playlistId: string;
  title: string;
  year: string;
  category: string;
  poster: string;
  backdrop?: string;
  rating?: number;
  duration?: string;
  genres?: string[];
  description?: string;
  addedAt: number;
  seriesId?: number;
  seasons: {
    seasonNumber: number;
    label: string;
    episodes: EpisodeItem[];
  }[];
  ratings?: RatingsBreakdown;
  cast?: CastMember[];
}

export interface EpgProgram {
  id: string;
  channelId: string; // matches LiveChannel.epgId or LiveChannel.id
  title: string;
  description?: string;
  start: number; // unix ms
  end: number; // unix ms
  colorVariant?: 'burgundy' | 'forest' | 'indigo' | 'olive' | 'slate' | 'brown' | 'plum' | 'neutral';
}

export interface EpgSource {
  id: string;
  name: string;
  url: string;
  origin: 'manual' | 'playlist';
  playlistId?: string;
  status: 'ok' | 'loading' | 'error';
  lastSync?: number;
  programCount?: number;
  errorMessage?: string;
}

export interface WatchProgress {
  itemId: string;
  itemType: 'live' | 'movie' | 'series';
  playlistId: string;
  title: string;
  subtitle: string;
  thumbnail?: string;
  logo?: string;
  logoBg?: string;
  logoText?: string;
  logoAccent?: string;
  progress: number; // 0..1
  currentTime?: number;
  duration?: number;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeCode?: string;
  updatedAt: number;
}

export interface DownloadItem {
  id: string;
  title: string;
  subtitle: string;
  itemType: 'movie' | 'episode';
  streamUrl: string;
  sizeLabel: string;
  progress: number; // 0..100
  status: 'completed' | 'downloading' | 'paused' | 'failed';
  createdAt: number;
}

export interface RecordingItem {
  id: string;
  channelId: string;
  channelName: string;
  programTitle: string;
  startTime: number;
  endTime: number;
  durationLabel: string;
  status: 'completed' | 'scheduled' | 'failed';
  fileSize?: string;
  streamUrl?: string;
}

export type ThemeMode = 'system' | 'light' | 'dark';
export type EpgStyle = 'colorful' | 'grayscale';
export type EpgLayout = 'list' | 'grid';
export type LiveStreamFormat = 'ts' | 'm3u8';
export type PlayerEngine = 'hlsjs' | 'native';
export type BufferPreset = 'none' | 'small' | 'normal' | 'large' | 'very-large';
export type DecoderMode = 'hardware' | 'software';
export type AspectRatioMode = 'fit' | 'fill' | 'stretch';
export type ExternalPlayerMode = 'never' | 'vod' | 'always';
export type ChannelSorting = 'playlist' | 'name-asc' | 'name-desc';
export type AccentColorPreset = 'blue' | 'red' | 'teal' | 'purple' | 'amber';
export type FontScalePreset = 'small' | 'normal' | 'large' | 'xlarge';
export type RemoteUpDownAction = 'zap' | 'zap-reverse' | 'list';
export type RemoteLeftRightAction = 'list' | 'hud' | 'zap';
export type RemoteOkAction = 'hud' | 'list' | 'playpause';
export type RemoteBackAction = 'close' | 'confirm';

export interface AppSettings {
  // Allgemeine Einstellungen
  refreshInterval: RefreshInterval;
  updatePlaylistsOnStart: boolean;
  confirmExitOnBack: boolean;
  clockFormat: '24h' | '12h';
  userAgent: string;
  customProxyUrl: string;
  xtreamRemoteSettings: boolean;
  preferredLiveFormat: LiveStreamFormat;
  debugMode: boolean;

  // Playlists & Kanalliste
  channelSorting: ChannelSorting;
  showChannelNumbers: boolean;
  showChannelProgress: boolean;

  // Benutzeroberfläche (Erscheinungsbild)
  homeSections: {
    continueWatching: boolean;
    epgPreview: boolean;
    favoriteMovies: boolean;
    popularSeries: boolean;
  };
  startAction: 'start' | 'lastChannel' | 'epg';
  groupSimilarItems: boolean;
  cleanNames: boolean;
  showFavoritesInSidebar: boolean;
  expandSectionsByDefault: boolean;
  theme: ThemeMode;
  tvUiMode: 'auto' | 'tv' | 'apple';
  accentColor: AccentColorPreset;
  fontSizeScale: FontScalePreset;
  epgStyle: EpgStyle;
  epgLayout: EpgLayout;
  twoLineProgramTitles: boolean;
  logosPriority: 'playlist' | 'epg' | 'none';
  showClockInPlayer: boolean;
  showStreamTelemetry: boolean;
  showTvRemoteHints: boolean;
  hudTimeoutSec: number;

  // Wiedergabe (Player-Einstellungen)
  autoPlayNextEpisode: boolean;
  showNextEpisodeButton: boolean;
  autoSelectFirstFile: boolean;
  fallbackPlayer: boolean;
  autoReconnectStream: boolean;
  playerEngine: PlayerEngine;
  bufferPreset: BufferPreset;
  bufferDurationSec: number;
  channelSwitchDelayMs: number;
  videoDecoder: DecoderMode;
  audioDecoder: DecoderMode;
  audioPassthrough: boolean;
  tunneledPlayback: boolean;
  audioOffsetMs: number;
  defaultAspectRatio: AspectRatioMode;
  useExternalPlayer: ExternalPlayerMode;
  adaptiveFrameRate: boolean;
  hardwareDecoding: boolean;
  asyncDecompression: boolean;
  atmosVod: boolean;
  atmosLive: boolean;
  preferredAudioLang: string;
  preferredSubtitleLang: string;
  subtitleFontSizePx: number;

  // Fernbedienung & Touch-Gesten
  remoteUpDownAction: RemoteUpDownAction;
  remoteLeftRightAction: RemoteLeftRightAction;
  remoteOkAction: RemoteOkAction;
  remoteBackAction: RemoteBackAction;
  numericZapTimeoutMs: number;
  touchSwipeZap: boolean;
  touchDoubleTapAction: boolean;

  // Jugendschutz (Parental Control)
  parentalEnabled: boolean;
  parentalPin: string;
  parentalLockAdultCategories: boolean;
  parentalLockSettings: boolean;

  // EPG & Aufnahmen (DVR) & Netzwerk & Integrationen
  epgAutoRefresh: boolean;
  epgUpdateOnStart: boolean;
  epgUpdateIntervalHours: number;
  epgPastDays: number;
  epgTimeOffsetMin: number;
  vpnEnabled: boolean;
  vpnProvider: string;
  dvrServerUrl: string;
  recordingLeadMin: number;
  recordingTrailMin: number;
  recordingDefaultDurationMin: number;
  traktConnected: boolean;
  traktUsername: string;
  openSubtitlesApiKey: string;
}

export type ActiveRoute =
  | { view: 'start' }
  | { view: 'favorites'; subTab?: 'all' | 'live' | 'movies' | 'series' }
  | { view: 'playlist-live'; playlistId: string; category?: string }
  | { view: 'playlist-series'; playlistId: string; category?: string }
  | { view: 'playlist-movies'; playlistId: string; category?: string }
  | { view: 'epg'; category?: string }
  | { view: 'recordings' };

export interface ActivePlayback {
  type: 'live' | 'movie' | 'episode';
  itemId: string;
  playlistId: string;
  playlistName: string;
  title: string;
  subtitle?: string;
  streamUrl: string;
  logo?: string;
  logoBg?: string;
  logoText?: string;
  logoAccent?: string;
  quality?: string;
  fps?: string;
  audioFormat?: string;
  channel?: LiveChannel;
  movie?: MovieItem;
  series?: SeriesItem;
  episode?: EpisodeItem;
  startAtSeconds?: number;
}

export interface ToastNotice {
  id: string;
  message: string;
  subMessage?: string;
  variant: 'warning' | 'info' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}
