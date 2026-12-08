import express from 'express';
import cors from 'cors';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_USER_AGENT = 'VLC/3.0.18 LibVLC/3.0.18';

function validateTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Fehlende Ziel-URL');
  }
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Nur http:// und https:// URLs sind erlaubt');
  }
  return parsed;
}

function rewriteHlsPlaylist(content, baseUrl, userAgent) {
  const base = new URL(baseUrl);
  const encodeProxy = (target) => {
    const resolved = new URL(target, base).toString();
    const params = new URLSearchParams({ url: resolved });
    if (userAgent) params.set('ua', userAgent);
    return `/api/stream?${params.toString()}`;
  };

  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." attributes inside tags like EXT-X-KEY or EXT-X-MEDIA
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${encodeProxy(uri)}"`);
      }
      return encodeProxy(trimmed);
    })
    .join('\n');
}

export function createProxyServer({ serveDist = false } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Emsny-IpTv Proxy', timestamp: Date.now() });
  });

  // Generic text/JSON/XMLTV proxy for M3U playlists, Xtream API, and EPG sources (with gzip support)
  app.get('/api/fetch', async (req, res) => {
    try {
      const target = validateTargetUrl(req.query.url);
      const userAgent =
        (typeof req.query.ua === 'string' && req.query.ua.trim()) || DEFAULT_USER_AGENT;

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);

      const upstream = await fetch(target.toString(), {
        headers: {
          'User-Agent': userAgent,
          Accept: '*/*',
        },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: `Upstream-Fehler ${upstream.status}: ${upstream.statusText}`,
        });
      }

      const contentType = upstream.headers.get('content-type') || 'text/plain; charset=utf-8';
      const arrayBuf = await upstream.arrayBuffer();
      let buffer = Buffer.from(arrayBuf);

      // Transparently decompress .gz XMLTV files
      if (
        target.pathname.endsWith('.gz') ||
        contentType.includes('gzip') ||
        (buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b)
      ) {
        try {
          buffer = zlib.gunzipSync(buffer);
        } catch {
          // Keep original buffer if not valid gzip
        }
      }

      res.setHeader('Content-Type', contentType.includes('json') ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unbekannter Proxy-Fehler';
      res.status(502).json({ error: message });
    }
  });

  // Streaming proxy for HLS (.m3u8), MPEG-TS (.ts), and VOD (.mp4/.mkv) with Range support
  app.get('/api/stream', async (req, res) => {
    try {
      const target = validateTargetUrl(req.query.url);
      const userAgent =
        (typeof req.query.ua === 'string' && req.query.ua.trim()) || DEFAULT_USER_AGENT;

      const headers = {
        'User-Agent': userAgent,
        Accept: '*/*',
      };
      if (req.headers.range) {
        headers.Range = req.headers.range;
      }

      const upstream = await fetch(target.toString(), {
        headers,
        redirect: 'follow',
      });

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).send(`Stream-Fehler: ${upstream.status}`);
      }

      const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
      const isHlsManifest =
        target.pathname.toLowerCase().includes('.m3u8') ||
        contentType.includes('mpegurl') ||
        contentType.includes('x-mpegurl');

      if (isHlsManifest) {
        const text = await upstream.text();
        const rewritten = rewriteHlsPlaylist(text, upstream.url || target.toString(), userAgent);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(rewritten);
      }

      res.status(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        return res.end();
      }

      const nodeStream = Readable.fromWeb(upstream.body);
      req.on('close', () => {
        nodeStream.destroy();
      });
      nodeStream.pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Stream-Proxy-Fehler';
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      }
    }
  });

  if (serveDist) {
    const distDir = path.resolve(__dirname, '..', 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

export function startProxyServer(port = Number(process.env.PORT) || 4789, options = {}) {
  const app = createProxyServer(options);
  return new Promise((resolve) => {
    const server = app.listen(port, '127.0.0.1', () => {
      console.log(`[Emsny-IpTv] Proxy-Server läuft auf http://127.0.0.1:${port}`);
      resolve({ server, port });
    });
  });
}

// Run standalone if invoked directly
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const serveDist = process.env.SERVE_DIST === '1';
  startProxyServer(Number(process.env.PORT) || 4789, { serveDist });
}
