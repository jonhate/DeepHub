package com.ds.mobilechat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * 一次流式对话请求（阻塞式，必须跑在后台线程）。
 * 事件通过 Sink 回调成 JSONObject，由 Bridge 转发给 Web 层。
 */
final class ChatClient {

    interface Sink {
        void emit(JSONObject ev);
    }

    private static final int CONNECT_TIMEOUT = 20000;
    private static final int READ_TIMEOUT = 300000;

    private final String requestId;
    private final Sink sink;
    private volatile HttpURLConnection conn;
    private volatile boolean cancelled;

    ChatClient(String requestId, Sink sink) {
        this.requestId = requestId;
        this.sink = sink;
    }

    void abort() {
        cancelled = true;
        HttpURLConnection c = conn;
        if (c != null) {
            try {
                c.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    // ---------------- URL 组装 ----------------

    static String chatUrl(String baseUrl) {
        String b = trimSlash(baseUrl);
        if (b.endsWith("/chat/completions")) return b;
        return b + "/chat/completions";
    }

    static String modelsUrl(String baseUrl) {
        String b = trimSlash(baseUrl);
        if (b.endsWith("/chat/completions")) b = b.substring(0, b.length() - "/chat/completions".length());
        if (b.endsWith("/v1")) return b + "/models";
        return b + "/models";
    }

    private static String trimSlash(String s) {
        String v = s == null ? "" : s.trim();
        while (v.endsWith("/")) v = v.substring(0, v.length() - 1);
        return v;
    }

    // ---------------- 主流程 ----------------

    void run(String baseUrl, String apiKey, JSONObject payload) {
        long t0 = System.currentTimeMillis();
        long ttft = -1;
        String finishReason = "";
        JSONObject usage = null;
        String url = chatUrl(baseUrl);

        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            conn = c;
            if (cancelled) {
                emitAborted();
                return;
            }
            c.setRequestMethod("POST");
            c.setConnectTimeout(CONNECT_TIMEOUT);
            c.setReadTimeout(READ_TIMEOUT);
            c.setDoOutput(true);
            c.setUseCaches(false);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("Accept", "text/event-stream");
            c.setRequestProperty("Authorization", "Bearer " + apiKey);
            c.setRequestProperty("User-Agent", "DeepSeekMobile/1.0 (Android)");

            byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(body.length);
            OutputStream os = c.getOutputStream();
            os.write(body);
            os.flush();
            os.close();

            int code = c.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) {
                String err = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
                emitError(mapError(code, err));
                return;
            }

            emit(simple("start"));

            InputStream is = c.getInputStream();
            BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8), 8192);
            String line;
            while ((line = br.readLine()) != null) {
                if (cancelled) {
                    emitAborted();
                    return;
                }
                if (line.isEmpty()) continue;
                if (!line.startsWith("data:")) continue;
                String data = line.substring(5).trim();
                if (data.isEmpty()) continue;
                if ("[DONE]".equals(data)) break;

                JSONObject o;
                try {
                    o = new JSONObject(data);
                } catch (Exception parse) {
                    continue;
                }
                if (o.has("error") && !o.isNull("error")) {
                    emitError(mapError(code, data));
                    return;
                }
                if (o.has("usage") && !o.isNull("usage")) usage = o.optJSONObject("usage");

                JSONArray ch = o.optJSONArray("choices");
                if (ch == null || ch.length() == 0) continue;
                JSONObject choice = ch.optJSONObject(0);
                if (choice == null) continue;

                JSONObject delta = choice.optJSONObject("delta");
                if (delta != null) {
                    String rc = delta.optString("reasoning_content", "");
                    if (!rc.isEmpty()) {
                        if (ttft < 0) ttft = System.currentTimeMillis() - t0;
                        emitDelta("reasoning", rc);
                    }
                    String cc = delta.optString("content", "");
                    if (!cc.isEmpty()) {
                        if (ttft < 0) ttft = System.currentTimeMillis() - t0;
                        emitDelta("delta", cc);
                    }
                }
                String fin = choice.optString("finish_reason", "");
                if (!fin.isEmpty() && !"null".equals(fin)) finishReason = fin;
            }

            JSONObject done = simple("done");
            done.put("finishReason", finishReason.isEmpty() ? "stop" : finishReason);
            done.put("ttftMs", ttft < 0 ? 0 : ttft);
            done.put("elapsedMs", System.currentTimeMillis() - t0);
            done.put("usage", normalizeUsage(usage));
            emit(done);

        } catch (SocketTimeoutException e) {
            if (cancelled) emitAborted();
            else emitError(err("timeout", "请求超时（网络较慢或服务端无响应），请重试"));
        } catch (IOException e) {
            if (cancelled) emitAborted();
            else emitError(err("network", "网络请求失败：" + safeMsg(e) + "（检查网络或 Base URL）"));
        } catch (Exception e) {
            if (cancelled) emitAborted();
            else emitError(err("unknown", "客户端异常：" + safeMsg(e)));
        } finally {
            try {
                if (conn != null) conn.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    private JSONObject normalizeUsage(JSONObject u) {
        JSONObject r = new JSONObject();
        if (u == null) return r;
        try {
            r.put("promptTokens", u.optInt("prompt_tokens", 0));
            r.put("completionTokens", u.optInt("completion_tokens", 0));
            r.put("totalTokens", u.optInt("total_tokens", 0));
            r.put("cachedTokens", u.optInt("prompt_cache_hit_tokens", 0));
            r.put("reasoningTokens", u.optInt("completion_tokens_details", 0));
        } catch (Exception ignored) {
        }
        return r;
    }

    // ---------------- /models 连通性测试 ----------------

    static JSONObject test(String baseUrl, String apiKey, String model) {
        long t0 = System.currentTimeMillis();
        JSONObject out = new JSONObject();
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(modelsUrl(baseUrl)).openConnection();
            c.setRequestMethod("GET");
            c.setConnectTimeout(CONNECT_TIMEOUT);
            c.setReadTimeout(30000);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("Authorization", "Bearer " + apiKey);
            c.setRequestProperty("User-Agent", "DeepSeekMobile/1.0 (Android)");
            int code = c.getResponseCode();
            String body = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
            long ms = System.currentTimeMillis() - t0;
            out.put("latencyMs", ms);
            if (code == 200) {
                JSONArray ids = new JSONArray();
                try {
                    JSONArray data = new JSONObject(body).optJSONArray("data");
                    if (data != null) {
                        for (int i = 0; i < data.length(); i++) {
                            JSONObject m = data.optJSONObject(i);
                            if (m != null && m.has("id")) ids.put(m.optString("id"));
                        }
                    }
                } catch (Exception ignored) {
                }
                out.put("ok", true);
                out.put("models", ids);
                out.put("message", "连接成功 · 可用模型 " + ids.length() + " 个 · " + ms + "ms");
            } else {
                JSONObject e = mapError(code, body);
                out.put("ok", false);
                out.put("code", e.optString("code", String.valueOf(code)));
                out.put("message", e.optString("message", "HTTP " + code));
                out.put("models", new JSONArray());
            }
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("code", "network");
                out.put("message", "连接失败：" + safeMsg(e));
                out.put("latencyMs", System.currentTimeMillis() - t0);
            } catch (Exception ignored) {
            }
        } finally {
            if (c != null) c.disconnect();
        }
        return out;
    }

