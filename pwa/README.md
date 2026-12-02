# DeepHub PWA v1.2.3 development preview

Retains exact released Android web bundle, including conversation import, context handling, settings and provider UI. Browser adapter implements the original compatible-provider event interface over browser HTTPS fetch. No proxy/server receives chat content or keys. Provider must support CORS; browser networking does not bypass CORS. DeepSeek official real endpoints and live API usage require validation; mock tests are not a real service test. Browser storage can be evicted; users should export regular backups. iOS Safari: share > add to home screen. Service worker caches only packaged static files and never model requests or chat databases. Offline means app shell only, no offline AI. Export uses browser download instead of the native filesystem. iOS/Android builds are separate branches and unchanged. Build: python3 pwa/prepare.py. Test: python3 pwa/test.py after installing Playwright Chromium and WebKit. Deploy dist to HTTPS. This is a noncommercial development preview, not a released customer product.


## Cloudflare Pages — gated deployment

See [RELEASE-GATES.md](RELEASE-GATES.md). Independent Git builds are refused. Only verified CI artifacts may be deployed; retain the current origin.
