# Quickstart: validating the foundation amendments

How to prove each part of 009 works. Every planted defect must make the named check fail with its cause
(SC-001), and pass again once removed. Plant in a scratch branch or a working copy, never commit a plant.
Formats and texts: [contracts/](contracts/). Entities: [data-model.md](data-model.md).

## Prerequisites

- Node 24, `npm ci`, `npm run assets:fetch` (read access to `tombarreras/faces-ml-models`).
- For Android scenarios: an Android build environment (CI has one; the Windows dev machine does not
  build Android, so those scenarios are validated in CI or from a downloaded APK).
- `E:\mldata` only for fixture selection (scenario 5).

## 1. Gate extensibility (FR-031, SC-009)

```
npm run verify -- --job static        # same checks as the old static --only list
```
Expected: summary lists typecheck, lint, core-boundary, unit, release-guard, secrets. Plant: add a
definition `demo` to `CHECKS` without a runner → `npm test` fails ("demo has no runner"). Remove it.

## 2. Release guard (US2, FR-007 to FR-013)

```
npm run verify:fast -- --only release-guard
```
Expected `pass`; `artifacts/verify/release-guard/report.json` lists `fake-frame-source`,
`golden-runner`, `test-asset-maps`, each with coverage, test-bundle and production results.

| Plant | Expected failure |
|-------|------------------|
| Let one module through the production alias: in a scratch copy of `metro.config.js`, make `stubFor` return null for `golden-runner.ts` only (as 001's quickstart removes the alias) | `surface golden-runner (001-test-ci-foundation FR-010): marker FACEBREAK_GOLDEN_RUNNER found in production bundle …` |
| Same for each registered surface's module, one plant per surface | names that surface |
| Add `src/testing/new-fake.ts` without a registry entry | `src/testing/new-fake.ts is not registered: …` |
| Add a registry entry whose module does not exist | `… which does not exist: remove it from the registry` |
| Change a marker in `surfaces.json` to `FACEBREAK_NEVER_USED` | `… is not in any of its modules` (pass 1) |

## 3. 16 KB check (US1, FR-001 to FR-004)

In CI (`android-build` job) or locally after `npm run verify -- --only build-android`:
```
npm run verify -- --only native-16kb
```
Expected `pass`; `artifacts/verify/native-16kb/report.md` lists every library, ABI (x86_64 from the APK;
all ABIs from AARs), origin, alignment 16384 or more, `stored`, offset aligned.

Plants (unit tests in `packages/core/src/native/*.test.ts` build these synthetically; repeat once on a
copy of the real APK with `FACEBREAK_RELEASE_PACKAGE`):
| Plant | Expected failure |
|-------|------------------|
| a `.so` with a `PT_LOAD` `p_align` of 4096 | `<lib> (<abi>, <origin>): segment alignment 4096 < 16384` |
| the same library re-zipped DEFLATED | `… stored compressed in <package>; cannot be loaded in place` |
| an APK with no `lib/` entries | `no native libraries found in <package>` |

## 4. 16 KB emulator lane (US1 scenario 5, SC-002)

CI job `android-16kb`: log shows `getconf PAGE_SIZE` = `16384`, then the `smoke` flow (tag `16kb`)
passes, with a recording under the `verify-android-16kb` artifact. SC-002: 19 of 20 consecutive runs on
unchanged main pass (count from `gh run list --workflow ci --branch main`, polling no faster than every
2 minutes).

## 5. Fixtures and references (US3, US4, US5)

```
npm run fixtures:select -- --dataset E:\mldata --models GenderModel2,HairStyleModel4,EyeColorModel3
npm run fixtures:still
npm run fixtures:synthetic
```
Expected: 3 new pipeline fixtures per model, each a full photo (agent checks the contact sheet and each
image, then records the delegated review in research.md). Then record (research A-10, R-7) and run:
```
npm run verify:fast -- --only golden-preflight
npm run golden:e2e-fixtures
```
Expected `pass`; every model at or above its pipeline minimum; the multi-face fixture is clear on every
set; e2e-fixture list printed per model.

| Plant | Expected failure |
|-------|------------------|
| Remove one `gender/pipeline-*` fixture from the manifest | `GenderModel2 has 2 pipeline-level fixtures; at least 3 are required …` |
| Edit a scratch copy of a reference so a multi-face fixture's areas are `[1000, 970]` (planted test data, not committed) | `<fixture> is a near-tie on <set>: faces 1000 and 970 px² are within 5% …` |
| Same with `[1000, 800]` | passes the near-tie rule |
| Remove `faceCount` from one pipeline output | `… has no face census for <fixture> …` |
| Replace `fixtures/synthetic/still/transparent.png` with an opaque PNG and update its checksum | `still/transparent: expected alpha, found no alpha channel` |
| Remove `approvedBy` from a 009 fixture and set the manifest-level one to null in a scratch copy | `<fixture> has no approver` |

Golden on devices: CI `golden-android` (x86_64 set) and `golden-ios` (iOS set) pass with the new
fixtures (SC-003); the comparator skips `still` and excluded fixtures.

## 6. Android caches (US6, SC-005, SC-006)

- Main run after merge: `Save Gradle cache` and `Save ccache` run (or are skipped as exact hits);
  `prune-caches` prints what it kept and deleted.
- Pull request run: both restores report a hit or a restore-key match from main; no save step runs.
- `gh cache list --limit 100`: no cache with a ref other than `refs/heads/main` (except setup-node npm
  caches), total ≤ 8 GB one week after merge.

## 7. iOS cache (US7, SC-007, FR-042)

- Push to main: the iOS job runs in warm mode; on a miss it builds and saves `ios-ccache-…`; on a hit it
  ends within about a minute.
- Pull request (ready): log shows the cache restored and `ccache --show-stats` with a high hit rate; step
  summary line present; the job finishes under 30 minutes in 9 of 10 runs.
- Cold comparison: run the iOS job once with the cache deliberately missing (`workflow_dispatch` with input
  `ios_cache: skip`), and compare `artifacts/golden/ios/report.json` and e2e results with a warm
  run of the same commit: identical outcomes (FR-042).
- No step restores `ios/Pods` (`tests/repo/ci-workflow.test.ts`).

## 8. Gate and documentation

- `gate` on a PR lists `android-16kb`; it fails when that job fails.
- 001 spec has dated amendment notes for SC-003 (after SC-007), FR-006, FR-007, FR-010.
- research.md has the Delegated reviews entries and the A-21 cleanup record.
