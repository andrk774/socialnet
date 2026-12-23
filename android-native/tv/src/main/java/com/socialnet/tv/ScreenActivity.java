package com.socialnet.tv;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.*;

public final class ScreenActivity extends Activity {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final ExecutorService textRequests = Executors.newSingleThreadExecutor();
    private String screen = "", state = "idle";
    private boolean accepting, linked, playing;
    private long epoch, applied, lastContact;
    private volatile long load;
    private int index, offset;
    private JSONArray queue = new JSONArray(), cues = new JSONArray();
    private TextView title, guide, digits, status, words;
    private LinearLayout controls;
    private FrameLayout stage;
    private VideoView media;
    private Button accept, reset, toggle, prev, next;

    private int dp(int size) { return Math.round(size * getResources().getDisplayMetrics().density); }

    private TextView label(LinearLayout parent, int sp, int color) {
        TextView v = new TextView(this);
        v.setGravity(Gravity.CENTER);
        v.setTextSize(sp);
        v.setTextColor(color);
        v.setSingleLine(true);
        v.setEllipsize(android.text.TextUtils.TruncateAt.END);
        parent.addView(v,new LinearLayout.LayoutParams(-1,-2));
        return v;
    }

    private Button button(LinearLayout parent, String text, Runnable action) {
        Button b = new Button(this);
        b.setAllCaps(false);
        b.setText(text);
        b.setTextSize(15);
        b.setPadding(dp(16),0,dp(16),0);
        b.setTextColor(Color.WHITE);
        b.setOnClickListener(v -> action.run());
        b.setOnFocusChangeListener((v,on) -> paint(b,on));
        paint(b,false);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-2,dp(44));
        p.setMargins(dp(4),dp(4),dp(4),dp(4));
        parent.addView(b,p);
        return b;
    }

    private void paint(Button b, boolean on) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(22));
        bg.setColor(on ? 0xff8753ee : 0xff302746);
        if (on) bg.setStroke(dp(2),Color.WHITE);
        b.setBackground(bg);
    }

    private LinearLayout row(LinearLayout parent) {
        LinearLayout line = new LinearLayout(this);
        line.setGravity(Gravity.CENTER);
        parent.addView(line,new LinearLayout.LayoutParams(-1,-2));
        return line;
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(38),dp(23),dp(38),dp(23));
        box.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xff241940,0xff0e0d1a,0xff161329}));
        label(box,15,0xffc9acff).setText(R.string.tv_brand);
        title = label(box,25,Color.WHITE);
        guide = label(box,17,0xffe1dbef);
        digits = label(box,56,0xffd4b4ff);
        digits.setLetterSpacing(0.14f);
        stage = new FrameLayout(this);
        box.addView(stage,new LinearLayout.LayoutParams(-1,0,1));
        words = label(box,23,Color.WHITE);
        status = label(box,14,0xffc9bddf);
        controls = row(box);
        prev = button(controls,"Назад",()-> select(index-1,0));
        button(controls,"−10 с",()-> seek(position()-10000));
        toggle = button(controls,"Пауза",()-> play(!playing));
        button(controls,"+10 с",()-> seek(position()+10000));
        next = button(controls,"Далее",()-> select(index+1,0));
        LinearLayout pair = row(box);
        reset = button(pair,"Новый код",()-> { if (linked) end("Подключение завершено"); else startPair(); });
        accept = button(pair,"Цифры совпадают",()-> { accepting=true; accept.setEnabled(false); });
        setContentView(box);
    }

    @Override protected void onStart() { super.onStart(); startPair(); }
    @Override protected void onStop() { end("Подключение завершено"); super.onStop(); }
    @Override protected void onDestroy() { network.shutdown(); textRequests.shutdownNow(); super.onDestroy(); }

    private void release() {
        load++;
        if (media != null) {
            media.stopPlayback();
            stage.removeAllViews();
            media = null;
        }
        stage.setVisibility(View.GONE);
        cues = new JSONArray();
        words.setText("");
        words.setVisibility(View.GONE);
    }

    private void end(String message) {
        epoch++;
        ui.removeCallbacksAndMessages(null);
        final String old = screen;
        screen = "";
        if (!old.isEmpty()) network.execute(() -> close(old));
        release();
        applied = offset = index = 0;
        linked = accepting = playing = false;
        queue = new JSONArray();
        state = "idle";
        title.setText(message);
        guide.setText("");
        status.setText("");
        digits.setText("");
        digits.setVisibility(View.GONE);
        controls.setVisibility(View.GONE);
        accept.setVisibility(View.GONE);
        reset.setText("Новый код");
        reset.setVisibility(View.VISIBLE);
        reset.requestFocus();
    }

    private static void close(String key) {
        try { ScreenApi.post("pulse",new JSONObject().put("screen",key).put("action","close")); }
        catch (Exception ignored) { /* The server also expires abandoned screens. */ }
    }

    private void startPair() {
        end("Получаем код…");
        reset.setVisibility(View.GONE);
        final long id = epoch;
        network.execute(() -> {
            try {
                JSONObject data = ScreenApi.post("open",new JSONObject());
                String key = data.getString("screen"), pin = data.getString("code");
                if (!pin.matches("[0-9]{6}") || key.isEmpty()) throw new JSONException("Invalid code");
                ui.post(() -> {
                    if (id != epoch) {
                        if (!network.isShutdown()) network.execute(() -> close(key));
                        return;
                    }
                    screen = key;
                    lastContact = SystemClock.elapsedRealtime();
                    title.setText("Музыка и видео на большом экране");
                    guide.setText("На телефоне нажмите «Передать на ТВ» и введите код");
                    digits.setText(pin);
                    digits.setVisibility(View.VISIBLE);
                    reset.setVisibility(View.VISIBLE);
                    reset.requestFocus();
                    pulse();
                });
            } catch (Exception error) {
                ui.post(() -> { if (id==epoch) end("Не удалось получить код. Проверьте сеть."); });
            }
        });
    }

    // One request at a time. A late reply cannot affect a replacement session.
    private void pulse() {
        final long id = epoch;
        JSONObject request = new JSONObject();
        try {
            request.put("screen",screen).put("state",state).put("index",index)
                .put("applied",applied).put("action",accepting ? "accept" : "")
                .put("position",position()).put("duration",duration());
        } catch (JSONException invalid) { end("Проверьте подключение"); return; }
        network.execute(() -> {
            try {
                JSONObject reply = ScreenApi.post("pulse",request);
                ui.post(() -> {
                    if (id != epoch) return;
                    lastContact = SystemClock.elapsedRealtime();
                    status.setText("");
                    try { apply(reply); }
                    catch (JSONException | IllegalArgumentException e) { end("Неверная команда"); return; }
                    ui.postDelayed(this::pulse,accepting ? 350 : 980);
                });
            } catch (Exception e) {
                ui.post(() -> {
                    if (id!=epoch) return;
                    if (e instanceof ScreenApi.Expired || SystemClock.elapsedRealtime()-lastContact > 35000) {
                        end("Соединение завершено");
                    } else {
                        status.setText("Восстанавливаем соединение…");
                        ui.postDelayed(this::pulse,1600);
                    }
                });
            }
        });
    }

    private void apply(JSONObject reply) throws JSONException {
        if (!reply.getBoolean("confirmed")) {
            String challenge = reply.optString("challenge");
            if (linked) throw new JSONException("Pair expired");
            if (challenge.matches("[0-9]{4}") && accept.getVisibility()!=View.VISIBLE) {
                title.setText("Сверьте цифры на телефоне и телевизоре");
                guide.setText("Если цифры отличаются, получите новый код");
                digits.setText(challenge);
                accept.setEnabled(true);
                accept.setVisibility(View.VISIBLE);
            }
            return;
        }
        if (!linked) {
            linked = true;
            accepting = false;
            title.setText("Телефон подключён");
            guide.setText("Выберите трек или видео на телефоне");
            digits.setVisibility(View.GONE);
            digits.setText("");
            accept.setVisibility(View.GONE);
            reset.setText("Отключить");
            reset.requestFocus();
        }
        long revision = reply.getLong("revision");
        if (ScreenRules.canApply(linked,revision,applied)) {
            switch (reply.getString("action")) {
                case "load":
                    JSONArray list = reply.getJSONArray("items");
                    int start = reply.getInt("index"), ms = reply.getInt("position");
                    if (!ScreenRules.validLoad(list.length(),start,ms)) throw new IllegalArgumentException();
                    for (int i=0; i<list.length(); i++) ScreenRules.media(list.getJSONObject(i).getString("url"));
                    queue = list;
                    select(start,ms);
                    break;
                case "seek": seek(reply.getInt("position")); break;
                case "play": play(true); break;
                case "pause": play(false); break;
                case "previous": select(index-1,0); break;
                case "next": select(index+1,0); break;
                default: throw new IllegalArgumentException();
            }
            applied = revision;
        }
        if (media == null) return;
        status.setText("error".equals(state) ? "Файл недоступен. Нажмите «Повторить»" :
                "loading".equals(state) ? "Загрузка…" : clock(position())+"   /   "+clock(duration()));
    }

    private void select(int i, int start) {
        if (i<0 || i>=queue.length()) return;
        release();
        index = i;
        final long current = load;
        final JSONObject item = queue.optJSONObject(i);
        String path = item.optString("url");
        boolean audio = path.startsWith("/audio/");
        String artist = item.optString("artist");
        title.setText(item.optString("title"));
        guide.setText(artist.isEmpty()
                ? getString(R.string.queue_position, i+1, queue.length())
                : getString(R.string.artist_position, artist, i+1, queue.length()));
        controls.setVisibility(View.VISIBLE);
        prev.setEnabled(i>0);
        next.setEnabled(i+1<queue.length());
        prev.setAlpha(prev.isEnabled()?1f:0.45f);
        next.setAlpha(next.isEnabled()?1f:0.45f);
        toggle.requestFocus();
        toggle.setText("Пауза");
        offset = start;
        state = "loading";
        playing = true;
        stage.setVisibility(View.VISIBLE);
        media = new VideoView(this);
        media.setFocusable(false);
        stage.addView(media,new FrameLayout.LayoutParams(audio?1:-1,audio?1:-1,Gravity.CENTER));
        media.setOnPreparedListener(mp -> {
            if (load!=current) return;
            state = "paused";
            seek(offset);
            play(playing);
        });
        media.setOnCompletionListener(mp -> {
            if (load!=current) return;
            state = "ended";
            playing = false;
            toggle.setText("Сначала");
            select(index+1,0);
        });
        media.setOnErrorListener((mp,what,extra) -> {
            if (load==current) { playing=false; state="error"; toggle.setText("Повторить"); }
            return true;
        });
        media.setVideoPath(ScreenRules.media(path));
        if (audio) lyrics(screen,path,current);
    }

    private void lyrics(String key, String path, long current) {
        textRequests.execute(() -> {
            if (current!=load) return;
            try {
                JSONObject data=ScreenApi.post("lyrics",new JSONObject().put("screen",key).put("url",path));
                ui.post(() -> {
                    if (current!=load) return;
                    JSONArray synced = data.optJSONArray("cues");
                    if (synced==null || synced.length()==0) return;
                    for (int i = 0; i < synced.length(); i++) {
                        if (synced.optJSONObject(i) == null) return;
                    }
                    cues=synced;
                    words.setVisibility(View.VISIBLE);
                    showLine(current);
                });
            } catch (Exception ignored) { /* Optional lyrics must not stop playback. */ }
        });
    }

    private void showLine(long current) {
        if (current!=load) return;
        int left=0, right=cues.length(), ms=position();
        while(left<right){
            int mid=(left+right)/2;
            if (cues.optJSONObject(mid).optLong("ms")<=ms) left=mid+1;
            else right=mid;
        }
        words.setText(left==0?"":cues.optJSONObject(left-1).optString("line"));
        ui.postDelayed(()->showLine(current),250);
    }

    private static String clock(int ms) {
        return String.format(Locale.ROOT,"%d:%02d",ms/60000,(ms/1000)%60);
    }
    private int duration() { return media==null?0:ScreenRules.seek(media.getDuration(),0); }
    private int position() {
        if (media==null) return 0;
        return "loading".equals(state)?offset:ScreenRules.seek(media.getCurrentPosition(),duration());
    }
    private void seek(int target) {
        if (media==null || "error".equals(state)) return;
        offset = ScreenRules.seek(target,duration());
        if (!"loading".equals(state)) media.seekTo(offset);
    }
    private void play(boolean go) {
        if (media==null) return;
        if ("error".equals(state)) { if (go) select(index,0); return; }
        playing = go;
        toggle.setText(go?"Пауза":"Продолжить");
        if ("loading".equals(state)) return;
        if (go) {
            if ("ended".equals(state)) seek(0);
            media.start();
        } else media.pause();
        state = go?"playing":"paused";
    }

    @Override public boolean onKeyDown(int code, KeyEvent event) {
        if (media!=null) switch (code) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: play(!playing); return true;
            case KeyEvent.KEYCODE_MEDIA_PLAY: play(true); return true;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: play(false); return true;
            case KeyEvent.KEYCODE_MEDIA_NEXT: select(index+1,0); return true;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: select(index-1,0); return true;
        }
        return super.onKeyDown(code,event);
    }
}
