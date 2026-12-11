import { Capacitor, CapacitorHttp } from '@capacitor/core';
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
      proxyBaseUrl?: string;
      getProxyPort?: () => Promise<number>;
      fetchUrl?: (url: string, userAgent?: string) => Promise<string>;
    };
    emsnyAndroid?: {
      getProxyPort: () => number;
      isAndroidTv: () => boolean;
      hasNativePlayer?: () => boolean;
      playNative?: (
        url: string,
        userAgent: string,
        isLive: boolean,
        startAtMs: number,
        fillMode: boolean
      ) => void;
      stopNativePlayer?: () => void;
      setNativePaused?: (paused: boolean) => void;
      setNativeVolume?: (volume: number) => void;
      seekNative?: (positionMs: number) => void;
      configureNativePlayer?: (
        bufferPreset: string,
        tunneled: boolean,
        preferSoftwareVideo: boolean,
        aspectMode: string
      ) => void;
      setNativeFillMode?: (fill: boolean) => void;
      setNativeVideoRect?: (
        leftFrac: number,
        topFrac: number,
        widthFrac: number,
        heightFrac: number
      ) => void;
      selectNativeAudioTrack?: (trackIndex: number) => void;
      openExternalPlayer?: (url: string, title: string) => void;
      downloadAndInstallApk?: (apkUrl: string) => void;
    };
    __emsnyAndroidProxyPort?: number;
  }
}

function getAndroidLocalProxyBase(): string {
  if (typeof window === 'undefined') return '';
  try {
    const port =
      (window.emsnyAndroid && typeof window.emsnyAndroid.getProxyPort === 'function'
        ? window.emsnyAndroid.getProxyPort()
        : 0) ||
      window.__emsnyAndroidProxyPort ||
      0;
    if (port > 0) {
      return `http://127.0.0.1:${port}`;
    }
  } catch {
    // ignore
  }
  return '';
}

let cachedElectronPort: number | null = null;

if (typeof window !== 'undefined' && window.emsnyDesktop?.getProxyPort) {
  window.emsnyDesktop
    .getProxyPort()
    .then((p) => {
      cachedElectronPort = p;
    })
    .catch(() => {});
}

let activeCustomProxyUrl = '';

export function setCustomProxyUrl(url: string): void {
  activeCustomProxyUrl = (url || '').trim().replace(/\/+$/, '');
}

export function getCustomProxyUrl(): string {
  return activeCustomProxyUrl;
}

export async function testProxyServer(proxyUrl: string): Promise<{ ok: boolean; service?: string; error?: string }> {
  const base = proxyUrl.trim().replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'Bitte eine Proxy-URL eingeben.' };
  try {
    const res = await fetch(`${base}/api/health`);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const data = await res.json();
    return { ok: Boolean(data?.ok), service: data?.service || 'Proxy aktiv' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Verbindung fehlgeschlagen' };
  }
}

export function isNativeMobileApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isNativeIosApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function getApiBase(): string {
  if (typeof window !== 'undefined' && window.emsnyDesktop?.isElectron) {
    if (cachedElectronPort) return `http://127.0.0.1:${cachedElectronPort}`;
    if (window.emsnyDesktop.proxyBaseUrl) return window.emsnyDesktop.proxyBaseUrl;
    if (window.location.origin.startsWith('http://127.0.0.1')) return window.location.origin;
    return 'http://127.0.0.1:4789';
  }
  const androidProxy = getAndroidLocalProxyBase();
  if (androidProxy) {
    return androidProxy;
  }
  if (activeCustomProxyUrl) {
    return activeCustomProxyUrl;
  }
  return '';
}

function isStaticHosted(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.emsnyDesktop?.isElectron) return false;
  if (isNativeMobileApp()) return false;
  return window.location.hostname.endsWith('github.io');
}

export function normalizeHttpUrl(raw: string): string {
  let trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `http://${trimmed}`;
  }
  return trimmed;
}

