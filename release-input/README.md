# Signed APK release input

This directory is an explicitly staged, already-signed APK publishing input. Never upload the signing key, password, customer data, or API keys.

1. Test a signed APK on a device and against a real API. Confirm the package name and certificate remain unchanged.
2. Update release.json with tag, filename, versionCode and SHA-256. Add the matching APK in this directory on main.
3. The workflow verifies the exact SHA-256, certificate, package, versionName and versionCode. It creates a draft, downloads and checks the asset, then publishes a stable release. Existing releases are never overwritten.
4. Check the Actions run, Releases/latest API, and the old client's update dialog. A missing APK is an explicit skip, not a release success. Drafts from a failed run require inspection before retry.
5. Signed binaries are committed only as a staging mechanism; use a dedicated release artifact store or direct gh release upload for long-term builds if repository size grows.

1.1.8 is an urgent native DeepSeek output budget fix. Local regression tests and signature checks passed; live API and Android real-device checks are pending. The manifest alone cannot publish anything.
