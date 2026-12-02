# Android release gates

- Source regression is a mandatory reusable workflow called by publish-apk.yml; a failing job prevents the publish job.
- The exact signed APK is verified for hash, package/version and certificate, and its packaged web runtime is tested for context compaction, output limits and provider form behavior.
- The release job restores the same SHA-256-verified APK, creates a draft, downloads and verifies the uploaded bytes, then publishes. COS mirror requires an already published matching release and its own tests.
- Existing releases are not overwritten. Policy-only changes do not trigger APK publishing.
- These are automated software and artifact gates, not physical Android-device or real provider tests. Before customer distribution of a new version, record Android install/update, existing data retention, chat, ZIP import/export and live provider acceptance on a device; if any fail, do not distribute and retain the previous release. No real-device evidence is fabricated.
