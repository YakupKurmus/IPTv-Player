/**
 * Emsny-IpTv — Kostenloser Cloudflare Worker HTTPS-Proxy
 * Ermöglicht HTTP-Xtream-Server, M3U8-Playlists, XMLTV-EPG & HLS-Streams
 * direkt in der Emsny-IpTv Web-App (auch auf dem iPhone in Safari).
 *
 * Anleitung (auch direkt vom iPhone aus):
 * 1. https://dash.cloudflare.com öffnen (kostenlos anmelden)
 * 2. Workers & Pages -> Create -> Create Worker -> Deploy
 * 3. "Edit code" klicken, diesen Code komplett einfügen -> "Deploy"
 * 4. Deine Worker-URL (z. B. https://emsny-proxy.deinname.workers.dev)
 *    in Emsny-IpTv unter Einstellungen -> Allgemein -> Web-Proxy Server eintragen!
 */

const DEFAULT_UA = 'VLC/3.0.18 LibVLC/3.0.18';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': '*',
};

function normalizeTarget(raw) {
  if (!raw) throw new Error('Fehlende Ziel-URL');
  let s = raw.trim();
  if (!/^https?:\/\//i.test(s)) s = `http://${s}`;
  const u = new URL(s);
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error('Nur http:// und https:// erlaubt');
  }
  return u;
}

function rewriteHls(content, baseUrl, workerOrigin, ua) {
  const base = new URL(baseUrl);
  const toProxy = (ref) => {
    const resolved = new URL(ref, base).toString();
    const params = new URLSearchParams({ url: resolved });
    if (ua) params.set('ua', ua);
    return `${workerOrigin}/api/stream?${params.toString()}`;
  };

  return content
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_m, uri) => `URI="${toProxy(uri)}"`);
      }
      return toProxy(trimmed);
    })
    .join('\n');
}

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const reqUrl = new URL(request.url);
    const workerOrigin = reqUrl.origin;

    if (reqUrl.pathname === '/' || reqUrl.pathname === '/api/health') {
      return jsonResp({
        ok: true,
        service: 'Emsny-IpTv Cloudflare Proxy',
        timestamp: Date.now(),
      });
    }

    if (reqUrl.pathname === '/api/fetch') {
      try {
        const target = normalizeTarget(reqUrl.searchParams.get('url'));
        const ua = (reqUrl.searchParams.get('ua') || '').trim() || DEFAULT_UA;

        const upstream = await fetch(target.toString(), {
          method: 'GET',
          headers: {
            'User-Agent': ua,
            Accept: '*/*',
          },
          redirect: 'follow',
        });

        if (!upstream.ok) {
          return jsonResp(
            { error: `Server antwortete mit HTTP ${upstream.status} ${upstream.statusText}` },
            upstream.status
          );
        }

        const ct = upstream.headers.get('content-type') || 'text/plain; charset=utf-8';
        const body = await upstream.arrayBuffer();

        return new Response(body, {
          status: 200,
          headers: {
            'Content-Type': ct.includes('json')
              ? 'application/json; charset=utf-8'
              : 'text/plain; charset=utf-8',
            'Cache-Control': 'no-store',
            ...CORS_HEADERS,
          },
        });
      } catch (err) {
        return jsonResp({ error: err?.message || 'Proxy-Fehler' }, 502);
      }
    }

    if (reqUrl.pathname === '/api/stream') {
      try {
        const target = normalizeTarget(reqUrl.searchParams.get('url'));
        const ua = (reqUrl.searchParams.get('ua') || '').trim() || DEFAULT_UA;

        const headers = {
          'User-Agent': ua,
          Accept: '*/*',
        };
        const range = request.headers.get('range');
        if (range) headers.Range = range;

        const upstream = await fetch(target.toString(), {
          method: 'GET',
          headers,
          redirect: 'follow',
        });

        if (!upstream.ok && upstream.status !== 206) {
          return new Response(`Stream-Fehler: HTTP ${upstream.status}`, {
            status: upstream.status,
            headers: CORS_HEADERS,
          });
        }

        const ct = upstream.headers.get('content-type') || 'application/octet-stream';
        const finalUrl = upstream.url || target.toString();
        const isHls =
          finalUrl.toLowerCase().includes('.m3u8') ||
          ct.includes('mpegurl') ||
          ct.includes('x-mpegurl');

        if (isHls) {
          const text = await upstream.text();
          const rewritten = rewriteHls(text, finalUrl, workerOrigin, ua);
          return new Response(rewritten, {
            status: 200,
            headers: {
              'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
              'Cache-Control': 'no-store',
              ...CORS_HEADERS,
            },
          });
        }

        const respHeaders = new Headers(CORS_HEADERS);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
          const v = upstream.headers.get(h);
          if (v) respHeaders.set(h, v);
        }

        return new Response(upstream.body, {
          status: upstream.status,
          headers: respHeaders,
        });
      } catch (err) {
        return jsonResp({ error: err?.message || 'Stream-Proxy-Fehler' }, 502);
      }
    }

    return jsonResp({ error: 'Unbekannter Endpunkt' }, 404);
  },
};
