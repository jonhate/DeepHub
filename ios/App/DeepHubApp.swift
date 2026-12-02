import SwiftUI
import WebKit
import UniformTypeIdentifiers

@main struct DeepHubApp: App {
    var body: some Scene { WindowGroup { WebContainer().ignoresSafeArea(.container, edges: .bottom) } }
}

struct WebContainer: UIViewRepresentable {
    func makeCoordinator() -> Bridge { Bridge() }
    func makeUIView(context: Context) -> WKWebView {
        let c = WKWebViewConfiguration()
        c.websiteDataStore = .default()
        c.setURLSchemeHandler(context.coordinator.assets, forURLScheme: "deephub")
        c.userContentController.add(context.coordinator, name: "deephub")
        if let url = Bundle.main.url(forResource: "bridge", withExtension: "js"),
           let js = try? String(contentsOf: url, encoding: .utf8) {
            c.userContentController.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        let v = WKWebView(frame: .zero, configuration: c)
        v.navigationDelegate = context.coordinator
        v.uiDelegate = context.coordinator
        v.allowsBackForwardNavigationGestures = false
        v.scrollView.contentInsetAdjustmentBehavior = .never
        context.coordinator.web = v
        v.load(URLRequest(url: URL(string: "deephub://localhost/index.html")!))
        return v
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    static func dismantleUIView(_ uiView: WKWebView, coordinator: Bridge) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "deephub")
        coordinator.cancelAll()
    }
}

final class Assets: NSObject, WKURLSchemeHandler {
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "localhost",
              let root = Bundle.main.resourceURL?.appendingPathComponent("Web", isDirectory: true) else {
            task.didFailWithError(URLError(.badURL)); return
        }
        let path = url.path.removingPercentEncoding ?? url.path
        let rel = path == "/" ? "index.html" : String(path.dropFirst())
        let file = root.appendingPathComponent(rel).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/"),
              let bytes = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let mime: String
        switch file.pathExtension.lowercased() {
        case "js": mime = "application/javascript"
        case "css": mime = "text/css"
        case "html": mime = "text/html"
        case "json": mime = "application/json"
        case "svg": mime = "image/svg+xml"
        default: mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        }
        task.didReceive(URLResponse(url: url, mimeType: mime, expectedContentLength: bytes.count,
                                     textEncodingName: mime.contains("text") || mime.contains("javascript") ? "utf-8" : nil))
        task.didReceive(bytes); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, URLSessionDataDelegate {
    weak var web: WKWebView?
    let assets = Assets()
    private let lock = NSLock()
    private var ids: [Int:String] = [:]
    private var tasks: [String:URLSessionDataTask] = [:]
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCache = nil
        config.timeoutIntervalForRequest = 120
        config.timeoutIntervalForResource = 1800
        let queue = OperationQueue(); queue.maxConcurrentOperationCount = 1
        return URLSession(configuration: config, delegate: self, delegateQueue: queue)
    }()
    private func send(_ event: [String:Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: event),
              let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in self?.web?.evaluateJavaScript("window.__DHNativeEvent?.(" + json + ")") }
    }
    private func id(_ task: URLSessionTask) -> String? {
        lock.lock(); defer { lock.unlock() }; return ids[task.taskIdentifier]
    }
    func cancelAll() {
        lock.lock(); let current = Array(tasks.values); lock.unlock()
        current.forEach { $0.cancel() }
        session.invalidateAndCancel()
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "deephub",
              let m = message.body as? [String:Any], let kind = m["kind"] as? String else { return }
        if kind == "external", let s = m["url"] as? String, let u = URL(string:s), u.scheme == "https" {
            UIApplication.shared.open(u); return
        }
        if kind == "export", let name = m["name"] as? String, let b64 = m["body"] as? String,
           let bytes = Data(base64Encoded:b64), bytes.count <= 100_000_000 {
            let safe = URL(fileURLWithPath:name).lastPathComponent
            guard !safe.isEmpty, safe != ".", safe != ".." else { return }
            let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            do {
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                let url = dir.appendingPathComponent(safe)
                try bytes.write(to:url, options:.atomic)
                guard let root = web?.window?.rootViewController else { try? FileManager.default.removeItem(at:dir); return }
                let sheet = UIActivityViewController(activityItems:[url], applicationActivities:nil)
                sheet.popoverPresentationController?.sourceView = root.view
                sheet.completionWithItemsHandler = { _,_,_,_ in try? FileManager.default.removeItem(at:dir) }
                root.present(sheet, animated:true)
            } catch { send(["kind":"notice","message":"导出失败：无法写入临时文件"]) }
            return
        }
        guard let key = m["id"] as? String else { return }
        if kind == "abort" {
            lock.lock(); let t = tasks[key]; lock.unlock(); t?.cancel(); return
        }
        guard kind == "fetch", let raw = m["url"] as? String,
              let url = URL(string:raw), url.scheme == "https", url.host != nil,
              url.user == nil, url.password == nil else {
            send(["id":key,"kind":"error","message":"Only HTTPS provider endpoints are supported"]); return
        }
        var req = URLRequest(url:url)
        req.httpMethod = m["method"] as? String ?? "GET"
        for (k,v) in m["headers"] as? [String:String] ?? [:] {
            if !["host","content-length","cookie","origin","referer"].contains(k.lowercased()) {
                req.setValue(v, forHTTPHeaderField:k)
            }
        }
        if let b64 = m["body"] as? String { req.httpBody = Data(base64Encoded:b64) }
        let task = session.dataTask(with:req)
        lock.lock(); ids[task.taskIdentifier] = key; tasks[key] = task; lock.unlock()
        task.resume()
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        guard let key = id(dataTask), let http = response as? HTTPURLResponse else { completionHandler(.cancel); return }
        var headers: [String:String] = [:]
        for (k,v) in http.allHeaderFields {
            let name = String(describing:k).lowercased()
            if name != "set-cookie" { headers[name] = String(describing:v) }
        }
        send(["kind":"response","id":key,"status":http.statusCode,"headers":headers])
        completionHandler(.allow)
    }
    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        if let key = id(dataTask) { send(["kind":"chunk","id":key,"data":data.base64EncodedString()]) }
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock()
        let key = ids.removeValue(forKey:task.taskIdentifier)
        if let key = key { tasks.removeValue(forKey:key) }
        lock.unlock()
        guard let key = key else { return }
        if let error = error { send(["kind":"error","id":key,"message":error.localizedDescription]) }
        else { send(["kind":"end","id":key]) }
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        let old = response.url, new = request.url
        guard new?.scheme == "https", old?.host == new?.host, old?.port == new?.port else { completionHandler(nil); return }
        completionHandler(request)
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.request.url?.scheme == "deephub" { decisionHandler(.allow); return }
        if navigationAction.navigationType == .linkActivated, let url = navigationAction.request.url, url.scheme == "https" {
            UIApplication.shared.open(url)
        }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("document.getElementById('root')?.innerText?.length ?? 0") { value, error in
            print("DeepHub WebView initial render:", value ?? 0, error?.localizedDescription ?? "")
        }
    }
}
