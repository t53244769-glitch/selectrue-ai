package app.menucalendar;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/** 웹 화면(assets)을 띄우고 사진 고르기, 공유 받기, 캘린더 파일 저장만 맡는다. */
public class MainActivity extends Activity {
    private static final String HOST = "menu.invalid"; // 실제로 존재할 수 없는 주소. 앱 파일만 내준다.
    private static final int PICK = 1;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private final List<Uri> shared = new ArrayList<>();
    private int taken = 0;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return HOST.equals(r.getUrl().getHost()) ? serve(r.getUrl()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, PICK); } catch (Exception e) { picking = null; return false; }
                return true;
            }
        });
        if (state == null) take(getIntent());
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private WebResourceResponse serve(Uri u) {
        String p = u.getPath() == null ? "" : u.getPath().substring(1);
        try {
            if (p.startsWith("shared/")) {
                Uri f;
                synchronized (shared) { f = shared.get(Integer.parseInt(p.substring(7))); }
                return new WebResourceResponse(getContentResolver().getType(f), null, getContentResolver().openInputStream(f));
            }
            String mime = p.endsWith(".js") ? "text/javascript" : p.endsWith(".json") ? "application/json" : "text/html";
            return new WebResourceResponse(mime, "utf-8", getAssets().open(p));
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
        }
    }

    /** 다른 앱이 공유한 사진. content:// 만 받는다(file:// 로 앱 내부 파일을 읽게 하는 것을 막는다). */
    @SuppressWarnings("deprecation")
    private void take(Intent i) {
        if (i == null) return;
        List<Uri> in = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(i.getAction())) in.add(i.getParcelableExtra(Intent.EXTRA_STREAM));
        else if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) {
            ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (l != null) in.addAll(l);
        }
        synchronized (shared) { for (Uri u : in) if (u != null && "content".equals(u.getScheme())) shared.add(u); }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        take(i);
        web.evaluateJavascript("window.onShared&&onShared()", null);
    }

    @Override protected void onActivityResult(int code, int result, Intent d) {
        super.onActivityResult(code, result, d);
        if (code != PICK || picking == null) return;
        List<Uri> out = new ArrayList<>();
        if (result == RESULT_OK && d != null) {
            ClipData c = d.getClipData();
            if (c != null) for (int k = 0; k < c.getItemCount(); k++) out.add(c.getItemAt(k).getUri());
            else if (d.getData() != null) out.add(d.getData());
        }
        picking.onReceiveValue(out.toArray(new Uri[0]));
        picking = null;
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');d&&d.close();return !!d})()",
                closed -> { if (!"true".equals(closed)) moveTaskToBack(true); });
    }

    private class Bridge {
        /** 아직 넘기지 않은 공유 사진의 [시작, 끝) 번호 */
        @JavascriptInterface public String takeShared() {
            synchronized (shared) { String r = "[" + taken + "," + shared.size() + "]"; taken = shared.size(); return r; }
        }

        /** 다운로드 폴더에 저장하고 캘린더 앱으로 연다. "opened" / "saved" / "" */
        @JavascriptInterface public String saveIcs(String name, String data) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            v.put(MediaStore.MediaColumns.MIME_TYPE, "text/calendar");
            Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (u == null) return "";
            try (OutputStream o = getContentResolver().openOutputStream(u)) {
                o.write(data.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | NullPointerException e) { return ""; }
            try {
                startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(u, "text/calendar").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                return "opened";
            } catch (Exception e) { return "saved"; }
        }
    }
}
