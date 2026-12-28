package app.menucalendar;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 웹 화면(assets)을 띄우고 사진 고르기, 공유 받기, 글자 인식, 알림, 캘린더 파일 저장을 맡는다. */
public class MainActivity extends Activity {
    private static final String HOST = "menu.invalid"; // 실제로 존재할 수 없는 주소. 앱 파일만 내준다.
    private static final int PICK = 1;
    private WebView web;
    private ValueCallback<Uri[]> picking;
    private final List<Uri> shared = new ArrayList<>();
    private int taken = 0;
    private TextRecognizer reader;
    private static long gone = -60_000; // 화면 쪽이 마지막으로 죽은 때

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
            /** 메모리가 모자라 화면 쪽이 죽어도 앱은 닫히지 않고 화면만 다시 연다. 식단은 저장돼 있다. */
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                long now = SystemClock.elapsedRealtime();
                boolean again = now - gone < 60_000;
                gone = now;
                if (again) { Toast.makeText(MainActivity.this, "화면을 열 수 없습니다. 휴대폰의 Android System WebView를 업데이트해 주세요.", Toast.LENGTH_LONG).show(); finish(); return true; }
                Toast.makeText(MainActivity.this, "화면을 다시 열었습니다. 읽던 사진은 다시 올려 주세요.", Toast.LENGTH_LONG).show();
                recreate();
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

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        super.onRequestPermissionsResult(code, p, r);
        web.evaluateJavascript("window.onAlarm&&onAlarm()", null);
    }

    @Override protected void onDestroy() {
        if (reader != null) reader.close();
        web.destroy();
        super.onDestroy();
    }

    /** 줄마다 {t:글, s:[[글자,왼쪽,위,오른쪽,아래],…]} */
    private static String lines(Text text) throws JSONException {
        JSONArray out = new JSONArray();
        for (Text.TextBlock b : text.getTextBlocks()) for (Text.Line l : b.getLines()) {
            JSONArray s = new JSONArray();
            for (Text.Element e : l.getElements()) for (Text.Symbol y : e.getSymbols()) {
                Rect q = y.getBoundingBox();
                if (q != null) s.put(new JSONArray().put(y.getText()).put(q.left).put(q.top).put(q.right).put(q.bottom));
            }
            out.put(new JSONObject().put("t", l.getText()).put("s", s));
        }
        return out.toString();
    }

    private class Bridge {
        /** PNG 한 장의 글자를 휴대폰 안에서 읽어 onOcr(id, 결과)로 돌려준다. 실패하면 null. */
        @JavascriptInterface public void ocr(int id, String png) {
            byte[] d = Base64.decode(png, Base64.DEFAULT);
            Bitmap b = BitmapFactory.decodeByteArray(d, 0, d.length);
            runOnUiThread(() -> {
                if (reader == null) reader = TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
                reader.process(InputImage.fromBitmap(b, 0)).addOnCompleteListener(t -> {
                    String r = "null";
                    try { if (t.isSuccessful()) r = lines(t.getResult()); } catch (JSONException ignored) { }
                    if (!isDestroyed()) web.evaluateJavascript("onOcr(" + id + "," + r + ")", null);
                });
            });
        }

        /** 날짜별 알림 내용 */
        @JavascriptInterface public void setNotices(String json) { Evening.prefs(MainActivity.this).edit().putString("days", json).apply(); }

        /** 저녁 알림 켜고 끄기. time은 "19:00" */
        @JavascriptInterface public void setAlarm(boolean on, String time) {
            Evening.prefs(MainActivity.this).edit().putBoolean("on", on).putString("time", time).apply();
            Evening.schedule(MainActivity.this);
            if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 2));
        }

        /** {on, time, allowed} */
        @JavascriptInterface public String getAlarm() throws JSONException {
            return new JSONObject().put("on", Evening.prefs(MainActivity.this).getBoolean("on", false)).put("time", Evening.prefs(MainActivity.this).getString("time", "19:00"))
                    .put("allowed", Evening.allowed(MainActivity.this)).toString();
        }

        /** 그 날짜의 알림을 지금 미리 띄운다 */
        @JavascriptInterface public boolean preview(String day) { return Evening.show(MainActivity.this, day); }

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
