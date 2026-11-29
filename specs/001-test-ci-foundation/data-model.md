# Data Model: Test & CI Foundation

**Feature**: `001-test-ci-foundation` | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

This feature has no database. Its data is committed JSON files, files produced at run time,
and in-memory types in `@facebreak/core`. The exact file formats are in
[contracts/golden-formats.md](contracts/golden-formats.md) and
[contracts/verify-cli.md](contracts/verify-cli.md). This file describes the entities, their
relationships and their validation rules.

```text
ModelFile 1 ──< ReferenceOutput >── 1 Fixture
    │                                   │
    └── listed in ModelsLock            └── listed in FixtureManifest
GoldenRun ──< GoldenResult ──compared with──> ReferenceOutput  ⇒  GoldenFinding
VerifyRun ──< CheckResult ──< ArtifactRef            CiRun ──< CiArtifact
FrameSource ──emits──> Frame
```

---

## ModelFile

A TFLite classifier from the private repository.

| Field | Type | Rules |
|-------|------|-------|
| `name` | string | One of the 14 names in `MODEL_NAMES` (core), e.g. `CharacterFlawsModel3` |
| `fileName` | string | `<name>.tflite` |
| `sha256` | hex string (64) | Must match the downloaded file, or every golden check for it fails |
| `sizeBytes` | integer | > 0 |
| `labels` | string[] | Read from the embedded `labels.txt`. Order = output tensor order. Count must equal the output tensor size |
| `cropMode` | `shoulders` \| `face` \| `eyes` | From the native `FaceBoundingBoxExpander` (research A-10). Used at pipeline level |
| `premium` | boolean | `true` for AncestryModel9 and CharacterFlawsModel3 (constitution). Informational here |

Source of truth: `golden/models.lock.json` (committed). The files themselves are never
committed.

## ModelsLock

| Field | Type | Rules |
|-------|------|-------|
| `source.repo` | string | `tombarreras/faces-ml-models` |
| `source.commit` | hex SHA (40) | Pinned commit that `assets:fetch` downloads from |
| `models` | ModelFile[] | Exactly the 14 models, sorted by name |

## Fixture

A face image used as golden-test input. The image is never committed.

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | `<model-slug>/<level>-<nn>`, e.g. `character-flaws/model-03`. Unique |
| `level` | `model` \| `pipeline` | `model` = pre-cropped held-out image; `pipeline` = full photo |
| `models` | string[] | Models this fixture is used for. A model-level fixture has one model; a pipeline-level fixture may serve several |
| `origin.folder` | string | Dataset folder, e.g. `character_flaws_cropped_test` |
| `origin.fileName` | string | Original file name in that folder |
| `origin.license` | string | `bing-license-filter-unverified` (spec assumption: no per-image licence records) |
| `sha256` | hex string | SHA-256 of the committed-to-private-repo PNG |
| `width`, `height` | integer | Of the PNG; longest side ≤ 512 |

Validation:
- each model has ≥ 5 model-level fixtures (SC-002);
- a fixture file whose SHA-256 differs from the manifest fails like a missing model (FR-013);
- `id`s are stable: re-running selection with the same dataset gives the same manifest.

## SyntheticFixture

A generated, committed image or sequence with no people in it, used by the fake camera in the
smoke flow and in tests.

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | `synthetic/<name>`, e.g. `synthetic/gradient`, `synthetic/sequence-3` |
| `frames` | string[] | PNG paths under `fixtures/synthetic/`, in order. One entry = still image |
| `sha256` | hex string per frame | Checked by unit tests so the generator stays deterministic |

## FixtureManifest

`golden/fixtures.manifest.json`: `{ version, dataset, selectedAt, approvedBy?, fixtures: Fixture[] }`.
`approvedBy` stays empty until the maintainer approves the selection (research A-8).

## ReferenceOutput

What the native Android app produced for one fixture and one model.

| Field | Type | Rules |
|-------|------|-------|
| `fixtureId` | string | Must exist in the manifest |
| `model` | string | Must exist in the lock |
| `level` | `model` \| `pipeline` | |
| `modelSha256` | hex | The model file that produced it. If it differs from the lock, the reference is **stale** |
| `inputSha256` | hex \| null | SHA-256 of the 224x224x3 uint8 input tensor. `null` at pipeline level when no face was found |
| `faceFound` | boolean | Pipeline level only. Model level is always `true` |
| `scores` | `{ [label]: number }` | Every label, rounded to 6 decimals, keys in label order |
| `topLabels` | string[] | All labels sharing the highest score (usually one) |

