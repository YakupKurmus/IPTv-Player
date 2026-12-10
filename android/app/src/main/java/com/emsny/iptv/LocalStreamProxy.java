package com.emsny.iptv;

import java.io.BufferedInputStream;
import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Lightweight local HTTP streaming proxy for Android & Android TV.
 * Solves CORS, custom User-Agent, cross-protocol redirects, self-signed TLS,
 * and HLS manifest rewriting so hls.js and mpegts.js play every IPTV stream smoothly.
 */
public class LocalStreamProxy {
    private static final String DEFAULT_UA = "VLC/3.0.18 LibVLC/3.0.18";
    private static final Pattern URI_ATTR_PATTERN = Pattern.compile("URI=\"([^\"]+)\"");
    private static final long REDIRECT_CACHE_TTL_MS = 90_000L;

    private static final class CachedRedirect {
        final String target;
        final long expiresAt;
        CachedRedirect(String target, long expiresAt) {
            this.target = target;
            this.expiresAt = expiresAt;
        }
    }

    private final ConcurrentHashMap<String, CachedRedirect> redirectCache = new ConcurrentHashMap<>();
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private ServerSocket serverSocket;
    private volatile boolean running = false;
    private int port = 0;

    private static final SSLSocketFactory TRUST_ALL_SSL_FACTORY = createTrustAllSslFactory();
    private static final HostnameVerifier TRUST_ALL_HOSTNAMES = (hostname, session) -> true;

    private static SSLSocketFactory createTrustAllSslFactory() {
        try {
            TrustManager[] trustAll = new TrustManager[] {
                new X509TrustManager() {
                    @Override public void checkClientTrusted(X509Certificate[] chain, String authType) {}
                    @Override public void checkServerTrusted(X509Certificate[] chain, String authType) {}
                    @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                }
            };
            SSLContext sc = SSLContext.getInstance("TLS");
            sc.init(null, trustAll, new SecureRandom());
            return sc.getSocketFactory();
        } catch (Throwable ignored) {
            return null;
        }
    }

    public synchronized int start() throws IOException {
        if (running && serverSocket != null && !serverSocket.isClosed()) {
            return port;
        }
        serverSocket = new ServerSocket(0, 64, InetAddress.getByName("127.0.0.1"));
        port = serverSocket.getLocalPort();
        running = true;

        executor.execute(() -> {
            while (running && serverSocket != null && !serverSocket.isClosed()) {
                try {
                    Socket client = serverSocket.accept();
                    client.setTcpNoDelay(true);
                    client.setSoTimeout(30000);
                    executor.execute(() -> handleClient(client));
                } catch (IOException ignored) {
                    if (!running) break;
                }
            }
        });
        return port;
    }

    public int getPort() {
        return port;
    }

