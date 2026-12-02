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
        if ProcessInfo.processInfo.arguments.contains("--deephub-smoke") {
            let capture = "window.__dhSmokeErrors=[];window.addEventListener('error',e=>window.__dhSmokeErrors.push(String(e.message||'resource error')));window.addEventListener('unhandledrejection',e=>window.__dhSmokeErrors.push(String(e.reason||'rejection')));"
            c.userContentController.addUserScript(WKUserScript(source:capture,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        }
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
    private struct ExportState {
        let file: URL
        let handle: FileHandle
        let expected: Int
        var written: Int
    }
    private var exports: [String:ExportState] = [:]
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
        for key in Array(exports.keys) { discardExport(key) }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "deephub", message.frameInfo.request.url?.host == "localhost",
              let m = message.body as? [String:Any], let kind = m["kind"] as? String else { return }
        if kind == "external", let s = m["url"] as? String, let u = URL(string:s), u.scheme == "https" {
            UIApplication.shared.open(u); return
        }
        if kind.hasPrefix("export") {
            handleExport(kind,m); return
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
    private func discardExport(_ key: String) {
        if let state=exports.removeValue(forKey:key) {
            try? state.handle.close()
            try? FileManager.default.removeItem(at:state.file.deletingLastPathComponent())
        }
    }
    private func handleExport(_ kind: String,_ m: [String:Any]) {
        guard let id=m["id"] as? String,let key=m["transfer"] as? String else { return }
        func ack(_ ok:Bool,_ message:String="",_ path:String="") {
            send(["kind":"exportAck","id":id,"ok":ok,"message":message,"path":path])
        }
        do {
            switch kind {
            case "exportBegin":
                guard exports.isEmpty,let name=m["name"] as? String,let size=m["size"] as? Int,size>0,size<=250_000_000 else { ack(false,"文件大小超限或正在导出");return }
                let safe=URL(fileURLWithPath:name).lastPathComponent
                guard !safe.isEmpty,safe != ".",safe != ".." else { ack(false,"文件名无效");return }
                let root=try FileManager.default.url(for:.documentDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
                let dir=root.appendingPathComponent("Exports",isDirectory:true).appendingPathComponent(UUID().uuidString,isDirectory:true)
                try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
                let file=dir.appendingPathComponent(safe+".partial")
                guard FileManager.default.createFile(atPath:file.path,contents:nil,attributes:[.protectionKey:FileProtectionType.completeUntilFirstUserAuthentication]) else { try? FileManager.default.removeItem(at:dir);ack(false,"无法创建文件");return }
                let handle=try FileHandle(forWritingTo:file)
                exports[key]=ExportState(file:file,handle:handle,expected:size,written:0)
                ack(true)
            case "exportChunk":
                guard var state=exports[key],let offset=m["offset"] as? Int,offset==state.written,
                      let b64=m["body"] as? String,b64.count<=350_000,let data=Data(base64Encoded:b64),data.count<=262144,
                      state.written+data.count<=state.expected else { discardExport(key);ack(false,"导出数据不完整");return }
                try state.handle.write(contentsOf:data);state.written+=data.count;exports[key]=state;ack(true)
            case "exportEnd":
                guard let state=exports[key],state.written==state.expected else { discardExport(key);ack(false,"导出文件长度不匹配");return }
                try state.handle.synchronize();try state.handle.close()
                let final=state.file.deletingPathExtension()
                try FileManager.default.moveItem(at:state.file,to:final)
                exports.removeValue(forKey:key)
                ack(true,"","DeepHub/Exports/"+final.deletingLastPathComponent().lastPathComponent+"/"+final.lastPathComponent)
                if let root=presenter() {
                    let sheet=UIActivityViewController(activityItems:[final],applicationActivities:nil)
                    sheet.popoverPresentationController?.sourceView=root.view
                    sheet.popoverPresentationController?.sourceRect=CGRect(x:root.view.bounds.midX,y:root.view.bounds.midY,width:1,height:1)
                    root.present(sheet,animated:true)
                }
            case "exportAbort": discardExport(key);ack(true)
            default: ack(false,"未知导出操作")
            }
        } catch { discardExport(key);ack(false,"文件写入失败："+error.localizedDescription) }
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
    private func presenter() -> UIViewController? {
        var current = web?.window?.rootViewController
        while let next = current?.presentedViewController { current = next }
        return current
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        guard let vc = presenter() else { completionHandler(); return }
        let alert = UIAlertController(title:nil,message:message,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"确定",style:.default){_ in completionHandler()})
        vc.present(alert,animated:true)
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let vc = presenter() else { completionHandler(false); return }
        let alert = UIAlertController(title:nil,message:message,preferredStyle:.alert)
        alert.addAction(UIAlertAction(title:"取消",style:.cancel){_ in completionHandler(false)})
        alert.addAction(UIAlertAction(title:"确定",style:.default){_ in completionHandler(true)})
        vc.present(alert,animated:true)
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        guard let vc = presenter() else { completionHandler(nil); return }
        let alert = UIAlertController(title:nil,message:prompt,preferredStyle:.alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title:"取消",style:.cancel){_ in completionHandler(nil)})
        alert.addAction(UIAlertAction(title:"确定",style:.default){_ in completionHandler(alert.textFields?.first?.text)})
        vc.present(alert,animated:true)
    }
    private func smoke(_ view: WKWebView) {
        let js = """
        for(let i=0;i<60;i++){
          if(document.querySelector('#root')?.innerText.trim() && window.DHContext && window.DHUpdate) break;
          await new Promise(r=>setTimeout(r,250));
        }
        let storage=false, database=false, error='';
        try { localStorage.setItem('__dh_smoke','yes'); storage=localStorage.getItem('__dh_smoke')==='yes';localStorage.removeItem('__dh_smoke'); }catch(e){error+=String(e)+'; ';}
        try {
          database=await new Promise((resolve,reject)=>{
            const name='__dh_smoke_'+Date.now(),timer=setTimeout(()=>reject(new Error('IndexedDB timeout')),5000);
            const request=indexedDB.open(name,1);
            request.onupgradeneeded=()=>request.result.createObjectStore('probe');
            request.onerror=()=>{clearTimeout(timer);reject(request.error)};
            request.onsuccess=()=>{
              const db=request.result, tx=db.transaction('probe','readwrite'),store=tx.objectStore('probe');
              store.put('ok','key');const read=store.get('key');let ok=false;read.onsuccess=()=>ok=read.result==='ok';
              tx.oncomplete=()=>{clearTimeout(timer);db.close();indexedDB.deleteDatabase(name);resolve(ok)};
              tx.onerror=()=>{clearTimeout(timer);db.close();reject(tx.error)};
            };
          });
        }catch(e){error+=String(e)+'; ';}
        const root=document.querySelector('#root'),text=root?.innerText.trim()||'';
        const bridge=['saveSettings','sendChat','abortChat','testConnection','openExternal','toast'].every(k=>typeof window.AndroidBridge?.[k]==='function');
        const errors=window.__dhSmokeErrors||[];
        return {pass:!!(text.length&&root.children.length&&storage&&database&&bridge&&window.DHContext&&window.DHUpdate&&!errors.length),rootText:text.slice(0,1000),storage,database,bridge,errors,error};
        """
        view.callAsyncJavaScript(js,arguments:[:],in:nil,in:.page) { result in
            let report: [String:Any]
            switch result {
            case .success(let value): report = value as? [String:Any] ?? ["pass":false,"error":"Invalid smoke report"]
            case .failure(let error): report = ["pass":false,"error":error.localizedDescription]
            }
            do {
                let url=try FileManager.default.url(for:.documentDirectory,in:.userDomainMask,appropriateFor:nil,create:true).appendingPathComponent("ios-smoke.json")
                try JSONSerialization.data(withJSONObject:report,options:[.prettyPrinted,.sortedKeys]).write(to:url,options:.atomic)
            } catch { print("DeepHub smoke report write failed:",error.localizedDescription) }
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if ProcessInfo.processInfo.arguments.contains("--deephub-smoke") { smoke(webView) }
        webView.evaluateJavaScript("document.getElementById('root')?.innerText?.length ?? 0") { value, error in
            print("DeepHub WebView initial render:", value ?? 0, error?.localizedDescription ?? "")
        }
    }
}
