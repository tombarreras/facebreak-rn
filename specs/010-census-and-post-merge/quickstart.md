# Quickstart: validating 010

How to prove each part of this feature works. Plants are made in a working copy or a scratch copy and
reverted; none is committed. Procedures and formats: [contracts/](contracts/). Entities:
[data-model.md](data-model.md). Results are recorded in `specs/009-foundation-amendments/research.md`
([contracts/ci-validation.md](contracts/ci-validation.md) "Records").

## Prerequisites

- Node 24, `npm ci`, `npm run assets:fetch` (read access to `tombarreras/faces-ml-models` through
  `gh auth`).
- `E:\mldata` for fixture selection; the local clone `C:\projects\tombarreras\faces-ml-models` for
  publishing.
- `gh` logged in with workflow rights on `tombarreras/facebreak-rn` (dispatch, download, cache list).
- Android and iOS builds run only in CI. Dispatched runs on the branch share the `ci-<ref>` concurrency
  group, so dispatch one at a time.

## 1. Local checks (every change)

```
npm run verify:fast
```
Expected: all checks `pass` (`secrets` may be `not-run` locally). New unit tests: `referenceDrift`,
`flowPhases` and the timing verdict, `plantAlignment`, the CI metric parsers.

## 2. Census on the committed references (US1, SC-001, SC-003)

After the census commit ([contracts/recording-round.md](contracts/recording-round.md)):
```
npm run verify:fast -- --only golden-preflight
npm run golden:e2e-fixtures
```
Expected `pass`; every model at or above its pipeline minimum; one clear multi-face fixture.

| Plant (scratch copy, reverted) | Expected failure |
|--------------------------------|------------------|
| Areas of the multi-face fixture set to `[1000, 970]` in one set | `<fixture> is a near-tie on <set>: faces 1000 and 970 px² are within 5% …` |
| Same with `[1000, 800]` | passes the near-tie rule |
| Remove one `gender/pipeline-*` entry from the manifest | `GenderModel2 has 2 pipeline-level fixtures; at least 3 are required …` |
| Remove `faceCount` from one pipeline output | `… has no face census for <fixture> …` |
| Remove `approvedBy` from a 010 fixture and null the manifest-level one | `<fixture> has no approver` |

Also: `git grep -n "CENSUS_RULES_ENABLED = " packages/core/src` shows `true`, and the census commit's
message lists the drift (`npm run golden:drift -- --base origin/main` reproduces it).

## 3. New fixtures in CI (US2, SC-002)

On the pull request: `golden-android` and `golden-ios` pass; their reports list at least 3 pipeline
fixtures for GenderModel2, HairStyleModel4 and EyeColorModel3. `golden-preflight` lists `still/two-faces`
with `faces: 2` met. Every new fixture has a delegated-review entry in 009 research and
`approvedBy: "claude (delegated by tombarreras)"` in the manifest; no image appears in
`git ls-files` (Principle VI).

## 4. 16 KB plants on the real APK (US3, 009 SC-001)

```
gh workflow run ci.yml --ref 010-census-and-post-merge -f plants_16kb=true
```
Expected: `android-build` passes; `artifacts/verify/native-16kb/plants.md` in `verify-android-build`
shows all three plants `fail` with the expected text. A plant that passes fails the step.

## 5. Caches (US3, 009 SC-005, SC-006, FR-035)

- After main's first post-merge run: `gh cache list --limit 100` shows no cache with a ref other than
  `refs/heads/main` (setup-node npm caches excepted); anything left is deleted once by hand and recorded.
- Counted runs: `node scripts/ci/run-metrics.ts --runs <10 ids>`; SC-005 table shows a restore hit or
  prefix match from main and no save on every run.
- On or after 2026-12-08: total ≤ 8 GB; before then recorded as pending with that date.

## 6. iOS cache (US3, 009 SC-007, FR-042)

- Counted runs: SC-007 table, at least 9 of 10 iOS jobs under 30 minutes, with hit rates.
- `gh workflow run ci.yml --ref 010-census-and-post-merge -f ios_cache=skip` on the head commit;
  `artifacts/golden/ios/report.json` and the e2e results match a warm run of the same commit.
- Met: 001 SC-003 has the 009 A-2 amendment note and the iOS `timeout-minutes: 45` comment cites it.
  Not met: plan B applied and measured, both left unchanged, reason recorded.

## 7. iOS flow timings (US4, SC-005)

- Any iOS run: `verify-ios` contains `artifacts/e2e/ios/timings.json` with one entry per attempt and,
  where Maestro's metadata is readable, the phase breakdown; the step summary has the timings line.
- Counted runs: US4 table from `run-metrics.ts`. Every attempt under 3 minutes →
  `IOS_FLOW_TIMEOUT_MS` is `3 * 60_000` and 001 FR-016 has the withdrawal note; otherwise it stays
  `6 * 60_000` and 001 FR-016's note records the longest attempt and its main phase.
- Android timings are recorded the same way; Android's ceiling is unchanged.

## 8. Documentation

- 001 spec: dated notes on FR-007 (new pipeline fixtures, per-fixture approver, still level; 009 FR-044),
  FR-016 (section 7) and, if met, SC-003 (section 6).
- 009 research: every record listed in [contracts/ci-validation.md](contracts/ci-validation.md), each
  with dates and run IDs; 009 tasks T040, T045, T046, T053, T054, T077, T079 to T081, T089 and T094
  point to their outcomes.