    // ---------------- 错误归类 ----------------

    static JSONObject mapError(int httpCode, String body) {
        String upstream = "";
        String upstreamType = "";
        try {
            JSONObject o = new JSONObject(body);
            JSONObject e = o.optJSONObject("error");
            if (e != null) {
                upstream = e.optString("message", "");
                upstreamType = e.optString("type", "");
            } else if (o.has("message")) {
                upstream = o.optString("message", "");
            }
        } catch (Exception ignored) {
        }
        String code;
        String msg;
        boolean retryable = false;
        switch (httpCode) {
            case 400:
                code = "400";
                msg = "请求格式错误" + suffix(upstream);
                break;
            case 401:
                code = "401";
                msg = "API Key 无效或已过期，请在设置里重新填写";
                break;
            case 402:
                code = "402";
                msg = "账户余额不足，请到 platform.deepseek.com 充值";
                break;
            case 422:
                code = "422";
                msg = "请求参数有误" + suffix(upstream);
                break;
            case 429:
                code = "429";
                msg = "请求过于频繁（限流），请稍后重试" + suffix(upstream);
                retryable = true;
                break;
            case 500:
            case 502:
            case 503:
            case 504:
                code = "5xx";
                msg = "服务器繁忙或不可用（HTTP " + httpCode + "），请稍后重试";
                retryable = true;
                break;
            default:
                code = String.valueOf(httpCode);
                msg = "请求失败（HTTP " + httpCode + "）" + suffix(upstream);
                retryable = httpCode >= 500;
        }
        if (!upstream.isEmpty() && !"insufficient_quota".equals(upstreamType)) {
            if (code.equals("422") || code.equals("400") || code.equals("429")) {
                // 已带上游信息
            }
        }
        return err(code, msg, retryable);
    }

    private static String suffix(String upstream) {
        if (upstream == null || upstream.isEmpty()) return "";
        String s = upstream.trim();
        if (s.length() > 220) s = s.substring(0, 220) + "…";
        return "：" + s;
    }

    private static JSONObject err(String code, String message) {
        return err(code, message, false);
    }

    private static JSONObject err(String code, String message, boolean retryable) {
        JSONObject o = new JSONObject();
        try {
            o.put("type", "error");
            o.put("code", code);
            o.put("message", message);
            o.put("retryable", retryable);
        } catch (Exception ignored) {
        }
        return o;
    }

    private static String safeMsg(Throwable e) {
        String m = e.getMessage();
        if (m == null) m = e.getClass().getSimpleName();
        return m.length() > 160 ? m.substring(0, 160) : m;
    }

    private static String readAll(InputStream is) {
        if (is == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        try {
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
        } catch (Exception ignored) {
        } finally {
            try {
                is.close();
            } catch (Exception ignored) {
            }
        }
        String s = new String(bos.toByteArray(), StandardCharsets.UTF_8);
        return s.length() > 4000 ? s.substring(0, 4000) : s;
    }

    // ---------------- 事件构造 ----------------

    private JSONObject simple(String type) {
        JSONObject o = new JSONObject();
        try {
            o.put("type", type);
            o.put("requestId", requestId);
        } catch (Exception ignored) {
        }
        return o;
    }

    private void emitDelta(String kind, String text) {
        JSONObject o = simple(kind);
        try {
            o.put("content", text);
        } catch (Exception ignored) {
        }
        emit(o);
    }

    private void emitError(JSONObject e) {
        try {
            e.put("requestId", requestId);
        } catch (Exception ignored) {
        }
        emit(e);
    }

    private void emitAborted() {
        emit(simple("aborted"));
    }

    private void emit(JSONObject o) {
        if (sink != null) sink.emit(o);
    }
}
