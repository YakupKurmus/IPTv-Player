package com.emsny.iptv;

import android.app.UiModeManager;
import android.content.res.Configuration;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean isTelevision = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            // Keep screen awake during Live TV / VOD playback
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } catch (Throwable ignored) {
        }

        try {
            UiModeManager uiModeManager = (UiModeManager) getSystemService(UI_MODE_SERVICE);
            isTelevision = uiModeManager != null
                && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
        } catch (Throwable ignored) {
            isTelevision = false;
        }

        // Intercept hardware Back key (TV Remote / Android back) so Player, Kanalliste,
        // and Modals close cleanly before exiting the app.
        try {
            getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    try {
                        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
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

    @Override
    public void onStart() {
        super.onStart();
        configureWebViewForTv();
    }

    @Override
    public void onResume() {
        super.onResume();
        injectTvFlag();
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
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) return;
            WebSettings settings = webView.getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            if (isTelevision) {
                webView.setFocusable(true);
                webView.setFocusableInTouchMode(true);
                webView.requestFocus();
            }
            injectTvFlag();
        } catch (Throwable ignored) {
        }
    }

    private void injectTvFlag() {
        if (!isTelevision) return;
        try {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView == null) return;
            webView.postDelayed(() -> {
                try {
                    webView.evaluateJavascript(
                        "window.__emsnyIsAndroidTv = true; document.body && document.body.classList.add('tv-mode');",
                        null
                    );
                } catch (Throwable ignored) {
                }
            }, 400);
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
                    WebView webView = getBridge() != null ? getBridge().getWebView() : null;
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
