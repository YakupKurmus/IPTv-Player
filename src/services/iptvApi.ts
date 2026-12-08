import type {
  EpgProgram,
  LiveChannel,
  LiveStreamFormat,
  MovieItem,
  Playlist,
  SeriesItem,
} from '../types/iptv';
import { detectQualityBadge, parseM3UContent, parseXmltvEpg } from './parsers';

declare global {
  interface Window {
    emsnyDesktop?: {
      isElectron: boolean;
      platform: string;
      proxyBaseUrl: string;
    };
  }
}

export function getApiBase(): string {
  if (typeof window !== 'undefined' && window.emsnyDesktop?.proxyBaseUrl) {
    return window.emsnyDesktop.proxyBaseUrl;
  }
  return '';
}

function isStaticHosted(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.emsnyDesktop?.isElectron) return false;
  return window.location.hostname.endsWith('github.io');
}

export function buildProxyFetchUrl(targetUrl: string, userAgent?: string): string {
  const params = new URLSearchParams({ url: targetUrl });
  if (userAgent) params.set('ua', userAgent);
  return `${getApiBase()}/api/fetch?${params.toString()}`;
}

export function buildProxyStreamUrl(targetUrl: string, userAgent?: string): string {
  if (!targetUrl || targetUrl.startsWith('/') || targetUrl.startsWith('./') || targetUrl.startsWith('blob:')) {
    return targetUrl;
  }
  if (isStaticHosted()) {
    return targetUrl;
  }
  const params = new URLSearchParams({ url: targetUrl });
  if (userAgent) params.set('ua', userAgent);
  return `${getApiBase()}/api/stream?${params.toString()}`;
}

