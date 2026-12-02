# PWA release gates
Keep https://deephub.pages.dev/ and production branch pwa-v1.2.3. Do not create a new origin.

1. GitHub Actions builds once, checks the packaged runtime and runs Chromium/WebKit, provider mock, ZIP round trip, storage stress and offline tests. All must pass.
2. Only green runs publish a DeepHub-PWA-VERIFIED-<commit> archive with SHA256SUMS and COMMIT. Never deploy diagnostics or a rebuilt copy.
3. prepare.py rejects Cloudflare independent Git builds (CF_PAGES). A failed build does not replace the existing deployment.
4. With the one-time configuration below, CI verifies the exact artifact, deploys a unique preview, checks actual HTTPS asset hashes, browser reload, local storage and offline behavior, then promotes the same artifact to production and repeats smoke tests. A failed production test attempts rollback only to the previous deployment if the failed deployment belongs to this run. Inspect Cloudflare if rollback cannot be verified.
5. Physical iPhone Safari/Home Screen, mainland network and real API/provider tests require external devices/credentials. Record actual acceptance before customer distribution; mock tests are not proof. Never clear customer storage.

## One-time setup
- Cloudflare Workers & Pages > deephub > Settings > Build > Branch control: turn off automatic production deployments and set preview branches to None. Keep production branch pwa-v1.2.3. Existing deployment remains active.
- GitHub Settings > Secrets and variables > Actions: add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN as repository secrets (Cloudflare Pages Edit, account-scoped token). Never paste secrets in chat or commit them.
- Add repository variable PWA_CLOUDFLARE_ENABLED=true only after setup. Push or dispatch the workflow on pwa-v1.2.3. Until then production promotion is skipped.
- Branch protections/required checks are separate repository administration settings; enable them to restrict bypass. This change does not modify account permissions.
- On failure, repair code/tests, never bypass the gate. For manual emergency rollback use Cloudflare Deployments > previous known-good production > Rollback.
