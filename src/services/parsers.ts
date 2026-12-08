import type { EpgProgram, LiveChannel, MovieItem, SeriesItem, StreamQualityBadge } from '../types/iptv';

const QUALITY_REGEX = /\b(4K|UHD|2160P|FHD|1080P|HD|720P|HEVC|RAW|SD)\b/i;

export function detectQualityBadge(name: string): StreamQualityBadge | undefined {
  const match = name.match(QUALITY_REGEX);
  if (!match) return undefined;
  const token = match[1].toUpperCase();
  if (token === '4K' || token === 'UHD' || token === '2160P') return '4K';
  if (token === 'FHD' || token === '1080P') return 'FHD';
  if (token === 'HD' || token === '720P') return 'HD';
  if (token === 'HEVC') return 'HEVC';
  if (token === 'RAW') return 'RAW';
  return 'SD';
}

export function cleanDisplayName(raw: string, enabled: boolean): string {
  if (!enabled) return raw;
  const cleaned = raw
    .replace(/^(?:(?:4K|UHD|FHD|HD|TOP|GOLD|NF|OSN\+|DE|TR|EN|AT|CH|FR|ES|DO)(?:[-+\s/]*)){1,3}\s*[|:\-]\s*/i, '')
    .replace(/\s*\b(4K|UHD|FHD|HD|HEVC|RAW|VIP|GOLD|H\.265|50FPS|60FPS)\b/gi, '')
    .replace(/^[\s|:\-]+/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || raw;
}

const LOGO_COLORS = [
  { bg: '#5a2890', accent: '#ffffff' },
  { bg: '#dc2626', accent: '#ffffff' },
  { bg: '#1d4ed8', accent: '#ffffff' },
  { bg: '#0f766e', accent: '#ffffff' },
  { bg: '#b45309', accent: '#ffffff' },
  { bg: '#1f2937', accent: '#38bdf8' },
  { bg: '#f8fafc', accent: '#dc2626' },
  { bg: '#047857', accent: '#ffffff' },
];

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export function parseM3UContent(
  content: string,
  playlistId: string
): { channels: LiveChannel[]; movies: MovieItem[]; series: SeriesItem[] } {
  const lines = content.split(/\r?\n/);
  const channels: LiveChannel[] = [];
  const movies: MovieItem[] = [];
  const seriesMap = new Map<string, SeriesItem>();

  let currentMeta: {
    name: string;
    group: string;
    logo?: string;
    epgId?: string;
  } | null = null;

  const attrRegex = /([a-zA-Z0-9_-]+)="([^"]*)"/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const attrs: Record<string, string> = {};
      let m: RegExpExecArray | null;
      while ((m = attrRegex.exec(line)) !== null) {
        attrs[m[1].toLowerCase()] = m[2];
      }
      const commaIdx = line.lastIndexOf(',');
      const rawName = commaIdx >= 0 ? line.slice(commaIdx + 1).trim() : attrs['tvg-name'] || 'Unbenannt';
      currentMeta = {
        name: rawName,
        group: attrs['group-title'] || 'Allgemein',
        logo: attrs['tvg-logo'] || undefined,
        epgId: attrs['tvg-id'] || undefined,
      };
    } else if (!line.startsWith('#') && currentMeta) {
      const streamUrl = line;
      const lowerUrl = streamUrl.toLowerCase();
      const lowerGroup = currentMeta.group.toLowerCase();

      const seriesMatch = currentMeta.name.match(/(.+?)\s+S(\d{1,2})\s*E(\d{1,2})/i);
      const isMovie =
        !seriesMatch &&
        (lowerUrl.includes('/movie/') ||
          /\.(mp4|mkv|avi|mov)(\?|$)/i.test(lowerUrl) ||
          lowerGroup.includes('film') ||
          lowerGroup.includes('movie') ||
          lowerGroup.includes('vod') ||
          lowerGroup.includes('sinema'));

      const isSeries =
        Boolean(seriesMatch) ||
        lowerUrl.includes('/series/') ||
        lowerGroup.includes('serie') ||
        lowerGroup.includes('dizi');

      if (isSeries) {
        const baseTitle = seriesMatch ? seriesMatch[1].trim() : currentMeta.name;
        const seasonNum = seriesMatch ? Number(seriesMatch[2]) : 1;
        const epNum = seriesMatch ? Number(seriesMatch[3]) : 1;
        const code = `S${String(seasonNum).padStart(2, '0')}E${String(epNum).padStart(2, '0')}`;
        const key = `${playlistId}::${baseTitle.toLowerCase()}`;

        let existing = seriesMap.get(key);
        if (!existing) {
          existing = {
            id: `ser-${playlistId}-${seriesMap.size + 1}`,
            playlistId,
            title: baseTitle,
            year: (baseTitle.match(/\((\d{4})\)/)?.[1]) || '2025',
            category: currentMeta.group,
            poster: currentMeta.logo || './artwork/obsidian-crown.jpg',
            backdrop: currentMeta.logo || './artwork/backdrop-obsidian-crown.jpg',
            rating: 8.0,
            duration: '45 Min.',
            genres: [currentMeta.group],
            description: `${baseTitle} aus der Playlist-Kategorie ${currentMeta.group}.`,
            addedAt: Date.now() - seriesMap.size * 60000,
            seasons: [],
          };
          seriesMap.set(key, existing);
        }

        let season = existing.seasons.find((s) => s.seasonNumber === seasonNum);
        if (!season) {
          season = { seasonNumber: seasonNum, label: `Staffel ${seasonNum}`, episodes: [] };
          existing.seasons.push(season);
        }
        season.episodes.push({
          id: `${existing.id}-s${seasonNum}e${epNum}-${season.episodes.length}`,
          seasonNumber: seasonNum,
          episodeNumber: epNum,
          code,
          title: `Folge ${epNum}`,
          thumbnail: currentMeta.logo || existing.backdrop || './artwork/backdrop-obsidian-crown.jpg',
          streamUrl,
        });
      } else if (isMovie) {
        const yearMatch = currentMeta.name.match(/\((\d{4})\)/);
        movies.push({
          id: `mov-${playlistId}-${movies.length + 1}`,
          playlistId,
          title: currentMeta.name,
          year: yearMatch ? yearMatch[1] : '2025',
          category: currentMeta.group,
          poster: currentMeta.logo || './artwork/arctic-shelter.jpg',
          backdrop: currentMeta.logo || './artwork/backdrop-arctic-shelter.jpg',
          streamUrl,
          rating: 7.5,
          duration: '1 Std., 45 Min.',
          genres: [currentMeta.group],
          description: `${currentMeta.name} — verfügbar über deine Playlist.`,
          addedAt: Date.now() - movies.length * 60000,
        });
      } else {
        const palette = LOGO_COLORS[hashString(currentMeta.name) % LOGO_COLORS.length];
        channels.push({
          id: `ch-${playlistId}-${channels.length + 1}`,
          playlistId,
          name: currentMeta.name,
          category: currentMeta.group,
          streamUrl,
          logo: currentMeta.logo,
          logoBg: palette.bg,
          logoAccent: palette.accent,
          logoText: currentMeta.name
            .replace(/^[A-Z]{2,3}\s*[|:\-]\s*/i, '')
            .slice(0, 8)
            .toUpperCase(),
          epgId: currentMeta.epgId || currentMeta.name.toLowerCase().trim(),
          quality: detectQualityBadge(currentMeta.name) || 'HD',
          fps: '25 FPS',
          audioFormat: 'STEREO',
        });
      }
      currentMeta = null;
    }
  }

  return {
    channels,
    movies,
    series: Array.from(seriesMap.values()),
  };
}