export function normalizeXtreamBaseUrl(raw: string): string {
  const full = normalizeHttpUrl(raw);
  try {
    const u = new URL(full);
    // Strip accidental /player_api.php or /get.php suffix if pasted by user
    const cleanPath = u.pathname
      .replace(/\/(player_api\.php|get\.php|xmltv\.php).*$/i, '')
      .replace(/\/+$/, '');
    return `${u.origin}${cleanPath}`;
  } catch {
    return full.replace(/\/+$/, '');
  }
}

export function buildProxyFetchUrl(targetUrl: string, userAgent?: string): string {
  const params = new URLSearchParams({ url: normalizeHttpUrl(targetUrl) });
  if (userAgent) params.set('ua', userAgent);
  return `${getApiBase()}/api/fetch?${params.toString()}`;
}

export function buildProxyStreamUrl(targetUrl: string, userAgent?: string): string {
  if (
    !targetUrl ||
    targetUrl.startsWith('/') ||
    targetUrl.startsWith('./') ||
    targetUrl.startsWith('blob:')
  ) {
    return targetUrl;
  }
  const normalized = normalizeHttpUrl(targetUrl);
  // On Android / Android TV, route through the built-in native LocalStreamProxy
  // so hls.js & mpegts.js work without CORS blocks and with custom User-Agent + redirects!
  const androidProxy = getAndroidLocalProxyBase();
  if (androidProxy) {
    const params = new URLSearchParams({ url: normalized });
    if (userAgent) params.set('ua', userAgent);
    return `${androidProxy}/api/stream?${params.toString()}`;
  }
  // On native iOS, AVPlayer handles HLS streams directly without CORS
  if (isNativeMobileApp()) {
    return normalized;
  }
  // On static GitHub Pages without a custom HTTPS proxy, pass stream URL directly
  if (isStaticHosted() && !activeCustomProxyUrl) {
    return normalized;
  }
  const params = new URLSearchParams({ url: normalized });
  if (userAgent) params.set('ua', userAgent);
  return `${getApiBase()}/api/stream?${params.toString()}`;
}

