package com.ds.mobilechat;

import android.content.Context;
import android.content.res.AssetManager;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;

/**
 * 极简本地静态服务器：127.0.0.1:随机端口，把 assets 里的官方 chat-demo 产物
 * 以真正的 http:// origin 提供给 WebView。
 *
 * 为什么需要它：
 *  1) 官方 demo 是 CRA 打包产物，分包路径基于根路径，file:// 下加载会失败；
 *  2) localStorage / IndexedDB 在 file:// 下各行其是，http origin 才有稳定存储；
 *  3) 页面 origin 是 http://127.0.0.1:<port> 时，api.deepseek.com 的 CORS
 *     预检会回显该 origin（实测 access-control-allow-origin 会跟着变），
 *     所以不需要任何原生代理，浏览器直连即可。
 *
 * 路由：
 *   /local/**  -> assets/www/**      （自建 UI，调试用）
 *   其他       -> assets/demo/**     （官方 chat-demo，主界面）
 */
final class LocalServer {

    private static final String DEMO_ROOT = "demo/";
    private static final String LOCAL_ROOT = "www/";

    private final AssetManager assets;
    private ServerSocket socket;
    private Thread acceptThread;
    private volatile boolean running;

    /** 固定候选端口：端口稳定 = origin 稳定 = Key/会话能跨启动保留。 */
    private static final int[] PREFERRED_PORTS = {47821, 47822, 47823, 47824};

    LocalServer(Context ctx) {
        this.assets = ctx.getApplicationContext().getAssets();
    }

    int port() {
        return socket == null ? -1 : socket.getLocalPort();
    }

    String url() {
        return "http://127.0.0.1:" + port() + "/";
    }

    LocalServer start() {
        try {
            // 端口必须尽量稳定：WebView 的 localStorage / IndexedDB 按 origin（含端口）隔离，
            // 每次启动换端口等于清空用户的 Key、设置和全部会话历史。
            socket = bindPreferred();
            socket.setReuseAddress(true);
            running = true;
            acceptThread = new Thread(new Runnable() {
                @Override
                public void run() {
                    loop();
                }
            }, "ds-local-http");
            acceptThread.setDaemon(true);
            acceptThread.start();
        } catch (IOException e) {
            running = false;
        }
        return this;
    }

    /** 优先绑定固定端口，全被占用时才退化成随机端口。 */
    private ServerSocket bindPreferred() throws IOException {
        InetAddress loop = InetAddress.getByName("127.0.0.1");
        for (int p : PREFERRED_PORTS) {
            ServerSocket ss = new ServerSocket();
            try {
                ss.setReuseAddress(true);
                ss.bind(new java.net.InetSocketAddress(loop, p), 64);
                return ss;
            } catch (IOException busy) {
                try {
                    ss.close();
                } catch (IOException ignored) {
                }
            }
        }
        ServerSocket ss = new ServerSocket();
        ss.setReuseAddress(true);
        ss.bind(new java.net.InetSocketAddress(loop, 0), 64);
        return ss;
    }

    void stop() {
        running = false;
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
        }
        socket = null;
    }

    private void loop() {
        while (running) {
            Socket s = null;
            try {
                s = socket.accept();
                handle(s);
            } catch (IOException e) {
                if (!running) return;
            } catch (RuntimeException e) {
                // 单个请求出错不能拖死整个服务
            } finally {
                try {
                    if (s != null) s.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private void handle(Socket s) throws IOException {
        s.setSoTimeout(20000);
        BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), "UTF-8"));
        String requestLine = in.readLine();
        if (requestLine == null || requestLine.isEmpty()) return;
        String[] parts = requestLine.split(" ");
        if (parts.length < 2) return;
        String method = parts[0];
        String target = parts[1];
        String header;
        while ((header = in.readLine()) != null && !header.isEmpty()) {
            // 请求头全部丢弃：这是只读静态服务
        }

        int q = target.indexOf('?');
        if (q >= 0) target = target.substring(0, q);
        int h = target.indexOf('#');
        if (h >= 0) target = target.substring(0, h);
        try {
            target = URLDecoder.decode(target, "UTF-8");
        } catch (Exception ignored) {
        }
        if (target.isEmpty() || "/".equals(target)) target = "/index.html";
        if (target.contains("..")) {
            writePlain(s, method, 403, "text/plain; charset=utf-8", "forbidden".getBytes("UTF-8"));
            return;
        }

        String assetPath;
        if (target.startsWith("/local/")) {
            assetPath = LOCAL_ROOT + target.substring("/local/".length());
        } else {
            assetPath = DEMO_ROOT + target.substring(1);
        }

        byte[] body = readAsset(assetPath);
        if (body == null && target.indexOf('.') < 0) {
            // 前端路由回落到 index.html
            body = readAsset("demo/index.html");
            assetPath = "demo/index.html";
        }
        if (body == null) {
            writePlain(s, method, 404, "text/plain; charset=utf-8", "not found".getBytes("UTF-8"));
            return;
        }
        writePlain(s, method, 200, mimeOf(assetPath), body);
    }

    private byte[] readAsset(String path) {
        InputStream is = null;
        try {
            is = assets.open(path);
            long len = is.available();
            java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream(
                    len > 0 && len < 8_000_000 ? (int) len : 16384);
            byte[] buf = new byte[16384];
            int n;
            while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            return bos.toByteArray();
        } catch (IOException e) {
            return null;
        } finally {
            try {
                if (is != null) is.close();
            } catch (IOException ignored) {
            }
        }
    }

    private void writePlain(Socket s, String method, int code, String mime, byte[] body)
            throws IOException {
        OutputStream os = s.getOutputStream();
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(code).append(' ')
                .append(code == 200 ? "OK" : code == 404 ? "Not Found" : "Forbidden").append("\r\n");
        sb.append("Content-Type: ").append(mime).append("\r\n");
        sb.append("Content-Length: ").append(body.length).append("\r\n");
        sb.append("Cache-Control: no-store\r\n");
        sb.append("X-Content-Type-Options: nosniff\r\n");
        sb.append("Connection: close\r\n\r\n");
        os.write(sb.toString().getBytes("UTF-8"));
        if (!"HEAD".equalsIgnoreCase(method)) os.write(body);
        os.flush();
    }

    private static final Map<String, String> MIME = new HashMap<String, String>();

    static {
        MIME.put("html", "text/html; charset=utf-8");
        MIME.put("htm", "text/html; charset=utf-8");
        MIME.put("js", "application/javascript; charset=utf-8");
        MIME.put("mjs", "application/javascript; charset=utf-8");
        MIME.put("css", "text/css; charset=utf-8");
        MIME.put("json", "application/json; charset=utf-8");
        MIME.put("map", "application/json; charset=utf-8");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("gif", "image/gif");
        MIME.put("ico", "image/x-icon");
        MIME.put("woff", "font/woff");
        MIME.put("woff2", "font/woff2");
        MIME.put("ttf", "font/ttf");
        MIME.put("otf", "font/otf");
        MIME.put("wasm", "application/wasm");
        MIME.put("txt", "text/plain; charset=utf-8");
        MIME.put("zip", "application/zip");
        MIME.put("md", "text/markdown; charset=utf-8");
    }

    private static String mimeOf(String path) {
        int i = path.lastIndexOf('.');
        if (i < 0) return "application/octet-stream";
        String ext = path.substring(i + 1).toLowerCase();
        String m = MIME.get(ext);
        return m == null ? "application/octet-stream" : m;
    }
}
