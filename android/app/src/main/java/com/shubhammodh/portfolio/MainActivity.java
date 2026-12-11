package com.shubhammodh.portfolio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The 3D room of shubham-modh.vercel.app, full screen. Pages of the site stay in the app;
 * mail, LinkedIn, GitHub and other sites open in their own apps.
 */
public class MainActivity extends Activity {
    private static final String HOST = "shubham-modh.vercel.app";
    private static final String START = "https://" + HOST + "/room/";
    private WebView web;
    private long pausedAt = 0;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#1B1922"));
        setContentView(web);
        goFullScreen();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);          // the room is a three.js scene
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setBuiltInZoomControls(false);       // the room handles pinch itself
        s.setSupportZoom(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " ShubhamModhApp/1.2");
        s.setCacheMode(WebSettings.LOAD_DEFAULT);   // the site sends max-age=0, must-revalidate: always checks for a newer version

        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (HOST.equals(u.getHost()) && !u.getPath().endsWith(".pdf")) return false;   // the site itself stays here
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) { }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (!req.isForMainFrame()) return;
                view.loadDataWithBaseURL(null,
                    "<html><body style='margin:0;height:100vh;display:grid;place-items:center;background:#1B1922;color:#f5ede6;font-family:sans-serif;text-align:center'>"
                    + "<div><p style='font-size:18px;font-weight:600'>No internet connection</p>"
                    + "<p style='opacity:.7'>The room loads from the web. Connect and try again.</p>"
                    + "<a href='" + START + "' style='display:inline-block;margin-top:14px;padding:10px 18px;border-radius:999px;background:#fcd34d;color:#000;font-weight:700;text-decoration:none'>Try again</a></div></body></html>",
                    "text/html", "utf-8", null);
            }
        });

        if (state != null) web.restoreState(state); else web.loadUrl(START);
        checkForUpdate();
    }

    /* The room itself always comes live from the site. For a new version of this app, the site publishes
       /app/version.json; when its versionCode is newer, offer the new APK (Android then asks to install it). */
    private void checkForUpdate() {
        new Thread(() -> {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://" + HOST + "/app/version.json?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(6000); c.setReadTimeout(6000); c.setUseCaches(false);
                StringBuilder b = new StringBuilder();
                try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()))) { String l; while ((l = r.readLine()) != null) b.append(l); }
                JSONObject j = new JSONObject(b.toString());
                int latest = j.getInt("versionCode");
                int mine = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
                if (latest <= mine) return;
                String url = j.optString("url", "https://" + HOST + "/app/ShubhamModh-Room.apk");
                String notes = j.optString("notes", "");
                String name = j.optString("versionName", "");
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Update available" + (name.isEmpty() ? "" : " (" + name + ")"))
                        .setMessage(notes.isEmpty() ? "A new version of the app is ready." : notes)
                        .setPositiveButton("Update", (d, w) -> {
                            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (ActivityNotFoundException ignored) { }
                        })
                        .setNegativeButton("Later", null)
                        .show();
                });
            } catch (Exception ignored) {
                // offline or no version file: just carry on
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private void goFullScreen() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) goFullScreen();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); pausedAt = System.currentTimeMillis(); }

    @Override
    protected void onResume() {
        super.onResume(); web.onResume();
        // back after more than a minute: load the room again, so changes published to the site show up
        if (pausedAt > 0 && System.currentTimeMillis() - pausedAt > 60_000) { web.clearCache(false); web.reload(); checkForUpdate(); }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