async function fetchViaProxy(targetUrl: string, userAgent?: string): Promise<string> {
  if (!isStaticHosted()) {
    try {
      const proxyUrl = buildProxyFetchUrl(targetUrl, userAgent);
      const response = await fetch(proxyUrl);
      const contentType = response.headers.get('content-type') || '';
      if (response.ok && !contentType.includes('text/html')) {
        return response.text();
      }
      if (!response.ok && response.status !== 404) {
        let msg = `HTTP ${response.status}`;
        try {
          const json = await response.json();
          if (json?.error) msg = json.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
    } catch (proxyErr) {
      if (window.emsnyDesktop?.isElectron) {
        throw proxyErr;
      }
    }
  }

  // Direct browser fetch fallback (for GitHub Pages static web app)
  const direct = await fetch(targetUrl);
  if (!direct.ok) {
    throw new Error(`HTTP ${direct.status}: ${direct.statusText}`);
  }
  return direct.text();
}

export async function loadM3uPlaylistFromUrl(
  playlist: Playlist,
  userAgent?: string
): Promise<{ channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] }> {
  if (!playlist.url) throw new Error('Keine M3U8-URL angegeben.');
  const text = await fetchViaProxy(playlist.url, userAgent);
  return parseM3UContent(text, playlist.id);
}

interface XtreamCategory {
  category_id: string;
  category_name: string;
}

interface XtreamLiveStream {
  stream_id: number;
  name: string;
  stream_icon?: string;
  epg_channel_id?: string;
  category_id?: string;
}

interface XtreamVodStream {
  stream_id: number;
  name: string;
  stream_icon?: string;
  rating?: string | number;
  added?: string;
  category_id?: string;
  container_extension?: string;
}

interface XtreamSeriesRaw {
  series_id: number;
  name: string;
  cover?: string;
  plot?: string;
  genre?: string;
  releaseDate?: string;
  rating?: string | number;
  last_modified?: string;
  category_id?: string;
  backdrop_path?: string[];
}

function normalizeServerUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export async function loadXtreamPlaylist(
  playlist: Playlist,
  preferredLiveFormat: LiveStreamFormat,
  userAgent?: string
): Promise<{ channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] }> {
  if (!playlist.serverUrl || !playlist.username || !playlist.password) {
    throw new Error('Server-URL, Benutzername und Passwort sind für Xtream erforderlich.');
  }

  const base = normalizeServerUrl(playlist.serverUrl);
  const auth = `username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}`;
  const api = (action: string) => `${base}/player_api.php?${auth}&action=${action}`;

  const [
    liveCatsText,
    liveStreamsText,
    vodCatsText,
    vodStreamsText,
    seriesCatsText,
    seriesText,
  ] = await Promise.all([
    fetchViaProxy(api('get_live_categories'), userAgent).catch(() => '[]'),
    fetchViaProxy(api('get_live_streams'), userAgent).catch(() => '[]'),
    fetchViaProxy(api('get_vod_categories'), userAgent).catch(() => '[]'),
    fetchViaProxy(api('get_vod_streams'), userAgent).catch(() => '[]'),
    fetchViaProxy(api('get_series_categories'), userAgent).catch(() => '[]'),
    fetchViaProxy(api('get_series'), userAgent).catch(() => '[]'),
  ]);

  const liveCats: XtreamCategory[] = JSON.parse(liveCatsText || '[]');
  const liveRaw: XtreamLiveStream[] = JSON.parse(liveStreamsText || '[]');
  const vodCats: XtreamCategory[] = JSON.parse(vodCatsText || '[]');
  const vodRaw: XtreamVodStream[] = JSON.parse(vodStreamsText || '[]');
  const seriesCats: XtreamCategory[] = JSON.parse(seriesCatsText || '[]');
  const seriesRaw: XtreamSeriesRaw[] = JSON.parse(seriesText || '[]');

  const liveCatMap = new Map(liveCats.map((c) => [String(c.category_id), c.category_name]));
  const vodCatMap = new Map(vodCats.map((c) => [String(c.category_id), c.category_name]));
  const seriesCatMap = new Map(seriesCats.map((c) => [String(c.category_id), c.category_name]));

  const liveExt = preferredLiveFormat === 'm3u8' ? 'm3u8' : 'ts';

  const channels: LiveChannel[] = liveRaw.map((ch) => ({
    id: `xt-ch-${playlist.id}-${ch.stream_id}`,
    playlistId: playlist.id,
    streamId: ch.stream_id,
    name: ch.name,
    category: liveCatMap.get(String(ch.category_id)) || 'Live TV',
    logo: ch.stream_icon || undefined,
    logoBg: '#232328',
    logoText: ch.name.slice(0, 8).toUpperCase(),
    epgId: ch.epg_channel_id || ch.name.toLowerCase(),
    streamUrl: `${base}/live/${encodeURIComponent(playlist.username!)}/${encodeURIComponent(playlist.password!)}/${ch.stream_id}.${liveExt}`,
    quality: detectQualityBadge(ch.name) || 'HD',
    fps: '25 FPS',
    audioFormat: 'STEREO',
    containerExt: liveExt,
  }));

  const movies: MovieItem[] = vodRaw.slice(0, 1500).map((m) => {
    const ext = m.container_extension || 'mp4';
    const yearMatch = m.name.match(/\((\d{4})\)/);
    return {
      id: `xt-mov-${playlist.id}-${m.stream_id}`,
      playlistId: playlist.id,
      streamId: m.stream_id,
      containerExt: ext,
      title: m.name,
      year: yearMatch ? yearMatch[1] : '2025',
      category: vodCatMap.get(String(m.category_id)) || 'Filme',
      poster: m.stream_icon || './artwork/arctic-shelter.jpg',
      backdrop: m.stream_icon || './artwork/backdrop-arctic-shelter.jpg',
      streamUrl: `${base}/movie/${encodeURIComponent(playlist.username!)}/${encodeURIComponent(playlist.password!)}/${m.stream_id}.${ext}`,
      rating: m.rating ? Number(m.rating) || undefined : undefined,
      duration: '1 Std., 50 Min.',
      genres: [vodCatMap.get(String(m.category_id)) || 'Film'],
      description: `${m.name} über ${playlist.name}.`,
      addedAt: m.added ? Number(m.added) * 1000 : Date.now(),
    };
  });

  const series: SeriesItem[] = seriesRaw.slice(0, 1500).map((s) => ({
    id: `xt-ser-${playlist.id}-${s.series_id}`,
    playlistId: playlist.id,
    seriesId: s.series_id,
    title: s.name,
    year: s.releaseDate ? s.releaseDate.slice(0, 4) : '2025',
    category: seriesCatMap.get(String(s.category_id)) || 'Serien',
    poster: s.cover || './artwork/obsidian-crown.jpg',
    backdrop: s.backdrop_path?.[0] || s.cover || './artwork/backdrop-obsidian-crown.jpg',
    rating: s.rating ? Number(s.rating) || undefined : undefined,
    duration: '45 Min.',
    genres: s.genre ? s.genre.split(',').map((g) => g.trim()) : ['Serie'],
    description: s.plot || `${s.name} über ${playlist.name}.`,
    addedAt: s.last_modified ? Number(s.last_modified) * 1000 : Date.now(),
    seasons: [],
  }));

  return { channels, movies, series };
}

