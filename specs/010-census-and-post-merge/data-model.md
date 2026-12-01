# Data model: Face census, new pipeline fixtures and post-merge validation

Most entities are 009's, used unchanged: the fixture manifest entry, the reference file and its census
fields, the still-image entry and the preflight finding are defined in
`specs/009-foundation-amendments/data-model.md` and `contracts/golden-amendments.md`. This file lists
only what 010 adds or how it fills 009's entities.

## Filled 009 entities

### Pipeline fixture (manifest entry, `golden/fixtures.manifest.json`)

New entries: `gender/pipeline-01..03`, `hair-style/pipeline-01..03` (id prefix as the selector names it),
`eye-color/pipeline-01..03`, and the two-face fixture (id from its model's numbering, R-6).

| Field | Rule in 010 |
|-------|-------------|
| `level` | `pipeline` |
| `models` | the model whose originals folder it comes from; existing pipeline fixtures also gain `GenderModel2` and `HairStyleModel4` where the selector adds them (009 FR-024) |
| `origin.folder` | `gender`, `features-hair`, `features` (EyeColorModel3, 009 A-9) |
| `approvedBy` | `"claude (delegated by tombarreras)"` on every new entry; existing entries keep inheriting the manifest-level `tombarreras` |
| `pipelineExcluded` | set only on an existing fixture found to be a near-tie (R-1 step 5), `{ reason }` naming set and areas |

Validation (preflight, census rules on): each model has at least `MIN_PIPELINE_FIXTURES` non-excluded
pipeline fixtures; every pipeline fixture has an effective approver; at least one fixture is a clear
multi-face fixture on every set.

### Still entry `still/two-faces`

`level: still`, `sharesFileWith: <the two-face pipeline fixture id>`, `property: { faces: 2 }`,
`approvedBy` as above, `purpose` naming 004's two-face scenario. Its `faces` property is checked against
the census of the shared pipeline fixture (009 R-11).

### Pipeline reference output (census)

Every output in `golden/references/pipeline/`, `golden/references/x86_64/pipeline/` and
`golden/references/ios/pipeline/` carries `faceCount` (integer ≥ 0) and `faceAreas` (0 to 2 integers,
descending, `length == min(faceCount, 2)`), consistent with `faceFound` (`faceFound == faceCount > 0`).
Model-level files are unchanged (research A-8).

### `CENSUS_RULES_ENABLED`

`packages/core/src/golden/preflight.ts`. State transition, exactly once: `false` → `true`, in the commit
that adds the census-bearing references of all three sets (FR-002). It never goes back to `false`.

## New entities

### Reference drift entry (R-2)

Output of `referenceDrift(before, after, tolerance)`; one per difference.

| Field | Type | Notes |
|-------|------|-------|
| `file` | string | reference file path |
| `fixtureId`, `model` | string | |
| `kind` | `score` \| `top-label` \| `face-found` \| `input-hash` \| `added` \| `removed` \| `census` | `census` only between two census-bearing files (see below) |
| `label` | string? | for `score` |
| `before`, `after` | number \| string \| boolean \| null | |
| `delta` | number? | for `score`; listed only when `|delta| > tolerance` |

Census fields appearing for the first time are not drift (they did not exist before); a census that
changes between two census-bearing files is reported as kind `census`.

### Flow attempt timing (R-5)

One per Maestro attempt, written to `artifacts/e2e/<dir>/timings.json` as
`{ platform, limitMs, flows: [{ flow, attempts: [FlowAttemptTiming] }] }`, where `limitMs` is the
harness ceiling in force for that platform (contracts/flow-timings.md).

| Field | Type | Notes |
|-------|------|-------|
| `attempt` | integer ≥ 1 | |
| `startedAt` | ISO 8601 string | |
| `durationMs` | integer | wall clock of the `maestro test` process |
| `status` | `pass` \| `fail` \| `timeout` | |
| `phases` | object? | `driverMs` (start to first command), `launchMs` (`launchApp`), `coldStartMs` (first wait for `main-screen`), `restMs`; absent when Maestro's metadata is unreadable (A-12) |

Verdict: `allUnder(limitMs)` is true when every attempt of every flow has `durationMs < limitMs`.

### Counted run (FR-006)

One per full CI run that counts toward 009 SC-005, SC-007 and US4; recorded in 009 research.

| Field | Notes |
|-------|-------|
| `runId`, `date`, `headSha`, `event` (`pull_request` or re-run) | |
| `androidBuild` | Gradle restore (`exact` \| `prefix` \| `miss`), ccache restore (same), saves skipped (bool), minutes |
| `ios` | minutes, ccache hit rate, under 30 (bool) |
| `iosFlows` | longest attempt (s), all attempts under 3 minutes (bool) |
| `counted` | false with a note for cancelled or recording runs (A-9, A-13) |

Validation: exactly 10 counted runs, consecutive in the window after the final code is pushed.

### Plant record

One row per planted defect in 009 research "Planted failures": area, plant, result (check id, status,
message), date, and the run ID when it ran in CI. Plants are never committed.

### Cache measurement

Date, `gh cache list` totals (count, total size), caches deleted by the prune step and by hand (key, ref,
size), and the SC-006 verdict (`≤ 8 GB` or `pending until 2026-12-08`).
