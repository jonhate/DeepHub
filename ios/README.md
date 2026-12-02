# DeepHub iOS v1.2.3 port (development preview)

This branch preserves the actual Android v1.2.3 React web runtime rather than rebuilding a lookalike. The Android release, signing key and main branch are untouched. Requires a macOS/Xcode environment for a real iOS build. The web runtime is extracted from the existing SHA-256-verified signed APK.

- Run python3 ios/prepare.py at repository root.
- On macOS: install XcodeGen, then cd ios && xcodegen generate.
- Build the DeepHub scheme in Xcode, choose an iOS simulator, or use a valid Apple development team to sign for a device.
- The iOS shell uses a bundled WebView origin, native HTTPS streaming bridge, local website data storage, Files/share export hook and platform-specific updater notice. No third-party backend receives keys or chats.
- The bridge audit prints the original Android-native calls. The extracted v1.2.3 bridge contract is implemented for saveSettings/sendChat/abortChat/testConnection, openExternal/toast, fetch and download anchors. The bridge has mock-based regression tests; compatibility with actual providers still requires live device testing. The extracted bundle, custom-provider streaming, import/export, Keychain migration, long-history recovery, persistence and WebKit behavior must be exercised on real iOS. App Store review and signing not performed. Do not advertise this as a feature-parity release or signed IPA.
- Bundle identifier com.deephub.ios is provisional. No paid account, release, or distribution change is made by this branch.