function parseXmltvDate(raw: string): number {
  // Format: YYYYMMDDHHMMSS +HHMM (or without offset)
  const clean = raw.trim();
  const match = clean.match(
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-]\d{4}))?/
  );
  if (!match) return Date.now();
  const [, y, mo, d, h, mi, s, tz] = match;
  const isoTz = tz ? `${tz.slice(0, 3)}:${tz.slice(3)}` : 'Z';
  const parsed = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${s}${isoTz}`);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

const EPG_COLORS: EpgProgram['colorVariant'][] = [
  'burgundy',
  'forest',
  'indigo',
  'olive',
  'slate',
  'brown',
  'plum',
];

export function parseXmltvEpg(xmlText: string): EpgProgram[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const programmeNodes = doc.getElementsByTagName('programme');
  const programs: EpgProgram[] = [];
  const now = Date.now();
  const windowStart = now - 6 * 3600 * 1000;
  const windowEnd = now + 36 * 3600 * 1000;

  for (let i = 0; i < programmeNodes.length; i++) {
    const node = programmeNodes[i];
    const channelId = node.getAttribute('channel') || '';
    const startAttr = node.getAttribute('start') || '';
    const stopAttr = node.getAttribute('stop') || '';
    if (!channelId || !startAttr || !stopAttr) continue;

    const start = parseXmltvDate(startAttr);
    const end = parseXmltvDate(stopAttr);
    if (end < windowStart || start > windowEnd) continue;

    const titleEl = node.getElementsByTagName('title')[0];
    const descEl = node.getElementsByTagName('desc')[0];
    const title = titleEl?.textContent?.trim() || 'Sendung';
    const description = descEl?.textContent?.trim();

    programs.push({
      id: `epg-${channelId}-${start}-${i}`,
      channelId,
      title,
      description,
      start,
      end,
      colorVariant: EPG_COLORS[hashString(title + channelId) % EPG_COLORS.length],
    });
  }

  return programs;
}