export async function fetchXtreamSeriesDetails(
  playlist: Playlist,
  series: SeriesItem,
  userAgent?: string
): Promise<SeriesItem> {
  if (!playlist.serverUrl || !playlist.username || !playlist.password || !series.seriesId) {
    return series;
  }
  const base = normalizeServerUrl(playlist.serverUrl);
  const url = `${base}/player_api.php?username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}&action=get_series_info&series_id=${series.seriesId}`;
  const text = await fetchViaProxy(url, userAgent);
  const data = JSON.parse(text);

  const episodesObj: Record<string, Array<{
    id: string;
    episode_num: number;
    title: string;
    container_extension?: string;
    info?: { movie_image?: string; plot?: string; duration?: string; releasedate?: string };
  }>> = data.episodes || {};

  const seasons = Object.entries(episodesObj)
    .map(([seasonKey, eps]) => {
      const sNum = Number(seasonKey) || 1;
      return {
        seasonNumber: sNum,
        label: `Staffel ${sNum}`,
        episodes: eps.map((ep) => {
          const ext = ep.container_extension || 'mp4';
          const eNum = Number(ep.episode_num) || 1;
          return {
            id: `xt-ep-${ep.id}`,
            seasonNumber: sNum,
            episodeNumber: eNum,
            code: `S${String(sNum).padStart(2, '0')}E${String(eNum).padStart(2, '0')}`,
            title: ep.title || `Folge ${eNum}`,
            airDate: ep.info?.releasedate,
            duration: ep.info?.duration,
            thumbnail: ep.info?.movie_image || series.backdrop || series.poster,
            description: ep.info?.plot,
            streamUrl: `${base}/series/${encodeURIComponent(playlist.username!)}/${encodeURIComponent(playlist.password!)}/${ep.id}.${ext}`,
          };
        }),
      };
    })
    .sort((a, b) => a.seasonNumber - b.seasonNumber);

  return {
    ...series,
    description: data.info?.plot || series.description,
    backdrop: data.info?.backdrop_path?.[0] || series.backdrop,
    seasons,
  };
}

export async function fetchEpgFromUrl(epgUrl: string, userAgent?: string): Promise<EpgProgram[]> {
  const xmlText = await fetchViaProxy(epgUrl, userAgent);
  return parseXmltvEpg(xmlText);
}

export function getXtreamEpgUrl(playlist: Playlist): string | undefined {
  if (playlist.type !== 'xtream' || !playlist.serverUrl || !playlist.username || !playlist.password) {
    return playlist.epgUrl;
  }
  const base = normalizeServerUrl(playlist.serverUrl);
  return `${base}/xmltv.php?username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}`;
}
