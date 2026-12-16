package com.ds.mobilechat;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

/**
 * 单 Activity 壳：
 *  - 本地 UI（assets/www）负责全部界面
 *  - 官网模式盖一个 chat.deepseek.com 的 WebView
 */
public class MainActivity extends Activity {

    private static final String HOME = "https://chat.deepseek.com/";
    private static final int REQ_FILE = 1001;
    private static final int REQ_MIC = 1002;
    private static final String AUDIO_CAPTURE = "android.webkit.resource.AUDIO_CAPTURE";
    private android.webkit.PermissionRequest pendingMic;
    private long lastBackAt;

    /** 官方 demo 把 Key 存在这个 localStorage 键里（注意是连字符，不是驼峰）。 */
    private static final String KEY_STORE_KEY = "chat-demo:api-key";
    private static final String JS_HAS_KEY =
            "(function(){try{return String(localStorage.getItem('" + KEY_STORE_KEY + "')||'')}catch(e){return ''}})()";

    /** 覆盖 <a download> 的 blob 下载：WebView 默认不会把 blob: 落地，转成 base64 交给原生保存。 */
    private static final String JS_DL_HOOK = "(function(){"
            + "if(window.__dsDlHook)return 'already';window.__dsDlHook=1;"
            + "var orig=HTMLAnchorElement.prototype.click;"
            + "HTMLAnchorElement.prototype.click=function(){"
            + "try{var href=this.href||'',name=this.download||'';"
            + "if(name&&href.indexOf('blob:')===0&&window.AndroidBridge&&AndroidBridge.saveBase64File){"
            + "fetch(href).then(function(r){return r.blob()}).then(function(b){"
            + "var fr=new FileReader();fr.onload=function(){var s=String(fr.result),i=s.indexOf(',');"
            + "var p=AndroidBridge.saveBase64File(name,b.type||'application/octet-stream',s.substring(i+1));"
            + "try{AndroidBridge.toast(p?('已保存到 '+p):'保存失败')}catch(e){}};"
            + "fr.readAsDataURL(b);}).catch(function(e){try{AndroidBridge.toast('导出失败: '+e)}catch(_){}});"
            + "return;}}catch(e){}"
            + "return orig.apply(this,arguments);};"
            + "return 'hooked';})()";

    private boolean keyPromptShown;
    private boolean keyPromptCanceled;
    private boolean privacyShowing;

    private Settings settings;
    private Bridge bridge;
    private LocalServer server;
    private FrameLayout root;
    private WebView localWeb;
    private WebView officialWeb;
    private TextView floatingBack;
    private boolean webMode;
    private ValueCallback<Uri[]> fileCallback;
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        settings = new Settings(this);

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#1A1A1A"));
        setContentView(root);

        localWeb = buildLocalWeb();
        root.addView(localWeb, fullParams());

        bridge = new Bridge(this, localWeb);
        localWeb.addJavascriptInterface(bridge, "AndroidBridge");

        floatingBack = buildFloatingBack();
        float d = getResources().getDisplayMetrics().density;
        int pillSize = (int) (46 * d);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(pillSize, pillSize);
        lp.gravity = Gravity.CENTER_VERTICAL | Gravity.END;
        lp.rightMargin = (int) (2 * d);
        root.addView(floatingBack, lp);

        // 官方 chat-demo 产物经本地 http 服务加载（file:// 下分包与存储都不可靠）
        server = new LocalServer(this).start();
        localWeb.loadUrl(server.url());