async function fetchViaProxy(targetUrl: string, userAgent?: string): Promise<string> {
  const normalized = normalizeHttpUrl(targetUrl);
  if (!normalized) {
    throw new Error('Keine gültige Server-URL angegeben.');
  }

  // 0. Native iPhone / iPad (Capacitor iOS): use native URLSession via CapacitorHttp (no CORS / no Mixed Content!)
  if (isNativeMobileApp()) {
    const res = await CapacitorHttp.get({
      url: normalized,
      headers: {
        'User-Agent': userAgent || 'VLC/3.0.18 LibVLC/3.0.18',
        Accept: '*/*',
      },
      responseType: 'text',
      connectTimeout: 30000,
      readTimeout: 120000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Server-Fehler HTTP ${res.status}`);
    }
    return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
  }

  // 1. Electron Desktop App: use direct main-process IPC (zero CORS, zero Mixed Content, self-signed TLS OK)
  if (typeof window !== 'undefined' && window.emsnyDesktop?.fetchUrl) {
    try {
      return await window.emsnyDesktop.fetchUrl(normalized, userAgent);
    } catch (ipcErr) {
      try {
        const proxyUrl = buildProxyFetchUrl(normalized, userAgent);
        const resp = await fetch(proxyUrl);
        if (resp.ok) return resp.text();
      } catch {
        // ignore and throw primary IPC error
      }
      const msg = ipcErr instanceof Error ? ipcErr.message : String(ipcErr);
      throw new Error(msg.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/i, ''));
    }
  }

  // 2. Local Web-App OR GitHub Pages WITH custom HTTPS proxy configured
  if (!isStaticHosted() || Boolean(activeCustomProxyUrl)) {
    const proxyUrl = buildProxyFetchUrl(normalized, userAgent);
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
  }

  // 3. Static GitHub Pages (HTTPS): detect HTTP Mixed Content upfront with clear guidance
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:' &&
    normalized.toLowerCase().startsWith('http://')
  ) {
    throw new Error(
      'HTTP-IPTV-Server werden in Safari auf HTTPS-Webseiten blockiert. Trage oben (oder unter Einstellungen → Allgemein) deine kostenlose Web-Proxy-URL ein, oder nutze die iPhone .ipa / Desktop-App.'
    );
  }

  // Direct browser fetch fallback (works for HTTPS CORS-enabled servers)
  try {
    const direct = await fetch(normalized);
    if (!direct.ok) {
      throw new Error(`Server-Fehler HTTP ${direct.status}: ${direct.statusText}`);
    }
    return direct.text();
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    if (isStaticHosted() && (raw.includes('Failed to fetch') || raw.includes('NetworkError'))) {
      throw new Error(
        'Der IPTV-Server blockiert direkte Browser-Anfragen (CORS). Bitte nutze die Emsny-IpTv Desktop-App (.dmg / .exe) mit integriertem Proxy oder lade eine lokale .m3u8-Datei hoch.'
      );
    }
    throw err;
  }
}

export async function loadM3uPlaylistFromUrl(
  playlist: Playlist,
  userAgent?: string
): Promise<{ channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] }> {
  if (!playlist.url) throw new Error('Keine M3U8-URL angegeben.');
  const text = await fetchViaProxy(playlist.url, userAgent);
  const parsed = parseM3UContent(text, playlist.id);
  const total = parsed.channels.length + parsed.movies.length + parsed.series.length;
  if (total === 0) {
    throw new Error(
      'Die URL wurde geladen, enthält aber keine gültigen #EXTINF-Streams. Prüfe die M3U8-Adresse.'
    );
  }
  return parsed;
}

interface XtreamCategory {
  category_id: string | number;
  category_name: string;
}

interface XtreamLiveStream {
  stream_id: number;
  name: string;
  stream_icon?: string;
  epg_channel_id?: string;
  category_id?: string | number;
}

interface XtreamVodStream {
  stream_id: number;
  name: string;
  stream_icon?: string;
  rating?: string | number;
  added?: string;
  category_id?: string | number;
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
  category_id?: string | number;
  backdrop_path?: string[];
}

function safeJsonParse<T>(text: string, fallback: T): T {
  try {
    const trimmed = text.trim();
    if (!trimmed) return fallback;
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

function safeArray<T>(text: string): T[] {
  const parsed = safeJsonParse<unknown>(text, []);
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

export async function loadXtreamPlaylist(
  playlist: Playlist,
  preferredLiveFormat: LiveStreamFormat,
  userAgent?: string
): Promise<{ channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] }> {
  if (!playlist.serverUrl || !playlist.username || !playlist.password) {
    throw new Error('Server-URL, Benutzername und Passwort sind für Xtream erforderlich.');
  }

  const base = normalizeXtreamBaseUrl(playlist.serverUrl);
  const auth = `username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}`;
  const api = (action?: string) =>
    action ? `${base}/player_api.php?${auth}&action=${action}` : `${base}/player_api.php?${auth}`;

  // Step 1: Verify Xtream connection & credentials first so errors are never swallowed!
  const authText = await fetchViaProxy(api(), userAgent);
  const authJson = safeJsonParse<{
    user_info?: { auth?: number | string; status?: string; message?: string };
    server_info?: { url?: string; port?: string; https_port?: string; server_protocol?: string };
  } | null>(authText, null);

  if (!authJson || !authJson.user_info) {
    // Some providers only serve M3U via get.php instead of player_api.php — try fallback!
    try {
      const m3uFallbackUrl = `${base}/get.php?${auth}&type=m3u_plus&output=${preferredLiveFormat}`;
      const m3uText = await fetchViaProxy(m3uFallbackUrl, userAgent);
      const parsedM3u = parseM3UContent(m3uText, playlist.id);
      if (parsedM3u.channels.length + parsedM3u.movies.length + parsedM3u.series.length > 0) {
        return parsedM3u;
      }
    } catch {
      // Fall through to descriptive error
    }
    throw new Error(
      'Server hat keine gültige Xtream-API-Antwort geliefert. Prüfe Server-URL (z. B. http://server.com:8080) und Zugangsdaten.'
    );
  }

  if (Number(authJson.user_info.auth) !== 1) {
    const statusHint = authJson.user_info.status ? ` (Status: ${authJson.user_info.status})` : '';
    throw new Error(
      `Xtream-Anmeldung fehlgeschlagen: Benutzername oder Passwort ungültig${statusHint}.`
    );
  }

  // Step 2: Fetch sequentially with retry so strict 1-connection IPTV panels never rate-limit or drop data!
  const fetchXtreamArray = async <T,>(action: string, retries = 2): Promise<T[]> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const text = await fetchViaProxy(api(action), userAgent);
        const parsed = safeArray<T>(text);
        if (parsed.length > 0 || text.trim() === '[]') {
          return parsed;
        }
      } catch {
        // retry below
      }
      if (attempt < retries) {
        await new Promise((r) => window.setTimeout(r, 250 * (attempt + 1)));
      }
    }
    return [];
  };

  const liveCats = await fetchXtreamArray<XtreamCategory>('get_live_categories', 2);
  const liveRaw = await fetchXtreamArray<XtreamLiveStream>('get_live_streams', 2);
  const vodCats = await fetchXtreamArray<XtreamCategory>('get_vod_categories', 1);
  const vodRaw = await fetchXtreamArray<XtreamVodStream>('get_vod_streams', 2);
  const seriesCats = await fetchXtreamArray<XtreamCategory>('get_series_categories', 1);
  const seriesRaw = await fetchXtreamArray<XtreamSeriesRaw>('get_series', 2);

  // Fallback to get.php if player_api.php authenticated but returned 0 streams
  if (liveRaw.length === 0 && vodRaw.length === 0 && seriesRaw.length === 0) {
    try {
      const m3uFallbackUrl = `${base}/get.php?${auth}&type=m3u_plus&output=${preferredLiveFormat}`;
      const m3uText = await fetchViaProxy(m3uFallbackUrl, userAgent);
      const parsedM3u = parseM3UContent(m3uText, playlist.id);
      if (parsedM3u.channels.length + parsedM3u.movies.length + parsedM3u.series.length > 0) {
        return parsedM3u;
      }
    } catch {
      // ignore
    }
    throw new Error(
      'Anmeldung erfolgreich, aber der Server hat 0 Sender, 0 Filme und 0 Serien zurückgegeben.'
    );
  }

  const liveCatMap = new Map(liveCats.map((c) => [String(c.category_id), c.category_name]));
  const vodCatMap = new Map(vodCats.map((c) => [String(c.category_id), c.category_name]));
  const seriesCatMap = new Map(seriesCats.map((c) => [String(c.category_id), c.category_name]));

  const liveExt = preferredLiveFormat === 'm3u8' ? 'm3u8' : 'ts';

  const channels: LiveChannel[] = liveRaw.map((ch) => ({
    id: `xt-ch-${playlist.id}-${ch.stream_id}`,
    playlistId: playlist.id,
    streamId: ch.stream_id,
    name: ch.name || `Sender ${ch.stream_id}`,
    category: liveCatMap.get(String(ch.category_id)) || 'Live TV',
    logo: ch.stream_icon || undefined,
    logoBg: '#232328',
    logoText: (ch.name || 'TV').slice(0, 8).toUpperCase(),
    epgId: ch.epg_channel_id || (ch.name || '').toLowerCase(),
    streamUrl: `${base}/live/${encodeURIComponent(playlist.username!)}/${encodeURIComponent(playlist.password!)}/${ch.stream_id}.${liveExt}`,
    quality: detectQualityBadge(ch.name || '') || 'HD',
    fps: '25 FPS',
    audioFormat: 'STEREO',
    containerExt: liveExt,
  }));

  const movies: MovieItem[] = vodRaw.map((m) => {
    const ext = m.container_extension || 'mp4';
    const safeTitle = m.name || `Film ${m.stream_id}`;
    const yearMatch = safeTitle.match(/\((\d{4})\)/);
    return {
      id: `xt-mov-${playlist.id}-${m.stream_id}`,
      playlistId: playlist.id,
      streamId: m.stream_id,
      containerExt: ext,
      title: safeTitle,
      year: yearMatch ? yearMatch[1] : '2025',
      category: vodCatMap.get(String(m.category_id)) || 'Filme',
      poster: m.stream_icon || './artwork/arctic-shelter.jpg',
      backdrop: m.stream_icon || './artwork/backdrop-arctic-shelter.jpg',
      streamUrl: `${base}/movie/${encodeURIComponent(playlist.username!)}/${encodeURIComponent(playlist.password!)}/${m.stream_id}.${ext}`,
      rating: m.rating ? Number(m.rating) || undefined : undefined,
      duration: '1 Std., 50 Min.',
      genres: [vodCatMap.get(String(m.category_id)) || 'Film'],
      description: `${safeTitle} über ${playlist.name}.`,
      addedAt: m.added ? Number(m.added) * 1000 : Date.now(),
    };
  });

  const series: SeriesItem[] = seriesRaw.map((s) => {
    const safeTitle = s.name || `Serie ${s.series_id}`;
    return {
      id: `xt-ser-${playlist.id}-${s.series_id}`,
      playlistId: playlist.id,
      seriesId: s.series_id,
      title: safeTitle,
      year: s.releaseDate ? s.releaseDate.slice(0, 4) : '2025',
      category: seriesCatMap.get(String(s.category_id)) || 'Serien',
      poster: s.cover || './artwork/obsidian-crown.jpg',
      backdrop:
        (Array.isArray(s.backdrop_path) && s.backdrop_path[0]) ||
        s.cover ||
        './artwork/backdrop-obsidian-crown.jpg',
      rating: s.rating ? Number(s.rating) || undefined : undefined,
      duration: '45 Min.',
      genres: s.genre ? s.genre.split(',').map((g) => g.trim()) : ['Serie'],
      description: s.plot || `${safeTitle} über ${playlist.name}.`,
      addedAt: s.last_modified ? Number(s.last_modified) * 1000 : Date.now(),
      seasons: [],
    };
  });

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
  const base = normalizeXtreamBaseUrl(playlist.serverUrl);
  const url = `${base}/player_api.php?username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}&action=get_series_info&series_id=${series.seriesId}`;
  const text = await fetchViaProxy(url, userAgent);
  const data = safeJsonParse<{
    info?: { plot?: string; backdrop_path?: string[] };
    episodes?: Record<
      string,
      Array<{
        id: string;
        episode_num: number;
        title: string;
        container_extension?: string;
        info?: { movie_image?: string; plot?: string; duration?: string; releasedate?: string };
      }>
    >;
  }>(text, {});

  const episodesObj = data.episodes || {};

  const seasons = Object.entries(episodesObj)
    .map(([seasonKey, eps]) => {
      const sNum = Number(seasonKey) || 1;
      const epList = Array.isArray(eps) ? eps : [];
      return {
        seasonNumber: sNum,
        label: `Staffel ${sNum}`,
        episodes: epList.map((ep) => {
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
    backdrop:
      (Array.isArray(data.info?.backdrop_path) && data.info?.backdrop_path[0]) || series.backdrop,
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
  const base = normalizeXtreamBaseUrl(playlist.serverUrl);
  return `${base}/xmltv.php?username=${encodeURIComponent(playlist.username)}&password=${encodeURIComponent(playlist.password)}`;
}
