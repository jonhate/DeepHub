package com.ds.mobilechat;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * Web 层与原生层的唯一桥。方法名与 docs/BRIDGE.md 一一对应。
 */
final class Bridge {

    private static final Pattern KEY_RE = Pattern.compile("[A-Za-z0-9_.\\-]{1,64}");
    private static final long MAX_VALUE_BYTES = 8L * 1024 * 1024;

    private final MainActivity act;
    private final Settings settings;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = Executors.newFixedThreadPool(4);
    private final Map<String, ChatClient> running = new ConcurrentHashMap<>();
    private WebView web;

    Bridge(MainActivity act, WebView web) {
        this.act = act;
        this.web = web;
        this.settings = act.settings();
    }

    void attach(WebView w) {
        this.web = w;
    }

    // ---------------- 事件出口 ----------------

    void emitToJs(JSONObject ev) {
        final String json = ev.toString();
        main.post(new Runnable() {
            @Override
            public void run() {
                WebView w = web;
                if (w == null) return;
                try {
                    w.evaluateJavascript("window.__nativeEvent&&window.__nativeEvent("
                            + JSONObject.quote(json) + ")", null);
                } catch (Exception ignored) {
                }
            }
        });
    }

    void onPageReady() {
        JSONObject o = new JSONObject();
        try {
            o.put("type", "ready");
        } catch (Exception ignored) {
        }
        emitToJs(o);
    }

    // ---------------- 设置 ----------------

    @JavascriptInterface
    public String settings() {
        return settings.toJson().toString();
    }

    @JavascriptInterface
    public String saveSettings(String json) {
        try {
            settings.applyJson(new JSONObject(json == null ? "{}" : json));
            return ok();
        } catch (Exception e) {
            return fail("设置保存失败：" + e.getMessage());
        }
    }

