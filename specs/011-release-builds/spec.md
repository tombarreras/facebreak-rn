# Feature Specification: Release builds

**Feature Branch**: `011-android-release` | **Created**: 2026-12-31 | **Status**: Draft

**Input**: D-7 in the [decision log](../../docs/DECISIONS.md): release builds are made and signed in
GitHub Actions, Android first, then iOS. This version of the spec covers Android. iOS is out of scope
until the maintainer has an Apple Developer account, and gets its own requirements here first.

## User Stories

### US1 - Put a build in front of testers (P1)

The maintainer starts the release workflow on `main`, looks at the finished build's summary, approves
it, and finds the build on Google Play's internal testing track.

1. **Given** a `main` commit whose CI gate is green, **When** the maintainer starts the workflow and
   approves the publish job, **Then** a signed app bundle is on the internal testing track.
2. **Given** a commit whose gate is not green, **When** the workflow is started, **Then** it stops
   before building and says why.
3. **Given** the maintainer rejects or ignores the approval, **Then** nothing is signed or uploaded.

### US2 - Find release problems before a release (P2)

A pull request that changes the release files builds and inspects a production app with throwaway keys.
It cannot reach the real signing key or Google Play.

## Requirements

- **FR-001**: The workflow MUST publish only when started by hand on `main`.
- **FR-002**: The upload key and the Play service account MUST be readable only by the publish job, in
  the protected environment `play-release`, which waits for the maintainer's approval.
- **FR-003**: The publish job MUST NOT install or run npm packages or Gradle.
- **FR-004**: The build MUST be the production variant for `arm64-v8a` and `armeabi-v7a`, the ABIs of
  the native app.
- **FR-005**: Before a build can be published, a check MUST confirm: the package name, version code and
  version name; that it is not debuggable; exactly the ABIs of FR-004; no blocked permission; the
  Android licence list; every model of `golden/models.lock.json`; no test-only surface marker and no
  fixture file; 16 KB alignment of every native library; and that the app bundle has the same
  JavaScript as the inspected APK.
- **FR-006**: Version codes MUST rise with every run and stay above the native app's last one, 55. A
  production build reads its code from `FACEBREAK_VERSION_CODE`.
- **FR-007**: Uploads MUST go to the internal testing track only. Promotion to the public, including the
  staged rollout, is done by the maintainer in Play Console.
- **FR-008**: The app bundle contains the private models and this repository is public, so it MUST be
  handed between jobs encrypted, and MUST NOT be kept as a readable artifact.
- **FR-009**: Setting up the keys MUST be documented so that the maintainer enters them directly in
  GitHub, and never in the repository or a chat.

## Success Criteria

- **SC-001**: A pull request that changes the release files produces a signed (throwaway key) production
  bundle that passes every FR-005 check.
- **SC-002**: The first real run puts a build on the internal testing track with one start and one
  approval. This needs the maintainer's keys.

## Assumptions

- **A-1**: The native app's 1.55 (version code 55) is on Google Play, so 55 cannot be reused. The
  rewrite starts at version 1.56.0, and run *n* of the workflow gets version code 100 + *n*. Re-running a
  failed run keeps its code, which is fine because a failed upload does not use it up.
- **A-2**: The build job signs nothing real: Expo's template signs with the public debug key, which the
  publish job strips before signing with the upload key.
- **A-3**: `FACEBREAK_PLAY_PUBLIC_KEY` is a repository secret, not an environment one. The build needs
  it, it can only verify purchases, and it ships inside every copy of the app.