    public synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
            serverSocket = null;
        }
        executor.shutdownNow();
    }

    private void handleClient(Socket socket) {
        HttpURLConnection upstream = null;
        try (Socket s = socket) {
            BufferedInputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();

            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.ISO_8859_1));
            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.isEmpty()) return;

            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.US);
            String fullPath = parts[1];

            Map<String, String> reqHeaders = new HashMap<>();
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                int colon = line.indexOf(':');
                if (colon > 0) {
                    reqHeaders.put(
                        line.substring(0, colon).trim().toLowerCase(Locale.US),
                        line.substring(colon + 1).trim()
                    );
                }
            }

            if ("OPTIONS".equals(method)) {
                sendSimpleResponse(out, 204, "No Content", "text/plain", new byte[0]);
                return;
            }

            int qIdx = fullPath.indexOf('?');
            String path = qIdx >= 0 ? fullPath.substring(0, qIdx) : fullPath;
            String query = qIdx >= 0 ? fullPath.substring(qIdx + 1) : "";

            if ("/api/health".equals(path)) {
                byte[] body = "{\"ok\":true,\"service\":\"Emsny-IpTv Android Proxy\"}".getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(out, 200, "OK", "application/json; charset=utf-8", body);
                return;
            }

            if (!"/api/stream".equals(path)) {
                sendSimpleResponse(out, 404, "Not Found", "text/plain", "Not Found".getBytes(StandardCharsets.UTF_8));
                return;
            }

            Map<String, String> params = parseQuery(query);
            String targetUrl = params.get("url");
            String ua = params.get("ua");
            if (ua == null || ua.trim().isEmpty()) ua = DEFAULT_UA;

            if (targetUrl == null || targetUrl.trim().isEmpty()) {
                sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Missing url".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String rangeHeader = reqHeaders.get("range");
            String initialUrl = resolveCachedRedirect(targetUrl.trim());
            UpstreamResult res = openWithRedirects(initialUrl, targetUrl.trim(), ua, rangeHeader, 0);
            upstream = res.conn;

            int status = upstream.getResponseCode();
            if ((status < 200 || status >= 300) && status != 206) {
                redirectCache.remove(targetUrl.trim());
                byte[] err = ("Upstream HTTP " + status).getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(out, status, "Upstream Error", "text/plain", err);
                return;
            }

            String contentType = upstream.getContentType();
            if (contentType == null) contentType = "application/octet-stream";
            String lowerUrl = res.finalUrl.toLowerCase(Locale.US);
            String lowerCt = contentType.toLowerCase(Locale.US);

            boolean isHlsManifest =
                lowerUrl.contains(".m3u8") ||
                lowerCt.contains("mpegurl") ||
                lowerCt.contains("x-mpegurl");

            if (isHlsManifest) {
                byte[] rawBytes = readAllBytes(upstream.getInputStream());
                String enc = upstream.getContentEncoding();
                if ((enc != null && enc.toLowerCase(Locale.US).contains("gzip")) ||
                    (rawBytes.length > 2 && rawBytes[0] == 0x1f && (rawBytes[1] & 0xff) == 0x8b)) {
                    try (GZIPInputStream gis = new GZIPInputStream(new ByteArrayInputStream(rawBytes))) {
                        rawBytes = readAllBytes(gis);
                    } catch (Throwable ignored) {
                    }
                }
                String playlist = new String(rawBytes, StandardCharsets.UTF_8);
                String rewritten = rewriteHlsPlaylist(playlist, res.finalUrl, ua);
                byte[] body = rewritten.getBytes(StandardCharsets.UTF_8);
                sendSimpleResponse(out, 200, "OK", "application/vnd.apple.mpegurl; charset=utf-8", body);
                return;
            }

            StringBuilder headers = new StringBuilder();
            headers.append("HTTP/1.1 ").append(status).append(status == 206 ? " Partial Content\r\n" : " OK\r\n");
            headers.append("Access-Control-Allow-Origin: *\r\n");
            headers.append("Access-Control-Allow-Headers: *\r\n");
            headers.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n");
            headers.append("Content-Type: ").append(contentType).append("\r\n");
            headers.append("Cache-Control: no-store\r\n");
            headers.append("X-Accel-Buffering: no\r\n");

            long contentLength = upstream.getContentLengthLong();
            if (contentLength >= 0) {
                headers.append("Content-Length: ").append(contentLength).append("\r\n");
            }
            String contentRange = upstream.getHeaderField("Content-Range");
            if (contentRange != null) {
                headers.append("Content-Range: ").append(contentRange).append("\r\n");
            }
            String acceptRanges = upstream.getHeaderField("Accept-Ranges");
            if (acceptRanges != null) {
                headers.append("Accept-Ranges: ").append(acceptRanges).append("\r\n");
            }
            headers.append("Connection: close\r\n\r\n");

            out.write(headers.toString().getBytes(StandardCharsets.ISO_8859_1));
            out.flush();

            if ("HEAD".equals(method)) {
                return;
            }

            try (InputStream upIn = upstream.getInputStream()) {
                byte[] buffer = new byte[65536];
                int n;
                while ((n = upIn.read(buffer)) != -1) {
                    out.write(buffer, 0, n);
                }
                out.flush();
            }
        } catch (Throwable ignored) {
            // Client disconnected (e.g. channel zap) or upstream timeout
        } finally {
            if (upstream != null) {
                try {
                    upstream.disconnect();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    private String resolveCachedRedirect(String origUrl) {
        CachedRedirect hit = redirectCache.get(origUrl);
        if (hit == null) return origUrl;
        if (hit.expiresAt > System.currentTimeMillis()) {
            return hit.target;
        }
        redirectCache.remove(origUrl);
        return origUrl;
    }

    private void putCachedRedirect(String origUrl, String finalUrl) {
        if (origUrl == null || finalUrl == null || origUrl.equals(finalUrl)) return;
        if (redirectCache.size() > 250) {
            redirectCache.clear();
        }
        redirectCache.put(origUrl, new CachedRedirect(finalUrl, System.currentTimeMillis() + REDIRECT_CACHE_TTL_MS));
    }

    private static class UpstreamResult {
        final HttpURLConnection conn;
        final String finalUrl;

        UpstreamResult(HttpURLConnection conn, String finalUrl) {
            this.conn = conn;
            this.finalUrl = finalUrl;
        }
    }

    private UpstreamResult openWithRedirects(String urlStr, String originalUrl, String ua, String range, int depth) throws IOException {
        if (depth > 6) {
            throw new IOException("Too many redirects");
        }
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        if (conn instanceof HttpsURLConnection && TRUST_ALL_SSL_FACTORY != null) {
            HttpsURLConnection https = (HttpsURLConnection) conn;
            https.setSSLSocketFactory(TRUST_ALL_SSL_FACTORY);
            https.setHostnameVerifier(TRUST_ALL_HOSTNAMES);
        }
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(9000);
        conn.setReadTimeout(16000);
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", ua);
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Encoding", "identity");
        if (range != null && !range.isEmpty()) {
            conn.setRequestProperty("Range", range);
        }

        int code = conn.getResponseCode();
        if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
            String location = conn.getHeaderField("Location");
            conn.disconnect();
            if (location != null && !location.isEmpty()) {
                URL next = new URL(url, location);
                return openWithRedirects(next.toString(), originalUrl, ua, range, depth + 1);
            }
        }
        if (depth > 0 && code >= 200 && code < 300) {
            putCachedRedirect(originalUrl, urlStr);
        }
        return new UpstreamResult(conn, urlStr);
    }

    private String rewriteHlsPlaylist(String content, String baseUrl, String ua) {
        URI baseUri;
        try {
            baseUri = URI.create(baseUrl);
        } catch (Throwable e) {
            return content;
        }

        String[] lines = content.split("\\r?\\n");
        StringBuilder sb = new StringBuilder(content.length() + 512);
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i];
            String trimmed = line.trim();
            if (trimmed.isEmpty()) {
                sb.append(line);
            } else if (trimmed.startsWith("#")) {
                Matcher m = URI_ATTR_PATTERN.matcher(line);
                StringBuffer replaced = new StringBuffer();
                while (m.find()) {
                    String origUri = m.group(1);
                    String proxied = toProxyUrl(baseUri, origUri, ua);
                    m.appendReplacement(replaced, Matcher.quoteReplacement("URI=\"" + proxied + "\""));
                }
                m.appendTail(replaced);
                sb.append(replaced);
            } else {
                sb.append(toProxyUrl(baseUri, trimmed, ua));
            }
            if (i < lines.length - 1) {
                sb.append('\n');
            }
        }
        return sb.toString();
    }

    private String toProxyUrl(URI baseUri, String target, String ua) {
        try {
            String resolved = baseUri.resolve(target).toString();
            String encUrl = URLEncoder.encode(resolved, "UTF-8");
            String encUa = URLEncoder.encode(ua, "UTF-8");
            return "http://127.0.0.1:" + port + "/api/stream?url=" + encUrl + "&ua=" + encUa;
        } catch (Throwable e) {
            return target;
        }
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        String[] pairs = query.split("&");
        for (String pair : pairs) {
            int eq = pair.indexOf('=');
            if (eq > 0) {
                try {
                    String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                    map.put(k, v);
                } catch (Throwable ignored) {
                }
            }
        }
        return map;
    }

    private static byte[] readAllBytes(InputStream is) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = is.read(buf)) != -1) {
            baos.write(buf, 0, n);
        }
        return baos.toByteArray();
    }

    private static void sendSimpleResponse(OutputStream out, int status, String reason, String contentType, byte[] body) throws IOException {
        String headers =
            "HTTP/1.1 " + status + " " + reason + "\r\n" +
            "Access-Control-Allow-Origin: *\r\n" +
            "Access-Control-Allow-Headers: *\r\n" +
            "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n" +
            "Content-Type: " + contentType + "\r\n" +
            "Content-Length: " + body.length + "\r\n" +
            "Cache-Control: no-store\r\n" +
            "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.ISO_8859_1));
        if (body.length > 0) {
            out.write(body);
        }
        out.flush();
    }
}