    @JavascriptInterface
    public String testConnection(final String requestId, String json) {
        String apiKey = settings.apiKey();
        String baseUrl = settings.baseUrl();
        String model = settings.model();
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            if (o.has("apiKey") && !o.optString("apiKey", "").isEmpty()) {
                apiKey = o.optString("apiKey", apiKey);
                settings.setApiKey(apiKey);
            }
            if (o.has("baseUrl") && !o.optString("baseUrl", "").isEmpty()) baseUrl = o.optString("baseUrl");
            if (o.has("model") && !o.optString("model", "").isEmpty()) model = o.optString("model");
        } catch (Exception ignored) {
        }
        if (apiKey == null || apiKey.isEmpty()) {
            emitTestResult(requestId, false, "请先填写 API Key", 0, new JSONArray());
            return ok();
        }
        final String k = apiKey;
        final String b = baseUrl;
        final String m = model;
        pool.execute(new Runnable() {
            @Override
            public void run() {
                JSONObject r = ChatClient.test(b, k, m);
                emitTestResult(requestId,
                        r.optBoolean("ok", false),
                        r.optString("message", ""),
                        r.optLong("latencyMs", 0),
                        r.optJSONArray("models") == null ? new JSONArray() : r.optJSONArray("models"));
            }
        });
        return ok();
    }

    private void emitTestResult(String requestId, boolean ok, String message, long latencyMs, JSONArray models) {
        JSONObject o = new JSONObject();
        try {
            o.put("type", "testResult");
            o.put("requestId", requestId);
            o.put("ok", ok);
            o.put("message", message);
            o.put("latencyMs", latencyMs);
            o.put("models", models);
        } catch (Exception ignored) {
        }
        emitToJs(o);
    }

    // ---------------- 聊天 ----------------

    @JavascriptInterface
    public String sendChat(String json) {
        final ChatClient[] holder = new ChatClient[1];
        try {
            JSONObject req = new JSONObject(json);
            final String requestId = req.optString("requestId", "r-" + System.currentTimeMillis());
            String apiKey = settings.apiKey();
            if (apiKey == null || apiKey.isEmpty()) {
                JSONObject e = new JSONObject();
                e.put("type", "error");
                e.put("requestId", requestId);
                e.put("code", "401");
                e.put("message", "还没有配置 API Key，请在设置里填写");
                e.put("retryable", false);
                emitToJs(e);
                return ok();
            }

            JSONObject payload = new JSONObject();
            payload.put("model", req.optString("model", settings.model()));

            JSONArray messages = new JSONArray();
            String sys = req.optString("systemPrompt", settings.systemPrompt());
            if (sys != null && !sys.trim().isEmpty()) {
                JSONObject s = new JSONObject();
                s.put("role", "system");
                s.put("content", sys);
                messages.put(s);
            }
            JSONArray in = req.optJSONArray("messages");
            if (in != null) {
                for (int i = 0; i < in.length(); i++) {
                    JSONObject m = in.optJSONObject(i);
                    if (m == null) continue;
                    JSONObject o = new JSONObject();
                    o.put("role", m.optString("role", "user"));
                    o.put("content", m.optString("content", ""));
                    messages.put(o);
                }
            }
            payload.put("messages", messages);
            payload.put("stream", req.optBoolean("stream", settings.stream()));

            String model = payload.optString("model", "deepseek-chat");
            if (!"deepseek-reasoner".equals(model)) {
                payload.put("temperature", req.optDouble("temperature", settings.temperature()));
            }
            if (payload.optBoolean("stream", true)) {
                JSONObject so = new JSONObject();
                so.put("include_usage", true);
                payload.put("stream_options", so);
            }

            final ChatClient client = new ChatClient(requestId, new ChatClient.Sink() {
                @Override
                public void emit(org.json.JSONObject ev) {
                    emitToJs(ev);
                    if (ev.optString("type", "").matches("done|error|aborted")) {
                        running.remove(requestId);
                        act.setKeepScreenOn(false);
                    }
                }
            });
            holder[0] = client;
            running.put(requestId, client);
            act.setKeepScreenOn(true);

            final String baseUrl = settings.baseUrl();
            pool.execute(new Runnable() {
                @Override
                public void run() {
                    client.run(baseUrl, settings.apiKey(), payload);
                }
            });
            return ok();
        } catch (Exception e) {
            try {
                if (holder[0] != null) holder[0].abort();
            } catch (Exception ignored) {
            }
            return fail("发起请求失败：" + e.getMessage());
        }
    }

    @JavascriptInterface
    public String abortChat(String requestId) {
        ChatClient c = running.remove(requestId);
        if (c != null) c.abort();
        act.setKeepScreenOn(false);
        return ok();
    }

    // ---------------- KV 持久化 ----------------

    private File kvFile(String key) {
        if (key == null || !KEY_RE.matcher(key).matches()) return null;
        File dir = new File(act.getFilesDir(), "kv");
        if (!dir.exists() && !dir.mkdirs()) return null;
        return new File(dir, key + ".json");
    }

    @JavascriptInterface
    public String storeGet(String key) {
        File f = kvFile(key);
        JSONObject o = new JSONObject();
        if (f == null || !f.exists()) {
            try {
                o.put("value", JSONObject.NULL);
            } catch (Exception ignored) {
            }
            return o.toString();
        }
        try {
            FileInputStream in = new FileInputStream(f);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            in.close();
            o.put("value", new String(bos.toByteArray(), StandardCharsets.UTF_8));
        } catch (Exception e) {
            try {
                o.put("value", JSONObject.NULL);
            } catch (Exception ignored) {
            }
        }
        return o.toString();
    }

    @JavascriptInterface
    public String storePut(String key, String value) {
        File f = kvFile(key);
        if (f == null) return fail("非法的 key");
        try {
            byte[] data = (value == null ? "" : value).getBytes(StandardCharsets.UTF_8);
            if (data.length > MAX_VALUE_BYTES) return fail("数据过大（>8MB），请清理历史会话");
            FileOutputStream out = new FileOutputStream(f);
            out.write(data);
            out.flush();
            out.close();
            JSONObject o = new JSONObject();
            o.put("ok", true);
            o.put("bytes", data.length);
            return o.toString();
        } catch (Exception e) {
            return fail("写入失败：" + e.getMessage());
        }
    }

    // ---------------- 系统能力 ----------------

    @JavascriptInterface
    public String copyText(String text) {
        try {
            ClipboardManager cm = (ClipboardManager) act.getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("deepseek", text == null ? "" : text));
            return ok();
        } catch (Exception e) {
            return fail("复制失败");
        }
    }

    @JavascriptInterface
    public String shareText(String text) {
        try {
            Intent i = new Intent(Intent.ACTION_SEND);
            i.setType("text/plain");
            i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
            Intent chooser = Intent.createChooser(i, "分享对话");
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(chooser);
            return ok();
        } catch (Exception e) {
            return fail("分享失败");
        }
    }

    @JavascriptInterface
    public String openExternal(String url) {
        try {
            Uri u = Uri.parse(url);
            String s = u.getScheme();
            if (!"http".equalsIgnoreCase(s) && !"https".equalsIgnoreCase(s)) return fail("只允许 http/https 链接");
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            return ok();
        } catch (Exception e) {
            return fail("无法打开链接");
        }
    }

    @JavascriptInterface
    public String setMode(String mode) {
        settings.setMode(mode);
        act.switchMode("web".equals(mode));
        return ok();
    }

    @JavascriptInterface
    public String getMode() {
        JSONObject o = new JSONObject();
        try {
            o.put("mode", settings.mode());
        } catch (Exception ignored) {
        }
        return o.toString();
    }

    @JavascriptInterface
    public String reloadWeb() {
        act.reloadOfficial();
        return ok();
    }

    @JavascriptInterface
    public String clearWebCache() {
        act.clearWebCache();
        return ok();
    }

    @JavascriptInterface
    public String setSystemBars(String json) {
        try {
            JSONObject o = new JSONObject(json == null ? "{}" : json);
            act.setSystemBars(o.optBoolean("dark", true), o.optString("color", "#1A1A1A"));
            return ok();
        } catch (Exception e) {
            return fail("设置失败");
        }
    }

    @JavascriptInterface
    public String toast(String msg) {
        act.toast(msg);
        return ok();
    }

    @JavascriptInterface
    public String vibrate(int ms) {
        try {
            Vibrator v = (Vibrator) act.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null) return ok();
            int d = Math.max(1, Math.min(60, ms));
            if (Build.VERSION.SDK_INT >= 26) {
                v.vibrate(VibrationEffect.createOneShot(d, VibrationEffect.DEFAULT_AMPLITUDE));
            } else {
                v.vibrate(d);
            }
            return ok();
        } catch (Exception e) {
            return ok();
        }
    }

    @JavascriptInterface
    public String deviceInfo() {
        JSONObject o = new JSONObject();
        try {
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("model", Build.MODEL);
            o.put("brand", Build.BRAND);
            o.put("appVersion", act.appVersion());
        } catch (Exception ignored) {
        }
        return o.toString();
    }

    @JavascriptInterface
    public String keepScreenOn(boolean on) {
        act.setKeepScreenOn(on);
        return ok();
    }

    @JavascriptInterface
    public void exitApp() {
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                act.finish();
            }
        });
    }

    // ---------------- 返回键协商 ----------------

    private volatile boolean backHandled = false;

    /** Web 层处理完返回键（例如关掉抽屉）后调用，阻止 Activity 退出。 */
    @JavascriptInterface
    public String notifyBackHandled() {
        backHandled = true;
        return ok();
    }

    boolean consumeBackHandled() {
        boolean v = backHandled;
        backHandled = false;
        return v;
    }

    /** 把 JS 侧读到的二进制（base64）落到公共下载目录，返回用户可读路径，失败返回空串。 */
    @JavascriptInterface
    public String saveBase64File(String name, String mime, String base64) {
        if (base64 == null || base64.isEmpty()) return "";
        try {
            byte[] data = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
            if (data.length == 0) return "";
            return act.saveToDownloads(name, mime, data);
        } catch (Throwable t) {
            return "";
        }
    }

    /** 由 Web 层主动请求弹出原生「填写 API Key」对话框。 */
    @JavascriptInterface
    public String requestKey() {
        main.post(new Runnable() {
            public void run() {
                act.showKeyDialog();
            }
        });
        return ok();
    }

    // ---------------- 工具 ----------------

    private static String ok() {
        return "{\"ok\":true}";
    }

    private static String fail(String msg) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            o.put("message", msg);
        } catch (Exception ignored) {
        }
        return o.toString();
    }
}
