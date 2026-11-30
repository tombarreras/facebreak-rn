# Contract: CI amendments

Changes to 001's [ci-gate.md](../../001-test-ci-foundation/contracts/ci-gate.md) and
`.github/workflows/ci.yml`. Covers FR-004, FR-005, FR-006, FR-032 to FR-042. Decisions: research R-3,
R-8, R-9, A-7, A-21.

## Jobs

| Job | Runner | Needs | Timeout | Runs | Change |
|-----|--------|-------|---------|------|--------|
| changes | ubuntu-24.04 | – | 5 | always | none |
| static | ubuntu-24.04 | – | 15 | always | `--job static` |
| android-build | ubuntu-24.04 | changes | 30 | not docs-only | `--job android-build` (adds `native-16kb`); main-only cache saves; ccache key per lock; prune step on main |
| android | ubuntu-24.04 | android-build | 30 | not docs-only | `--job android` |
| **android-16kb** (new) | ubuntu-24.04 | android-build | 30 | not docs-only | API 35 `google_apis_ps16k` x86_64 emulator; `--job android-16kb`; artifact `verify-android-16kb` |
| ios | macos-26 | changes | 45 | PR ready, dispatch: full; **push to main: warm mode** | Pods cache removed; ccache + CocoaPods cache; ccache stats; `--job ios` |
| gate | ubuntu-24.04 | changes, static, android-build, android, android-16kb, ios | 2 | always | requires `android-16kb` like `android` |

`gate.ts`: `android-16kb` must be `success`, except when docs-only (skipped). A `not-run` 16 KB result
makes the job succeed with a warning annotation only when the emulator could not start (FR-005: the
report says `not-run`, never `pass`); the static `native-16kb` check still gates in `android-build`. "Could not start" means no verify step
wrote `artifacts/ci/android-16kb-emulator-started` (written once `getconf PAGE_SIZE` answers); a verify
run that started and then crashed or timed out without a summary fails the job. Every emulator wait is
bounded so both verify steps fit in the 30-minute limit.

## Cache rules

Every `actions/cache/save` step has `if: always() && github.ref == 'refs/heads/main' && <no exact hit>`.
No `actions/cache` (combined restore+save) step remains. Keys are in
[../data-model.md](../data-model.md), "Build cache".

### Prune step (main only)

`node scripts/ci/prune-caches.ts --keep <key>[,<key>…] --prefixes gradle-,ccache-,ios-` with
`GH_TOKEN: ${{ github.token }}` and job permission `actions: write`. Lists caches (`GET
/repos/{owner}/{repo}/actions/caches`, paginated) and deletes (`DELETE …/caches/{id}`): caches with the
owned prefixes whose key is not kept, and caches on any ref other than `refs/heads/main`. Prints what it
deleted and the total size before and after. Failure to prune warns; it never fails the job.

## iOS job

1. Select Xcode 26 (unchanged); print `xcodebuild -version`; compute `XCODE_VERSION` (e.g. `26.6`).
2. `brew install ccache`; `CCACHE_*` env as in research R-9; `FACEBREAK_IOS_CCACHE=1`.
3. Restore `ios-ccache-…` and `ios-pods-…` (exact keys). `workflow_dispatch` gains an input
   `ios_cache` (`use` default, `skip`); `skip` bypasses both restores, for the cold-vs-warm comparison
   (FR-042, SC-007 cold limit).
4. **Warm mode** (push to main): if both caches hit, finish (nothing to save). Otherwise run
   `npm run verify -- --only build-ios --platform ios`, then save the missed caches.
5. **Full mode** (PR ready, dispatch): `ccache --zero-stats`; `npm run verify -- --job ios`;
   `ccache --show-stats --verbose`; step summary line `iOS ccache: <hits> hits, <misses> misses
   (<rate>%), cache <restored|missed>`. Never saves.

## Recording workflow (`record-references.yml`)

`workflow_dispatch` only; never runs on PRs or pushes. Jobs: `record-x86_64` (ubuntu-24.04, KVM, API 35
`google_apis` x86_64) or `record-arm64` (ubuntu-24.04-arm, API 35 `google_apis` arm64-v8a); 60-minute
timeout. Uses `FACEBREAK_ASSETS_TOKEN` to fetch models and fixtures; checks out
`tombarreras/facebreak` read-only at `native_ref`; uploads `references-<set>` (JSON only, 14-day
retention). It does not commit or push.

## Tests (`tests/repo/ci-workflow.test.ts`)

- No cache save step without the main-only condition; no combined `actions/cache` step.
- No step restores `ios/Pods`.
- Each verify step uses `--job` (except the iOS warm step's `--only build-ios`).
- `gate` needs `android-16kb`; `android-16kb` uses target `google_apis_ps16k`.
- The iOS cache key contains the Xcode version, the arch and the lock hash.
- Existing 001 assertions (pinned SHAs, encrypted APK only) still hold.

## 001 amendments (FR-041, FR-044)

When SC-007 holds (9 of 10 warm PR iOS runs under 30 minutes), 001 spec SC-003 gets a dated note:
"Amended 2026-MM-DD by 009: every CI job finishes in under 30 minutes with a warm cache; a cold iOS run
finishes in under 45 minutes." The iOS `timeout-minutes` stays 45, and its comment cites the amendment.
001 FR-006, FR-007 and FR-010 get dated notes pointing to the registry, the fixture additions and the
census respectively.
