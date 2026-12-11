package com.emsny.iptv;

import android.annotation.SuppressLint;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private boolean isTelevision = false;
    private WebView fallbackWebView = null;
    private LocalStreamProxy localStreamProxy = null;
    private int streamProxyPort = 0;
    private NativeHardwarePlayer hardwarePlayer = null;

    private class AndroidBridgeApi {
        @JavascriptInterface
        public int getProxyPort() {
            return streamProxyPort;
        }

        @JavascriptInterface
        public boolean isAndroidTv() {
            return isTelevision;
        }

        @JavascriptInterface
        public boolean hasNativePlayer() {
            return hardwarePlayer != null;
        }

        @JavascriptInterface
        public void playNative(String url, String userAgent, boolean isLive, long startAtMs, boolean fillMode) {
            if (hardwarePlayer != null) {
                hardwarePlayer.play(getActiveWebView(), url, userAgent, isLive, startAtMs, fillMode);
            }
        }

        @JavascriptInterface
        public void stopNativePlayer() {
            if (hardwarePlayer != null) {
                hardwarePlayer.stop();
            }
        }

        @JavascriptInterface
        public void setNativePaused(boolean paused) {
            if (hardwarePlayer != null) {
                hardwarePlayer.setPaused(paused);
            }
        }

        @JavascriptInterface
        public void setNativeVolume(float volume) {
            if (hardwarePlayer != null) {
                hardwarePlayer.setVolume(volume);
            }
        }

        @JavascriptInterface
        public void seekNative(long positionMs) {
            if (hardwarePlayer != null) {
                hardwarePlayer.seekTo(positionMs);
            }
        }

        @JavascriptInterface
        public void configureNativePlayer(
            String bufferPreset,
            boolean tunneled,
            boolean preferSoftwareVideo,
            String aspectMode
        ) {
            if (hardwarePlayer != null) {
                hardwarePlayer.configurePlayback(bufferPreset, tunneled, preferSoftwareVideo, aspectMode);
            }
        }

        @JavascriptInterface
        public void setNativeFillMode(boolean fill) {
            if (hardwarePlayer != null) {
                hardwarePlayer.setFillMode(fill);
            }
        }

        @JavascriptInterface
        public void setNativeVideoRect(float leftFrac, float topFrac, float widthFrac, float heightFrac) {
            if (hardwarePlayer != null) {
                hardwarePlayer.setVideoRect(leftFrac, topFrac, widthFrac, heightFrac);
            }
        }

        @JavascriptInterface
        public void selectNativeAudioTrack(int trackIndex) {
            if (hardwarePlayer != null) {
                hardwarePlayer.selectAudioTrack(trackIndex);
            }
        }

        @JavascriptInterface
        public void openExternalPlayer(String url, String title) {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(Uri.parse(url), "video/*");
                    if (title != null && !title.isEmpty()) {
                        intent.putExtra("title", title);
                    }
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(Intent.createChooser(intent, "Mit Hardware-Player öffnen"));
                } catch (Throwable ignored) {
                }
            });
        }

        @JavascriptInterface
        public void downloadAndInstallApk(String apkUrl) {
            if (apkUrl == null || apkUrl.trim().isEmpty()) return;
            new Thread(() -> performInPlaceApkUpdate(apkUrl.trim())).start();
        }
    }

    private void emitUpdateEvent(String status, int percent, String message) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("status", status);
            obj.put("percent", percent);
            if (message != null) obj.put("message", message);
            WebView webView = getActiveWebView();
            if (webView == null) return;
            String quoted = JSONObject.quote(obj.toString());
            String js =
                "window.dispatchEvent(new CustomEvent('emsny-update-progress',{detail:JSON.parse(" +
                quoted +
                ")}));";
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            });
        } catch (Throwable ignored) {
        }
    }

    private void performInPlaceApkUpdate(String initialUrl) {
        HttpURLConnection conn = null;
        try {
            emitUpdateEvent("downloading", 2, "Update wird heruntergeladen…");
            String currentUrl = initialUrl;
            for (int depth = 0; depth < 8; depth++) {
                URL url = new URL(currentUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "Emsny-IpTv-Updater");
                int code = conn.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    conn = null;
                    if (loc == null || loc.isEmpty()) break;
                    currentUrl = new URL(url, loc).toString();
                } else {
                    break;
                }
            }

            if (conn == null) {
                emitUpdateEvent("error", 0, "Download-Link konnte nicht aufgelöst werden.");
                return;
            }
            int statusCode = conn.getResponseCode();
            if (statusCode < 200 || statusCode >= 300) {
                emitUpdateEvent("error", 0, "Download fehlgeschlagen (HTTP " + statusCode + ").");
                return;
            }

            long total = conn.getContentLengthLong();
            File apkFile = new File(getCacheDir(), "emsny-update.apk");
            if (apkFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
            }

            long downloaded = 0;
            int lastPct = 2;
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apkFile)) {
                byte[] buf = new byte[32768];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                    downloaded += n;
                    if (total > 0) {
                        int pct = (int) Math.min(99, (downloaded * 100L) / total);
                        if (pct >= lastPct + 4) {
                            lastPct = pct;
                            emitUpdateEvent("downloading", pct, "Lade Update (" + pct + "%)…");
                        }
                    }
                }
                out.flush();
            }

            if (apkFile.length() < 100_000L) {
                emitUpdateEvent("error", 0, "Heruntergeladene APK-Datei ist unvollständig.");
                return;
            }

            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                        emitUpdateEvent(
                            "permission",
                            100,
                            "Bitte einmalig 'Unbekannte Apps installieren' für Emsny-IpTv erlauben und danach erneut tippen."
                        );
                        Intent permIntent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())
                        );
                        permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(permIntent);
                        return;
                    }

                    Uri apkUri = FileProvider.getUriForFile(
                        MainActivity.this,
                        getPackageName() + ".fileprovider",
                        apkFile
                    );
                    Intent installIntent = new Intent(Intent.ACTION_VIEW);
                    installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    emitUpdateEvent("installing", 100, "Installationsdialog wird geöffnet…");
                    startActivity(installIntent);
                } catch (Throwable t) {
                    emitUpdateEvent("error", 0, "Installer konnte nicht gestartet werden: " + t.getMessage());
                }
            });
        } catch (Throwable t) {
            emitUpdateEvent("error", 0, "Update-Fehler: " + (t.getMessage() != null ? t.getMessage() : t.getClass().getSimpleName()));
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Throwable ignored) {
                }
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        try {
            UiModeManager uiModeManager = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            isTelevision = uiModeManager != null
                && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        } catch (Throwable ignored) {
            isTelevision = false;
        }

        try {
            localStreamProxy = new LocalStreamProxy();
            streamProxyPort = localStreamProxy.start();
        } catch (Throwable ignored) {
            streamProxyPort = 0;
        }

        try {
            hardwarePlayer = new NativeHardwarePlayer(this, this::dispatchNativePlayerEvent);
        } catch (Throwable ignored) {
            hardwarePlayer = null;
        }

        super.onCreate(savedInstanceState);

        try {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } catch (Throwable ignored) {
        }

        try {
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    try {
                        WebView webView = getActiveWebView();
                        if (webView == null) {
                            moveTaskToBack(true);
                            return;
                        }
                        webView.evaluateJavascript(
                            "(function(){ return (window.__emsnyHandleBack && window.__emsnyHandleBack()) ? '1' : '0'; })()",
                            value -> {
                                if (!"\"1\"".equals(value) && !"1".equals(value)) {
                                    moveTaskToBack(true);
                                }
                            }
                        );
                    } catch (Throwable ignored) {
                        moveTaskToBack(true);
                    }
                }
            });
        } catch (Throwable ignored) {
        }
    }

    private void dispatchNativePlayerEvent(String jsonPayload) {
        try {
            WebView webView = getActiveWebView();
            if (webView == null) return;
            String quoted = JSONObject.quote(jsonPayload);
            String js =
                "window.dispatchEvent(new CustomEvent('emsny-native-player',{detail:JSON.parse(" +
                quoted +
                ")}));";
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            });
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void load() {
        try {
            super.load();
            attachAndroidInterface(getBridge() != null ? getBridge().getWebView() : null);
        } catch (Throwable bridgeError) {
            bootDirectFallbackWebView(bridgeError);
        }
    }

    @SuppressLint("JavascriptInterface")
    private void attachAndroidInterface(WebView webView) {
        if (webView == null) return;
        try {
            webView.addJavascriptInterface(new AndroidBridgeApi(), "emsnyAndroid");
        } catch (Throwable ignored) {
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void bootDirectFallbackWebView(Throwable bridgeError) {
        try {
            WebView wv = new WebView(this);
            wv.setBackgroundColor(Color.parseColor("#121214"));
            WebSettings settings = wv.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setAllowFileAccess(true);
            settings.setAllowContentAccess(true);
            settings.setAllowFileAccessFromFileURLs(true);
            settings.setAllowUniversalAccessFromFileURLs(true);

            attachAndroidInterface(wv);

            final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .setHttpAllowed(true)
                .setDomain("localhost")
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

            wv.setWebChromeClient(new WebChromeClient());
            wv.setWebViewClient(new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    if (request != null && request.getUrl() != null) {
                        WebResourceResponse res = assetLoader.shouldInterceptRequest(request.getUrl());
                        if (res != null) return res;
                    }
                    return super.shouldInterceptRequest(view, request);
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    injectEnvGlobals();
                }
            });

            fallbackWebView = wv;
            setContentView(wv);
            wv.loadUrl("http://localhost/public/index.html");
        } catch (Throwable fallbackError) {
            showNativeDiagnosticScreen(bridgeError, fallbackError);
        }
    }

    private void showNativeDiagnosticScreen(Throwable primary, Throwable secondary) {
        try {
            ScrollView scroll = new ScrollView(this);
            scroll.setBackgroundColor(Color.parseColor("#121214"));
            TextView tv = new TextView(this);
            tv.setTextColor(Color.WHITE);
            tv.setTextSize(16f);
            tv.setPadding(64, 64, 64, 64);
            tv.setGravity(Gravity.START);
            StringBuilder sb = new StringBuilder();
            sb.append("Emsny-IpTv Startdiagnose\n\n");
            sb.append("Android WebView konnte nicht initialisiert werden.\n");
            sb.append("Bitte prüfe im Google Play Store, ob 'Android System WebView' aktiviert & aktuell ist.\n\n");
            if (primary != null) {
                sb.append("Bridge: ").append(primary.getClass().getSimpleName())
                  .append(": ").append(primary.getMessage()).append("\n");
            }
            if (secondary != null) {
                sb.append("Fallback: ").append(secondary.getClass().getSimpleName())
                  .append(": ").append(secondary.getMessage()).append("\n");
            }
            tv.setText(sb.toString());
            scroll.addView(tv);
            setContentView(scroll);
        } catch (Throwable ignored) {
        }
    }

    private WebView getActiveWebView() {
        if (fallbackWebView != null) return fallbackWebView;
        return getBridge() != null ? getBridge().getWebView() : null;
    }

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewForTv();
    }

    @Override
    public void onResume() {
        super.onResume();
        injectEnvGlobals();
    }

    @Override
    public void onStop() {
        if (hardwarePlayer != null) {
            hardwarePlayer.setPaused(true);
        }
        super.onStop();
    }

    @Override
    public void onDestroy() {
        if (hardwarePlayer != null) {
            hardwarePlayer.release();
            hardwarePlayer = null;
        }
        if (localStreamProxy != null) {
            localStreamProxy.stop();
            localStreamProxy = null;
        }
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && isTelevision) {
            enableImmersiveTvMode();
        }
    }

    private void enableImmersiveTvMode() {
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            if (controller != null) {
                controller.hide(WindowInsetsCompat.Type.systemBars());
                controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            }
        } catch (Throwable ignored) {
        }
    }

    private void configureWebViewForTv() {
        try {
            WebView webView = getActiveWebView();
            if (webView == null) return;
            attachAndroidInterface(webView);
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            if (isTelevision) {
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }
            injectEnvGlobals();
        } catch (Throwable ignored) {
        }
    }

    private void injectEnvGlobals() {
        try {
            WebView webView = getActiveWebView();
            if (webView == null) return;
            final String js =
                "window.__emsnyAndroidProxyPort = " + streamProxyPort + ";" +
                (isTelevision ? "window.__emsnyIsAndroidTv = true; document.body && document.body.classList.add('tv-mode');" : "");
            webView.post(() -> {
                try {
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            });
            webView.postDelayed(() -> {
                try {
                    webView.evaluateJavascript(js, null);
                } catch (Throwable ignored) {
                }
            }, 450);
        } catch (Throwable ignored) {
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        try {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                String mappedKey = null;
                int kc = event.getKeyCode();
                if (kc >= KeyEvent.KEYCODE_0 && kc <= KeyEvent.KEYCODE_9) {
                    mappedKey = "Digit" + (kc - KeyEvent.KEYCODE_0);
                } else {
                    switch (kc) {
                        case KeyEvent.KEYCODE_CHANNEL_UP:
                            mappedKey = "ChannelUp";
                            break;
                        case KeyEvent.KEYCODE_CHANNEL_DOWN:
                            mappedKey = "ChannelDown";
                            break;
                        case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                            mappedKey = "MediaPlayPause";
                            break;
                        case KeyEvent.KEYCODE_MEDIA_PLAY:
                            mappedKey = "MediaPlay";
                            break;
                        case KeyEvent.KEYCODE_MEDIA_PAUSE:
                            mappedKey = "MediaPause";
                            break;
                        case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                            mappedKey = "MediaFastForward";
                            break;
                        case KeyEvent.KEYCODE_MEDIA_REWIND:
                            mappedKey = "MediaRewind";
                            break;
                        case KeyEvent.KEYCODE_MENU:
                        case KeyEvent.KEYCODE_INFO:
                            mappedKey = "RemoteMenu";
                            break;
                        case KeyEvent.KEYCODE_GUIDE:
                        case KeyEvent.KEYCODE_TV:
                            mappedKey = "RemoteGuide";
                            break;
                        default:
                            break;
                    }
                }
                if (mappedKey != null) {
                    WebView webView = getActiveWebView();
                    if (webView != null) {
                        webView.evaluateJavascript(
                            "window.__emsnyRemoteKey && window.__emsnyRemoteKey('" + mappedKey + "');",
                            null
                        );
                        return true;
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return super.dispatchKeyEvent(event);
    }
}
