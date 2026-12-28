package app.menucalendar;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.Build;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 전날 저녁에 다음 날 식단을 알린다. 그림은 식판을 그려 칸마다 음식 이름을 적는다. */
public class Evening extends BroadcastReceiver {
    private static final String ACTION = "app.menucalendar.EVENING", CHANNEL = "evening";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("evening", Context.MODE_PRIVATE); }
    static boolean allowed(Context c) { return c.getSystemService(NotificationManager.class).areNotificationsEnabled(); }

    /** 다음 알림 하나만 잡아 둔다. 울릴 때, 다시 켤 때, 시각이 바뀔 때마다 새로 잡는다. */
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, Evening.class).setAction(ACTION), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(p);
        if (!prefs(c).getBoolean("on", false)) return;
        ZonedDateTime now = ZonedDateTime.now(), at = LocalDate.now().atTime(LocalTime.parse(prefs(c).getString("time", "19:00"))).atZone(ZoneId.systemDefault());
        if (!at.isAfter(now)) at = at.plusDays(1);
        long t = at.toInstant().toEpochMilli();
        // 정확한 알람이 막힌 휴대폰에서는 늦더라도 울리게 한다
        if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, p);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, p);
    }

    @Override public void onReceive(Context c, Intent i) {
        if (ACTION.equals(i.getAction())) show(c, LocalDate.now().plusDays(1).toString());
        schedule(c);
    }

    /** 그날 식단이 없으면(주말, 공휴일) 알리지 않는다 */
    static boolean show(Context c, String day) {
        try {
            JSONObject n = new JSONObject(prefs(c).getString("days", "{}")).optJSONObject(day);
            if (n == null || !allowed(c)) return false;
            NotificationManager nm = c.getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "내일 식단", NotificationManager.IMPORTANCE_DEFAULT));
            String warn = n.optString("warn"), text = n.getString("text"), shortText = warn.isEmpty() ? text.replace('\n', ' ') : warn;
            Notification.Builder b = new Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.ic_notice).setContentTitle(n.getString("title")).setContentText(shortText)
                    .setColor(0xFFE0A010).setAutoCancel(true)
                    .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
            JSONObject t = n.optJSONObject("tray");
            if (t == null) b.setStyle(new Notification.BigTextStyle().bigText(warn.isEmpty() ? text : warn + "\n" + text));
            else b.setStyle(new Notification.BigPictureStyle().bigPicture(tray(t, warn)).setSummaryText(shortText));
            nm.notify(1, b.build());
            return true;
        } catch (JSONException e) { return false; }
    }

    // ---- 식판 그림 ----
    private static final int W = 1000, H = 500;

    static Bitmap tray(JSONObject t, String warn) throws JSONException {
        Bitmap b = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
        Canvas g = new Canvas(b);
        g.drawColor(0xFFFFC229);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(0xFFE3E6E9);
        g.drawRoundRect(new RectF(20, 16, W - 20, H - 16), 44, 44, p);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(5); p.setColor(0xFFB9C0C6);
        g.drawRoundRect(new RectF(20, 16, W - 20, H - 16), 44, 44, p);
        JSONArray side = t.getJSONArray("side"), rice = t.getJSONArray("rice"), soup = t.getJSONArray("soup");
        int n = Math.max(1, side.length());
        float x0 = 44, x1 = W - 44, gap = 16, w = (x1 - x0 - gap * (n - 1)) / n;
        for (int i = 0; i < side.length(); i++) cell(g, new RectF(x0 + i * (w + gap), 38, x0 + i * (w + gap) + w, 236), side.getJSONObject(i), 0xFFFFFFFF, 30);
        // 밥과 국. 둘 중 하나가 없으면 있는 쪽이 넓게 쓴다
        int m = rice.length() + soup.length();
        if (m > 0) {
            float v = (x1 - x0 - gap * (m - 1)) / m;
            for (int i = 0; i < m; i++) {
                boolean r = i < rice.length();
                cell(g, new RectF(x0 + i * (v + gap), 254, x0 + i * (v + gap) + v, H - 38), r ? rice.getJSONObject(i) : soup.getJSONObject(i - rice.length()), r ? 0xFFFFF5D6 : 0xFFFFE9C2, 90);
            }
        }
        return b;
    }

    private static void cell(Canvas g, RectF r, JSONObject f, int color, float round) throws JSONException {
        String lv = f.optString("r"), name = f.getString("n").replaceAll("([&*+])", "\u200B$1");
        boolean hit = "hit".equals(lv);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(hit ? 0xFFFFD9D0 : color);
        g.drawRoundRect(r, round, round, p);
        p.setStyle(Paint.Style.STROKE); p.setStrokeWidth(hit ? 7 : 3); p.setColor(hit ? 0xFFC9240F : 0xFFC9CED3);
        g.drawRoundRect(r, round, round, p);
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        tp.setColor(hit ? 0xFFA81B08 : 0xFF33200A);
        tp.setTypeface(Typeface.DEFAULT_BOLD);
        String s = hit ? "! " + name : lv.isEmpty() ? name : name + " ?";
        int w = (int) r.width() - 24;
        StaticLayout l;
        float size = 52;
        do { // 칸에 들어갈 때까지 줄인다
            tp.setTextSize(size);
            l = StaticLayout.Builder.obtain(s, 0, s.length(), tp, w).setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false).build();
            size -= 3;
        } while (size > 22 && (l.getHeight() > r.height() - 20 || l.getLineCount() > 3 || (size > 36 && l.getLineCount() > 1 && l.getLineEnd(l.getLineCount() - 1) - l.getLineStart(l.getLineCount() - 1) == 1)));
        g.save();
        g.translate(r.left + 12, r.centerY() - l.getHeight() / 2f);
        l.draw(g);
        g.restore();
    }
}