Stored one file per model and level: `golden/references/<level>/<Model>.json` (or, for an
architecture with its own references, `golden/references/<abi>/<level>/<Model>.json`), with recording
metadata (`recordedAt`, `recorder`, `runtimeVersion`, `device`) at the file level.

## GoldenResult

What the new app produced on a device for one fixture and one model. Same shape as
ReferenceOutput minus the recording metadata, plus `platform` (`android` \| `ios`) and
`durationMs`. Written by the app as `golden-results.json`.

## GoldenFinding (comparator output)

| Field | Type | Rules |
|-------|------|-------|
| `fixtureId`, `model`, `level`, `platform` | | Identify the case |
| `status` | `pass` \| `fail` | |
| `reason` | enum | `top-label-mismatch`, `score-out-of-tolerance`, `missing-result`, `no-face`, `stale-reference`, `model-missing`, `model-checksum-mismatch`, `fixture-missing`, `fixture-checksum-mismatch` |
| `maxAbsDiff` | number | Largest score difference over all labels |
| `worstLabel` | string | Label with that difference |
| `expectedTop`, `actualTop` | string[] / string | |
| `inputHashMatch` | boolean \| null | Diagnostic (research A-5) |

Rules (research 5.5):
- model level: `pass` iff `actualTop ∈ expectedTop` **and** `maxAbsDiff ≤ 0.02`;
- pipeline level: `pass` iff a face was found **and** `actualTop ∈ expectedTop`;
- a preflight failure (`model-*`, `fixture-*`, `stale-reference`) fails the whole golden check
  before any comparison, and names the file and the fix.

## Frame

In-memory, defined in `@facebreak/core` ([contracts/frame-source.md](contracts/frame-source.md)).

| Field | Type | Rules |
|-------|------|-------|
| `width`, `height` | integer | > 0 |
| `data` | `Uint8Array` | RGBA8, length = `width * height * 4` |
| `sequence` | integer | Starts at 0, +1 per frame emitted by this source |
| `timestampMs` | number | Monotonic |
| `sourceId` | string | `camera` or the fixture ID |

## FrameSource (state machine)

```text
idle ──start()──> starting ──first frame──> running ──stop()──> stopped
                     │                         │
                     └──── error ──────────────┘──> failed (error carries fixture name / cause)
```

- `start()` while `running` is a no-op; `stop()` is idempotent.
- A fake sequence with `loop=false` goes to `stopped` after its last frame.
- `failed` is terminal. The UI shows the error screen (testID `frame-source-error`).

## FrameSourceConfig

| Field | Type | Rules |
|-------|------|-------|
| `kind` | `camera` \| `fake` | `fake` is refused when the variant is `production` (FR-006) |
| `fixtureId` | string | Required when `kind = fake` |
| `fps` | number | 1-30, default 5 |
| `loop` | boolean | Default `true` |

## CheckResult (verify)

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | One of the check IDs in [contracts/verify-cli.md](contracts/verify-cli.md) |
| `status` | `pass` \| `fail` \| `flaky` \| `not-run` | `not-run` must carry `reason` |
| `reason` | string? | Required for `fail` and `not-run` |
| `durationMs` | integer | |
| `attempts` | integer | > 1 only for retried device flows |
| `details` | string[] | Paths to logs, reports and artifacts |
| `blockedBy` | string? | Set when a prerequisite check failed |

## VerifyRun

`{ mode: 'fast' | 'full', host: { os, iosAvailable, androidAvailable }, startedAt, finishedAt,
checks: CheckResult[], exitCode }`, written to `artifacts/verify/summary.json`.
`exitCode = 1` iff any check has status `fail`.

## CiArtifact

One uploaded bundle per CI job and platform: `verify-<job>-<run-id>` containing
`artifacts/verify/` (summary, per-check logs), `artifacts/e2e/<platform>/<flow>/<attempt>/`
(screenshots, `recording.mp4`, `device.log`, Maestro output) and
`artifacts/golden/<platform>/` (results, report). Retention 14 days.
