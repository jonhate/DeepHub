package com.ds.mobilechat;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 设置与密钥存储。
 * API Key 用 AndroidKeyStore 的 AES/GCM 加密后落 SharedPreferences（keystore 不可用时降级为 base64 + plain: 前缀）。
 */
final class Settings {

    private static final String PREFS = "ds_settings";
    private static final String ALIAS = "ds_api_key_v1";
    private static final String K_APIKEY = "apiKey";

    private final SharedPreferences sp;

    Settings(Context ctx) {
        sp = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---------------- API KEY ----------------

    String apiKey() {
        String enc = sp.getString(K_APIKEY, null);
        if (enc == null || enc.isEmpty()) return "";
        if (enc.startsWith("plain:")) {
            try {
                return new String(Base64.decode(enc.substring(6), Base64.NO_WRAP), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }
        try {
            return decrypt(enc);
        } catch (Exception e) {
            return "";
        }
    }

    boolean hasKey() {
        return !apiKey().isEmpty();
    }

    String maskedKey() {
        String k = apiKey();
        if (k.isEmpty()) return "";
        if (k.length() <= 12) return k.substring(0, Math.min(3, k.length())) + "…";
        return k.substring(0, 7) + "…" + k.substring(k.length() - 4);
    }

    void setApiKey(String k) {
        if (k == null || k.trim().isEmpty()) {
            sp.edit().remove(K_APIKEY).apply();
            return;
        }
        String v = k.trim();
        try {
            sp.edit().putString(K_APIKEY, encrypt(v)).apply();
        } catch (Exception e) {
            sp.edit().putString(K_APIKEY,
                    "plain:" + Base64.encodeToString(v.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP)).apply();
        }
    }

    private SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            kg.init(new KeyGenParameterSpec.Builder(ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build());
            kg.generateKey();
        }
        return (SecretKey) ks.getKey(ALIAS, null);
    }

    private String encrypt(String plain) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = c.getIV();
        byte[] ct = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        return "v1:" + Base64.encodeToString(iv, Base64.NO_WRAP) + ":"
                + Base64.encodeToString(ct, Base64.NO_WRAP);
    }

    private String decrypt(String enc) throws Exception {
        String[] parts = enc.split(":");
        if (parts.length != 3 || !"v1".equals(parts[0])) throw new IllegalArgumentException("bad ciphertext");
        byte[] iv = Base64.decode(parts[1], Base64.NO_WRAP);
        byte[] ct = Base64.decode(parts[2], Base64.NO_WRAP);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
        return new String(c.doFinal(ct), StandardCharsets.UTF_8);
    }

    // ---------------- 其它设置 ----------------

    String baseUrl() {
        String v = sp.getString("baseUrl", "https://api.deepseek.com");
        if (v == null || v.trim().isEmpty()) return "https://api.deepseek.com";
        v = v.trim();
        while (v.endsWith("/")) v = v.substring(0, v.length() - 1);
        return v;
    }

    String model() {
        return sp.getString("model", "deepseek-chat");
    }

    float temperature() {
        return sp.getFloat("temperature", 1.0f);
    }

    String systemPrompt() {
        return sp.getString("systemPrompt", "");
    }

    /** 人设/系统提示词：非空时覆盖官方 demo 自带的 system 字段。 */
    String persona() {
        return sp.getString("persona", "");
    }

    boolean privacyAcked() {
        return sp.getBoolean("privacyAcked", false);
    }

    void setPrivacyAcked(boolean acked) {
        sp.edit().putBoolean("privacyAcked", acked).apply();
    }

    void setPersona(String text) {
        sp.edit().putString("persona", text == null ? "" : text).apply();
    }

    boolean stream() {
        return sp.getBoolean("stream", true);
    }

    String theme() {
        return sp.getString("theme", "system");
    }

    String mode() {
        return sp.getString("mode", "api");
    }

    boolean reasoningExpanded() {
        return sp.getBoolean("reasoningExpanded", true);
    }

    float fontScale() {
        return sp.getFloat("fontScale", 1.0f);
    }

    void setMode(String m) {
        sp.edit().putString("mode", "web".equals(m) ? "web" : "api").apply();
    }

    /** 设置 JSON，Web 层读它渲染设置面板。 */
    JSONObject toJson() {
        JSONObject o = new JSONObject();
        try {
            o.put("hasKey", hasKey());
            o.put("keyMasked", maskedKey());
            o.put("baseUrl", baseUrl());
            o.put("model", model());
            o.put("temperature", (double) temperature());
            o.put("systemPrompt", systemPrompt());
            o.put("stream", stream());
            o.put("theme", theme());
            o.put("mode", mode());
            o.put("reasoningExpanded", reasoningExpanded());
            o.put("fontScale", (double) fontScale());
        } catch (Exception ignored) {
        }
        return o;
    }

    /** 接受 Web 层回传的部分字段；apiKey 空串=不改，__CLEAR__=清除。 */
    void applyJson(JSONObject o) {
        if (o == null) return;
        SharedPreferences.Editor e = sp.edit();
        if (o.has("apiKey")) {
            String k = o.optString("apiKey", "");
            if ("__CLEAR__".equals(k)) {
                setApiKey(null);
            } else if (!k.isEmpty()) {
                setApiKey(k);
            }
        }
        if (o.has("baseUrl")) e.putString("baseUrl", o.optString("baseUrl", "https://api.deepseek.com"));
        if (o.has("model")) e.putString("model", o.optString("model", "deepseek-chat"));
        if (o.has("temperature")) e.putFloat("temperature", (float) o.optDouble("temperature", 1.0));
        if (o.has("systemPrompt")) e.putString("systemPrompt", o.optString("systemPrompt", ""));
        if (o.has("stream")) e.putBoolean("stream", o.optBoolean("stream", true));
        if (o.has("theme")) e.putString("theme", o.optString("theme", "system"));
        if (o.has("mode")) e.putString("mode", "web".equals(o.optString("mode")) ? "web" : "api");
        if (o.has("reasoningExpanded")) e.putBoolean("reasoningExpanded", o.optBoolean("reasoningExpanded", true));
        if (o.has("fontScale")) e.putFloat("fontScale", (float) o.optDouble("fontScale", 1.0));
        e.apply();
    }
}
