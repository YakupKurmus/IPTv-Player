const express = require('express');
const cors = require('cors');
const zlib = require('node:zlib');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');

const DEFAULT_USER_AGENT = 'VLC/3.0.18 LibVLC/3.0.18';

const keepAliveHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 15000,
  maxSockets: 64,
});

const keepAliveHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15000,
  maxSockets: 64,
  rejectUnauthorized: false,
});

// 90s redirect cache eliminates extra IPTV load-balancer redirect round-trips on consecutive segments
const redirectCache = new Map();
const REDIRECT_TTL_MS = 90000;

function getCachedRedirect(url) {
  const hit = redirectCache.get(url);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    redirectCache.delete(url);
    return null;
  }
  return hit.target;
}

function setCachedRedirect(fromUrl, toUrl) {
  if (redirectCache.size > 400) {
    redirectCache.clear();
  }
  redirectCache.set(fromUrl, { target: toUrl, expiresAt: Date.now() + REDIRECT_TTL_MS });
}

function validateTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Fehlende Ziel-URL');
  }
  let normalized = rawUrl.trim();
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `http://${normalized}`;
  }
  const parsed = new URL(normalized);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Nur http:// und https:// URLs sind erlaubt');
  }
  return parsed;
}

/**
 * Resilient HTTP/HTTPS request helper supporting self-signed certs,
 * cached redirects across http/https & custom ports, gzip/deflate, and fast abort.
 */
function requestRaw(targetUrl, options = {}, redirectCount = 0) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 6) {
      return reject(new Error('Zu viele Weiterleitungen (Redirects)'));
    }

    const effectiveUrl =
      redirectCount === 0 && options.stream ? getCachedRedirect(targetUrl) || targetUrl : targetUrl;

    let parsed;
    try {
      parsed = validateTargetUrl(effectiveUrl);
    } catch (err) {
      return reject(err);
    }

    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;
    const headers = {
      'User-Agent': options.userAgent || DEFAULT_USER_AGENT,
      Accept: '*/*',
      'Accept-Encoding': options.stream ? 'identity' : 'gzip, deflate',
      Connection: 'keep-alive',
      ...(options.headers || {}),
    };

    const req = lib.request(
      parsed,
      {
        method: 'GET',
        headers,
        agent: isHttps ? keepAliveHttpsAgent : keepAliveHttpAgent,
        timeout: options.timeoutMs || 120000,
        rejectUnauthorized: false,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
          res.resume();
          const nextUrl = new URL(location, parsed).toString();
          if (options.stream && redirectCount === 0) {
            setCachedRedirect(targetUrl, nextUrl);
          }
          return requestRaw(nextUrl, options, redirectCount + 1).then(resolve, reject);
        }
        resolve({ res, req, finalUrl: parsed.toString() });
      }
    );

    if (options.signal) {
      if (options.signal.aborted) {
        req.destroy(new Error('Aborted'));
        return reject(new Error('Aborted'));
      }
      options.signal.addEventListener(
        'abort',
        () => {
          req.destroy();
        },
        { once: true }
      );
    }

    req.on('timeout', () => {
      req.destroy(new Error('Zeitüberschreitung beim Verbinden zum IPTV-Server (Timeout)'));
    });

    req.on('error', (err) => {
      reject(err);
    });

    req.end();
  });
}

async function fetchUrlBuffer(targetUrl, userAgent, timeoutMs = 120000) {
  const { res, finalUrl } = await requestRaw(targetUrl, {
    userAgent,
    timeoutMs,
    stream: false,
  });

  const status = res.statusCode || 500;
  const contentType = String(res.headers['content-type'] || 'text/plain; charset=utf-8');
  const contentEncoding = String(res.headers['content-encoding'] || '').toLowerCase();

  const chunks = [];
  await new Promise((resolve, reject) => {
    res.on('data', (chunk) => chunks.push(chunk));
    res.on('end', resolve);
    res.on('error', reject);
  });

  let buffer = Buffer.concat(chunks);

  // Decompress gzip or deflate transparently
  const isGzipMagic = buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
  if (contentEncoding.includes('gzip') || isGzipMagic || finalUrl.toLowerCase().endsWith('.gz')) {
    try {
      buffer = zlib.gunzipSync(buffer);
    } catch {
      // Keep original buffer if not valid gzip
    }
  } else if (contentEncoding.includes('deflate')) {
    try {
      buffer = zlib.inflateSync(buffer);
    } catch {
      // Keep original buffer
    }
  }

  return {
    status,
    statusMessage: res.statusMessage || '',
    contentType,
    finalUrl,
    buffer,
  };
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
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${encodeProxy(uri)}"`);
      }
      return encodeProxy(trimmed);
    })
    .join('\n');
}

