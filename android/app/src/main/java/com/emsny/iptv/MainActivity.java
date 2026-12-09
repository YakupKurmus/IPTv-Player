package com.emsny.iptv;

import android.annotation.SuppressLint;
import android.app.UiModeManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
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
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean isTelevision = false;
    private WebView fallbackWebView = null;
    private LocalStreamProxy localStreamProxy = null;
    private int streamProxyPort = 0;

    private class AndroidBridgeApi {
        @JavascriptInterface
        public int getProxyPort() {
            return streamProxyPort;
        }

        @JavascriptInterface
        public boolean isAndroidTv() {
            return isTelevision;
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Detect TV & start local stream proxy BEFORE super.onCreate so Bridge WebView gets it immediately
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

        super.onCreate(savedInstanceState);

        try {
            // Keep screen awake during Live TV / VOD playback
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } catch (Throwable ignored) {
        }

        // Intercept hardware Back key (TV Remote / Android back) so Player, Kanalliste,
        // and Modals close cleanly before exiting the app.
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

    /**
     * Protect Capacitor Bridge startup on Android TV / Fire TV / older WebViews.
     * If Capacitor Bridge throws, seamlessly fall back to a direct hardware-accelerated WebView.
     */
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
    public void onDestroy() {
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
                switch (event.getKeyCode()) {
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
                    default:
                        break;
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
