package com.shadowrun.shadowbetting;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.*;
import java.io.*;
import java.util.*;

/** Shadow Betting on its own: the standalone minigame site (tools/build_shadow_betting.py) inside a WebView.
    Everything is served from the APK under one HTTPS origin; the network is only used to look for and download updates.
    A separate app from the game (its own package and save). */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    private static boolean bundled(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        UpdateCleanupReceiver.clearInstalled(this);
        WebView.setWebContentsDebuggingEnabled(false);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0B0D12);
        setContentView(web);
        immersive();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false); s.setAllowUniversalAccessFromFileURLs(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false); s.setSupportMultipleWindows(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            // Links out of the game (Discord, the GitHub download) open in the browser, never in this WebView.
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                Uri u = r.getUrl();if (r.isForMainFrame() && bundled(u)) return false;
                if ("https".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                Uri uri = r.getUrl(); String path = uri.getPath();
                try {
                    // Other https sites (the cloud save Worker, GitHub's update check, the game's online services) load
                    // normally, as in the game's own app; everything else is served from the APK.
                    if (!HOST.equals(uri.getHost()) && "https".equals(uri.getScheme())) return null;
                    if (!bundled(uri) || path == null || path.contains("..") || path.contains("\\")) throw new IOException("Blocked");
                    path = path.substring(1); if (path.isEmpty()) path = "index.html";
                    String ext = path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if (ext.equals("js") || ext.equals("mjs")) mime = "text/javascript";
                    if (ext.equals("json")) mime = "application/json";
                    if (ext.equals("wasm")) mime = "application/wasm";// Python (Pyodide) since v1.1: the game's app runs Shadow Betting
                    if (ext.equals("ttf")) mime = "font/ttf";
                    if (ext.equals("m4a")) mime = "audio/mp4";
                    if (mime == null) mime = "application/octet-stream";
                    Map<String, String> headers = new HashMap<>();
                    headers.put("X-Content-Type-Options", "nosniff");
                    headers.put("Access-Control-Allow-Origin", "https://" + HOST);
                    return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, getAssets().open("site/" + path));
                } catch (IOException e) { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0])); }
            }
        });
        web.addJavascriptInterface(new Bridge(), "ShadowBettingApp");
        web.loadUrl("https://" + HOST + "/index.html");
    }

    /** For the page: updates come from the "shadow-betting" GitHub release, as the game's app updates from its releases. */
    private final class Bridge {
        @JavascriptInterface public void openUpdate() { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, UpdateActivity.class))); }
        @JavascriptInterface public void openLink(String url) { runOnUiThread(() -> { try { Uri u = Uri.parse(url); if ("https".equals(u.getScheme())) startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {} }); }
    }
    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) immersive(); }
    // In the background the page is hidden (music stops, the game saves) and its timers pause.
    // The game's sounds pause and resume with the app too (window.suspendAudio / resumeAudio, as in the game's own app).
    @Override protected void onPause() { if (web != null) { web.evaluateJavascript("window.suspendAudio && window.suspendAudio()", null); web.onPause(); web.pauseTimers(); } super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) { web.resumeTimers(); web.onResume(); web.evaluateJavascript("window.resumeAudio && window.resumeAudio()", null); } }
    /** Back closes an open window (settings, stats, shop tip); with none open it leaves the app. */
    @Override public void onBackPressed() {
        // Since v1.1 the game's app runs Shadow Betting: in a Destiny Duel or Free Duels, Back is the game's own (duel options).
        web.evaluateJavascript("(()=>{const s=window.shadowTest&&window.shadowTest.screen&&window.shadowTest.screen();if(s&&s!=='duel-bets'&&window.androidBack){window.androidBack();return 'stay'}const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){d.close();return 'stay'}return 'exit'})()", value -> { if ("\"exit\"".equals(value)) finish(); });
    }
    @Override protected void onDestroy() { if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