function createProxyServer({ serveDist = false, distDir } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Emsny-IpTv Proxy', timestamp: Date.now() });
  });

  // Generic text/JSON/XMLTV proxy for M3U playlists, Xtream API, and EPG sources
  app.get('/api/fetch', async (req, res) => {
    try {
      const userAgent =
        (typeof req.query.ua === 'string' && req.query.ua.trim()) || DEFAULT_USER_AGENT;
      const result = await fetchUrlBuffer(req.query.url, userAgent, 120000);

      if (result.status < 200 || result.status >= 300) {
        return res.status(result.status).json({
          error: `Server antwortete mit HTTP ${result.status} ${result.statusMessage}`.trim(),
        });
      }

      res.setHeader(
        'Content-Type',
        result.contentType.includes('json')
          ? 'application/json; charset=utf-8'
          : 'text/plain; charset=utf-8'
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(result.buffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unbekannter Proxy-Fehler';
      res.status(502).json({ error: message });
    }
  });

  // Streaming proxy for HLS (.m3u8), MPEG-TS (.ts), and VOD (.mp4/.mkv) with Range support
  app.get('/api/stream', async (req, res) => {
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const userAgent =
        (typeof req.query.ua === 'string' && req.query.ua.trim()) || DEFAULT_USER_AGENT;
      const extraHeaders = {};
      if (req.headers.range) {
        extraHeaders.Range = req.headers.range;
      }

      const { res: upstream, finalUrl } = await requestRaw(req.query.url, {
        userAgent,
        headers: extraHeaders,
        stream: true,
        timeoutMs: 14000,
        signal: controller.signal,
      });

      const status = upstream.statusCode || 500;
      if ((status < 200 || status >= 300) && status !== 206) {
        upstream.resume();
        return res.status(status).send(`Stream-Fehler: HTTP ${status}`);
      }

      const contentType = String(upstream.headers['content-type'] || 'application/octet-stream');
      const isHlsManifest =
        finalUrl.toLowerCase().includes('.m3u8') ||
        contentType.includes('mpegurl') ||
        contentType.includes('x-mpegurl');

      if (isHlsManifest) {
        const chunks = [];
        await new Promise((resolve, reject) => {
          upstream.on('data', (c) => chunks.push(c));
          upstream.on('end', resolve);
          upstream.on('error', reject);
        });
        let buf = Buffer.concat(chunks);
        const enc = String(upstream.headers['content-encoding'] || '').toLowerCase();
        if (enc.includes('gzip') || (buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b)) {
          try {
            buf = zlib.gunzipSync(buf);
          } catch {
            // keep raw
          }
        }
        const text = buf.toString('utf8');
        const rewritten = rewriteHlsPlaylist(text, finalUrl, userAgent);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Accel-Buffering', 'no');
        return res.send(rewritten);
      }

      res.status(status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const val = upstream.headers[h];
        if (val) res.setHeader(h, val);
      }
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Cache-Control', 'no-store');
      if (res.socket) res.socket.setNoDelay(true);
      res.flushHeaders();

      res.on('close', () => {
        if (!res.writableEnded) {
          upstream.destroy();
        }
      });
      upstream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      upstream.pipe(res);
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : 'Stream-Proxy-Fehler';
      if (!res.headersSent) {
        res.status(502).json({ error: message });
      }
    }
  });

  if (serveDist) {
    const resolvedDist = distDir || path.resolve(__dirname, '..', 'dist');
    app.use(express.static(resolvedDist));
    app.use((_req, res) => {
      res.sendFile(path.join(resolvedDist, 'index.html'));
    });
  }

  return app;
}

function startProxyServer(port = Number(process.env.PORT) || 4789, options = {}) {
  const app = createProxyServer(options);
  const host = options.host || process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1');
  return new Promise((resolve, reject) => {
    const tryListen = (candidatePort) => {
      const server = app.listen(candidatePort, host, () => {
        const address = server.address();
        const actualPort = typeof address === 'object' && address ? address.port : candidatePort;
        console.log(`[Emsny-IpTv] Proxy-Server läuft auf http://${host}:${actualPort}`);
        resolve({ server, port: actualPort, host });
      });
      server.on('error', (err) => {
        if (err && err.code === 'EADDRINUSE' && candidatePort !== 0) {
          tryListen(0);
        } else {
          reject(err);
        }
      });
    };
    tryListen(port);
  });
}

module.exports = {
  createProxyServer,
  startProxyServer,
  fetchUrlBuffer,
  validateTargetUrl,
};