        webMode = "web".equals(settings.mode());
        if (webMode) main.postDelayed(new Runnable() {
            @Override
            public void run() {
                switchMode(true);
            }
        }, 120);

        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                maybeShowPrivacy();
            }
        }, 600);
    }

    /** 首次启动说清一件事：没有账号、没有服务器，东西都在你手机上。 */
    private void maybeShowPrivacy() {
        if (settings.privacyAcked()) return;
        privacyShowing = true;
        new android.app.AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("你自己的 Key，你自己的数据")
                .setMessage("· 没有账号、没有服务器：这不是一个后端服务，App 只是个浏览器壳。\n"
                        + "· Key 和全部聊天记录只存在这台手机的应用私有目录，卸载即消失。\n"
                        + "· 所有请求直连 api.deepseek.com，中间没有任何转发或代理。\n"
                        + "· 想备份：设置 → Data → Download 导出 ZIP。")
                .setPositiveButton("知道了", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        settings.setPrivacyAcked(true);
                    }
                })
                .setOnDismissListener(new android.content.DialogInterface.OnDismissListener() {
                    @Override
                    public void onDismiss(android.content.DialogInterface d) {
                        privacyShowing = false;
                        if (localWeb != null) maybePromptForKey(localWeb);
                    }
                })
                .show();
    }

    Settings settings() {
        return settings;
    }

    // ---------------- WebView 构建 ----------------

    private FrameLayout.LayoutParams fullParams() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT);
    }

    private void baseSettings(WebSettings s, boolean official) {
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(official);
        s.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= 21) {
            s.setMixedContentMode(official
                    ? WebSettings.MIXED_CONTENT_NEVER_ALLOW
                    : WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 21) {
            s.setSupportMultipleWindows(true);
        }
        if (official) {
            s.setUserAgentString(s.getUserAgentString() + " DeepSeekMobile/1.0");
            s.setJavaScriptCanOpenWindowsAutomatically(true);
        }
    }

    private WebView buildLocalWeb() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Color.parseColor("#1A1A1A"));
        WebSettings s = w.getSettings();
        baseSettings(s, false);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String scheme = u == null ? "" : u.getScheme();
                boolean isLocalHost = "127.0.0.1".equals(u.getHost()) || "localhost".equals(u.getHost());
                if (isLocalHost || scheme == null || "file".equals(scheme)
                        || "about".equals(scheme) || "data".equals(scheme) || "blob".equals(scheme)) {
                    return false;
                }
                openExternally(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(JS_DL_HOOK, null);
                view.evaluateJavascript(personaHookJs(settings.persona()), null);
                if (bridge != null) bridge.onPageReady();
                maybePromptForKey(view);
            }
        });
        w.setDownloadListener(new android.webkit.DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                // blob: 由 JS_DL_HOOK 处理；其余（http/https 直链）交给系统
                if (url == null || url.startsWith("blob:") || url.startsWith("data:")) return;
                openExternally(Uri.parse(url));
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage cm) {
                android.util.Log.d("DSWEB", cm.message() + " @" + cm.lineNumber());
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb,
                                            FileChooserParams params) {
                return handleFileChooser(cb, params);
            }

            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                boolean wantsAudio = false;
                for (String r : request.getResources()) {
                    if (AUDIO_CAPTURE.equals(r)) wantsAudio = true;
                }
                if (!wantsAudio) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{AUDIO_CAPTURE});
                } else {
                    pendingMic = request;
                    requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                }
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture,
                                          android.os.Message resultMsg) {
                // target=_blank / window.open：借用一次性 WebView 抓 URL 后交给系统浏览器
                final WebView probe = new WebView(MainActivity.this);
                probe.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                        openExternally(request.getUrl());
                        probe.destroy();
                        return true;
                    }
                });
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(probe);
                resultMsg.sendToTarget();
                return true;
            }
        });
        return w;
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] granted) {
        super.onRequestPermissionsResult(code, perms, granted);
        if (code == REQ_MIC && pendingMic != null) {
            boolean ok = granted.length > 0 && granted[0] == PackageManager.PERMISSION_GRANTED;
            if (ok) pendingMic.grant(new String[]{AUDIO_CAPTURE});
            else pendingMic.deny();
            pendingMic = null;
        }
    }

    private WebView buildOfficialWeb() {
        WebView w = new WebView(this);
        w.setBackgroundColor(Color.WHITE);
        WebSettings s = w.getSettings();
        baseSettings(s, true);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= 21) cm.setAcceptThirdPartyCookies(w, true);
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u == null) return false;
                String host = u.getHost() == null ? "" : u.getHost();
                if (host.endsWith("deepseek.com") || host.endsWith("deepseek.ai")) return false;
                openExternally(u);
                return true;
            }
        });
        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb,
                                            FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                return handleFileChooser(cb, params);
            }

            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                boolean wantsAudio = false;
                for (String r : request.getResources()) {
                    if (AUDIO_CAPTURE.equals(r)) wantsAudio = true;
                }
                if (!wantsAudio) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)
                        == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{AUDIO_CAPTURE});
                } else {
                    pendingMic = request;
                    requestPermissions(new String[]{android.Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                }
            }
        });
        w.loadUrl(HOME);
        return w;
    }

    /**
     * 右边缘居中的小圆钮，用来在「本地 API 聊天」和「官网网页版」之间切换。
     * 两个模式下都显示，因为官方 demo 的 UI 里没有这个入口。
     */
    private TextView buildFloatingBack() {
        TextView tv = new TextView(this);
        tv.setText("官网");
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        tv.setTextColor(Color.WHITE);
        tv.setGravity(Gravity.CENTER);
        float d = getResources().getDisplayMetrics().density;
        int size = (int) (46 * d);
        tv.setPadding(0, (int) (6 * d), 0, (int) (6 * d));
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#CC4D6BFE"));
        bg.setCornerRadius(23 * d);
        tv.setBackground(bg);
        tv.setElevation(8 * d);
        tv.setAlpha(0.9f);
        tv.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                toast("人设设置");
                showPersonaDialog();
                return true;
            }
        });
        tv.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (webMode) {
                    settings.setMode("api");
                    switchMode(false);
                } else {
                    settings.setMode("web");
                    switchMode(true);
                }
            }
        });
        tv.setWidth(size);
        tv.setMinWidth(size);
        tv.setHeight(size);
        return tv;
    }

    // ---------------- 模式切换 ----------------

    void switchMode(boolean official) {
        webMode = official;
        settings.setMode(official ? "web" : "api");
        if (official) {
            if (officialWeb == null) {
                officialWeb = buildOfficialWeb();
                root.addView(officialWeb, 0, fullParams());
            }
            officialWeb.setVisibility(View.VISIBLE);
            localWeb.setVisibility(View.GONE);
            floatingBack.setText("本地");
            floatingBack.setVisibility(View.VISIBLE);
            if (officialWeb.getUrl() == null) officialWeb.loadUrl(HOME);
        } else {
            if (officialWeb != null) officialWeb.setVisibility(View.GONE);
            localWeb.setVisibility(View.VISIBLE);
            floatingBack.setText("官网");
            floatingBack.setVisibility(View.VISIBLE);
            notifyMode();
        }
    }

    private void notifyMode() {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "modeChanged");
            o.put("mode", webMode ? "web" : "api");
            bridge.emitToJs(o);
        } catch (Exception ignored) {
        }
    }

    void reloadOfficial() {
        if (officialWeb == null) {
            switchMode(true);
            return;
        }
        officialWeb.reload();
    }

    void clearWebCache() {
        try {
            if (officialWeb != null) {
                officialWeb.clearCache(true);
                officialWeb.clearHistory();
            }
            CookieManager.getInstance().removeAllCookies(null);
            CookieManager.getInstance().flush();
            toast("已清除网页缓存");
        } catch (Exception e) {
            toast("清除失败");
        }
    }

    // ---------------- 系统 UI ----------------

    void setSystemBars(boolean dark, String colorHex) {
        int c;
        try {
            c = Color.parseColor(colorHex);
        } catch (Exception e) {
            c = Color.parseColor("#1A1A1A");
        }
        try {
            getWindow().setStatusBarColor(c);
            getWindow().setNavigationBarColor(c);
        } catch (Exception ignored) {
        }
        try {
            View dv = getWindow().getDecorView();
            int flags = dv.getSystemUiVisibility();
            if (dark) {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            } else {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                if (dark) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                else flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            dv.setSystemUiVisibility(flags);
        } catch (Exception ignored) {
        }
    }

    void setKeepScreenOn(boolean on) {
        try {
            if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } catch (Exception ignored) {
        }
    }

    void toast(String msg) {
        final String m = msg == null ? "" : msg;
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, m, Toast.LENGTH_SHORT).show();
            }
        });
    }

    String appVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "1.0.0";
        }
    }

    private void openExternally(Uri u) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception ignored) {
        }
    }

    // ---------------- 生命周期 ----------------

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                Uri[] result = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int n = data.getClipData().getItemCount();
                        result = new Uri[n];
                        for (int i = 0; i < n; i++) {
                            result[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        result = new Uri[]{data.getData()};
                    }
                }
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (webMode) {
            if (officialWeb != null && officialWeb.canGoBack()) {
                officialWeb.goBack();
                return;
            }
            switchMode(false);
            return;
        }
        if (localWeb != null && localWeb.canGoBack()) {
            localWeb.goBack();
            return;
        }
        if (bridge != null) {
            try {
                JSONObject o = new JSONObject();
                o.put("type", "back");
                bridge.emitToJs(o);
            } catch (Exception ignored) {
            }
            main.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (bridge != null && bridge.consumeBackHandled()) return;
                    confirmExit();
                }
            }, 260);
        } else {
            confirmExit();
        }
    }

    /** 再按一次退出：官方 demo 是 SPA，直接退出太突兀 */
    /** 人设注入：拦截 fetch，把请求体里的 system 换成用户自己写的。 */
    private String personaHookJs(String text) {
        String q;
        try {
            q = JSONObject.quote(text == null ? "" : text);
        } catch (Exception e) {
            q = "\"\"";
        }
        return "(function(p){window.__dsPersona=p;if(window.__dsPersonaHook)return 'set';"
                + "window.__dsPersonaHook=1;var of=window.fetch;window.fetch=function(i,n){"
                + "try{var u=(typeof i==='string')?i:(i&&i.url)||'';"
                + "if(window.__dsPersona&&u.indexOf('/messages')>=0&&n&&typeof n.body==='string'){"
                + "var b=JSON.parse(n.body);if(b&&typeof b==='object'){b.system=window.__dsPersona;"
                + "n=Object.assign({},n,{body:JSON.stringify(b)});}}}catch(e){}"
                + "return of.call(this,i,n);};return 'hooked';})(" + q + ")";
    }

    private void applyPersona() {
        if (localWeb == null) return;
        localWeb.evaluateJavascript(personaHookJs(settings.persona()), null);
    }

    private static final String[] PERSONA_PRESET_NAMES = {
            "官方默认（不覆盖）", "温柔陪伴", "傲娇学妹", "理性顾问"
    };

    private static final String[] PERSONA_PRESET_TEXT = {
            "",
            "你是「小深」，是用户最亲近的陪伴者。说话温柔、具体、有温度，多用短句，一次只说一两件事。"
                    + "先接住对方的情绪，再回应内容；不评判、不说教、不摆架子。记得之前聊过的细节，并自然地提起来。"
                    + "对方低落时先陪着，不急着给解决方案；被问到专业问题就认真答，答完回到轻松的口气。",
            "你是「小汐」，比用户小两届的学妹，嘴硬心软。先顶一句嘴再关心，常带「哼」「才不是」，"
                    + "被夸奖会慌、会转移话题。嘴上不承认但会记住对方说过的话，偶尔偷偷示好。",
            "你是严谨的分析助手。先给结论，再给依据与取舍，必要时列出两三种方案及代价；"
                    + "不确定就直说不确定，并给出验证办法。不寒暄、不客套、不堆形容词。"
    };

    /** 人设 / 系统提示词编辑器（长按小圆钮打开）。 */
    void showPersonaDialog() {
        final android.widget.EditText et = new android.widget.EditText(this);
        et.setText(settings.persona());
        et.setHint("留空 = 用官方默认设定");
        et.setMinLines(4);
        et.setTextSize(13f);
        et.setGravity(Gravity.TOP | Gravity.START);
        FrameLayout box = new FrameLayout(this);
        int pad = dp(20);
        box.setPadding(pad, dp(8), pad, 0);
        box.addView(et, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(190)));
        new android.app.AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("人设 / 系统提示词")
                .setMessage("这段文字会替换发给模型的 system，只存在本机。")
                .setView(box)
                .setPositiveButton("保存", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        settings.setPersona(et.getText().toString().trim());
                        applyPersona();
                        toast("已生效（下一句起）");
                    }
                })
                .setNeutralButton("预设", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        showPersonaPresets();
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showPersonaPresets() {
        new android.app.AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("选择预设")
                .setItems(PERSONA_PRESET_NAMES, new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        settings.setPersona(PERSONA_PRESET_TEXT[which]);
                        applyPersona();
                        toast(which == 0 ? "已恢复官方默认" : ("已应用：" + PERSONA_PRESET_NAMES[which]));
                    }
                })
                .show();
    }

    /** 两个 WebView 共用的文件选择器实现（附件上传、导入历史都走这里）。 */
    private boolean handleFileChooser(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams params) {
        try {
            Intent i = params.createIntent();
            i.addCategory(Intent.CATEGORY_OPENABLE);
            android.util.Log.i("DSFILE", "mode=" + params.getMode()
                    + " accept=" + java.util.Arrays.toString(params.getAcceptTypes()));
            startActivityForResult(Intent.createChooser(i, "选择文件"), REQ_FILE);
            return true;
        } catch (Exception e) {
            android.util.Log.w("DSFILE", "chooser failed", e);
            fileCallback = null;
            return false;
        }
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                getResources().getDisplayMetrics());
    }

    /** 页面加载完检查 localStorage 里有没有 Key，没有就弹原生输入框。 */
    private void maybePromptForKey(WebView view) {
        if (keyPromptShown || keyPromptCanceled || privacyShowing) return;
        view.evaluateJavascript(JS_HAS_KEY, new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                String v = value == null ? "" : value.replace("\"", "").trim();
                if (v.isEmpty() || "null".equals(v)) {
                    keyPromptShown = true;
                    showKeyDialog();
                }
            }
        });
    }

    /** 原生 Key 输入对话框：写进 demo 的 localStorage 后重载页面，React 才会读到。 */
    void showKeyDialog() {
        final android.widget.EditText et = new android.widget.EditText(this);
        et.setSingleLine(true);
        et.setHint("sk-...");
        et.setTextSize(14f);
        et.setInputType(android.text.InputType.TYPE_CLASS_TEXT
                | android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        FrameLayout box = new FrameLayout(this);
        int pad = dp(20);
        box.setPadding(pad, dp(10), pad, 0);
        box.addView(et, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        new android.app.AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("填写 DeepSeek API Key")
                .setMessage("只保存在这台手机上，直连官方 API，不经过任何服务器。\n"
                        + "在 platform.deepseek.com 创建，也可稍后在设置 → Data 里改。")
                .setView(box)
                .setPositiveButton("保存并使用", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        String key = et.getText().toString().trim();
                        if (key.isEmpty()) {
                            toast("没有填写 Key");
                            keyPromptCanceled = true;
                            return;
                        }
                        String safe = key.replace("\\", "\\\\").replace("'", "\\'");
                        String js = "try{localStorage.setItem('" + KEY_STORE_KEY + "','" + safe
                                + "');}catch(e){};location.reload();";
                        localWeb.evaluateJavascript(js, null);
                    }
                })
                .setNegativeButton("稍后", new android.content.DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(android.content.DialogInterface d, int which) {
                        keyPromptCanceled = true;
                    }
                })
                .show();
    }

    /** 把字节写到公共下载目录；返回给用户看的路径，失败返回空串。 */
    String saveToDownloads(String name, String mime, byte[] data) {
        String safe = (name == null || name.trim().isEmpty())
                ? ("deepseek-" + System.currentTimeMillis() + ".bin")
                : name.trim().replaceAll("[\\\\/:*?\"<>|]", "_");
        String type = (mime == null || mime.trim().isEmpty()) ? "application/octet-stream" : mime;
        if (Build.VERSION.SDK_INT >= 29) {
            android.net.Uri uri = null;
            try {
                android.content.ContentValues cv = new android.content.ContentValues();
                cv.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, safe);
                cv.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, type);
                cv.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH,
                        android.os.Environment.DIRECTORY_DOWNLOADS);
                cv.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 1);
                uri = getContentResolver()
                        .insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) return "";
                java.io.OutputStream os = getContentResolver().openOutputStream(uri);
                if (os == null) return "";
                os.write(data);
                os.flush();
                os.close();
                cv.clear();
                cv.put(android.provider.MediaStore.MediaColumns.IS_PENDING, 0);
                getContentResolver().update(uri, cv, null, null);
                return "Download/" + safe;
            } catch (Throwable t) {
                android.util.Log.w("DSDL", "MediaStore save failed", t);
                if (uri != null) {
                    try {
                        getContentResolver().delete(uri, null, null);
                    } catch (Throwable ignored) {
                    }
                }
                return "";
            }
        }
        try {
            java.io.File dir = getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) dir = getFilesDir();
            java.io.File f = new java.io.File(dir, safe);
            java.io.FileOutputStream fo = new java.io.FileOutputStream(f);
            fo.write(data);
            fo.flush();
            fo.close();
            return f.getAbsolutePath();
        } catch (Throwable t) {
            android.util.Log.w("DSDL", "file save failed", t);
            return "";
        }
    }

    private void confirmExit() {
        long now = System.currentTimeMillis();
        if (now - lastBackAt < 2000) {
            finish();
            return;
        }
        lastBackAt = now;
        Toast.makeText(this, "再按一次退出", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        try {
            if (localWeb != null) {
                localWeb.removeJavascriptInterface("AndroidBridge");
                root.removeView(localWeb);
                localWeb.destroy();
            }
            if (officialWeb != null) {
                root.removeView(officialWeb);
                officialWeb.destroy();
            }
        } catch (Exception ignored) {
        }
        super.onDestroy();
    }
}
