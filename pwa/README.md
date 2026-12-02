# DeepHub PWA v1.2.3 development preview

Retains exact released Android web bundle, including conversation import, context handling, settings and provider UI. Browser adapter implements the original compatible-provider event interface over browser HTTPS fetch. No proxy/server receives chat content or keys. Provider must support CORS; browser networking does not bypass CORS. DeepSeek official real endpoints and live API usage require validation; mock tests are not a real service test. Browser storage can be evicted; users should export regular backups. iOS Safari: share > add to home screen. Service worker caches only packaged static files and never model requests or chat databases. Offline means app shell only, no offline AI. Export uses browser download instead of the native filesystem. iOS/Android builds are separate branches and unchanged. Build: python3 pwa/prepare.py. Test: python3 pwa/test.py after installing Playwright Chromium and WebKit. Deploy dist to HTTPS. This is a noncommercial development preview, not a released customer product.


## Cloudflare Pages — fixed-origin test deployment

No Vercel dependency, custom domain, API proxy or backend is required.
Prefer Direct Upload for the **already-tested** CI artifact (extract the ZIP and upload the directory containing `index.html`, `sw.js`, `manifest.webmanifest`, `_headers`, and `static/`). Create a Pages project in your own Cloudflare account, choose a stable available project name, and retain its assigned `*.pages.dev` origin. Never rename it after customer installation. Do not upload an APK or the outer GitHub artifact wrapper.

Alternative Git integration (after authorizing Cloudflare to access this repository):
- Repository: `jonhate/DeepHub`
- Production branch: `pwa-v1.2.3` (NOT main)
- Framework preset: None
- Root directory: repository root
- Build command: `python3 pwa/prepare.py`
- Build output directory: `pwa/dist`
- No API keys or build secrets.
- Disable automatic deployments until release gates pass; use a dedicated preview deployment for internal verification.

Cloudflare authentication/creation has not been completed by this repository. The production URL is not known until Pages confirms it. Verify actual HTTPS access from mainland China, response headers, service worker installation, real provider CORS/chat, ZIP import/export, and iPhone Safari/Add to Home Screen before customer use. Use a separate disposable browser profile for preview. No customer data on preview URLs, which have distinct origins. If migrating from any prior origin, export ZIP and import on the final stable origin; settings/API keys need separate reconfiguration.
