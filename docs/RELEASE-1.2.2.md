# DeepHub 1.2.2

- Official provider: up to four concurrent independent summary requests; rate-limit backoff on subsequent attempts.
- Reuse compatible 1.2.1 summary cache; preserve completed batches and resume incomplete ones.
- With recovery authorization, use completed summaries plus recent history when some batches fail. Original records remain intact.
- Android package com.ds.mobilechat; versionCode 14; original signing certificate.
- Local regression tests and package integrity checks passed. Real API throughput and full long-history summarization remain unverified. Back up chat data before upgrading; do not uninstall the old version.

SHA-256: `864293672708182038f750077cd7a1eae369cd43a8fe414f647fe90500e6ff5f`
