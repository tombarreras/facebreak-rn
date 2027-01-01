# Implementation Plan: Release builds (Android)

**Spec**: [spec.md](spec.md) | **Date**: 2026-12-31

## Approach

`.github/workflows/release-android.yml` has two jobs.

| Job | Runs | Can read |
|-----|------|----------|
| `build` | by hand on `main`, and on pull requests that change the release files | the assets token, the Play public key |
| `publish` | by hand on `main` only, after approval in `play-release` | also the upload key and the Play service account |

- `scripts/release/build-android.ts`: production prebuild, then `bundleRelease` and `assembleRelease` in
  one Gradle run. The APK exists only to be inspected, because `aapt2` and the existing checks read
  APKs, not app bundles.
- `scripts/release/inspect.ts`: the FR-005 checks, reusing the verify harness's functions.
- `scripts/release/sign-bundle.sh`: strips the debug signature, signs with `jarsigner`, verifies. Pull
  requests run it with a throwaway key.
- `scripts/release/play-upload.ts`: the Play Developer API with Node built-ins only (FR-003). The track
  is a constant, not an option (FR-007).

No third-party action or package handles the signing key. EAS Build and local builds were considered
and turned down in D-7.

## Constitution Check

| Principle | Result |
|-----------|--------|
| I. Spec First | This spec, plan and tasks come before the code. PASS |
| II. Pure TypeScript Core | No app logic changes. PASS |
| III, IV. Camera, golden tests | Unchanged; FR-005 checks that the locked models are the ones shipped. PASS |
| V. Maestro | Nothing user-facing. The release build itself is checked on real devices in roadmap step R6. PASS |
| VI. No secrets | Keys live only in GitHub's encrypted secrets. PASS |
| Release & Migration | Same application ID and signing, version code above the native app's, staged rollout stays with the maintainer. PASS |
