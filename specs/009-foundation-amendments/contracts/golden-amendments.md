# Contract: golden format amendments

Additions to 001's [golden-formats.md](../../001-test-ci-foundation/contracts/golden-formats.md).
Covers FR-014 to FR-030. Decisions: research R-5, R-6, R-7, R-11, A-11 to A-17. Every addition is
optional in the JSON schema version 1 except where a rule below makes it required for a level.

## `golden/fixtures.manifest.json`

New optional fields per fixture: `approvedBy`, `pipelineExcluded`, and for level `still`: `property`,
`purpose`, `sharesFileWith`. New level `still`. Example entries:

```json
{ "id": "gender/pipeline-01", "level": "pipeline", "models": ["GenderModel2"],
  "origin": { "folder": "gender", "fileName": "Female/<uuid>.jpg", "license": "bing-license-filter-unverified" },
  "file": "gender/pipeline-01.png", "sha256": "…", "width": 512, "height": 384,
  "approvedBy": "claude (delegated by tombarreras)" }

{ "id": "still/50mp", "level": "still", "models": [],
  "origin": { "folder": "derived", "fileName": "age/pipeline-01.png upscaled 8700x5800 lanczos3 q90", "license": "bing-license-filter-unverified" },
  "file": "still/50mp.jpg", "sha256": "…", "width": 8700, "height": 5800,
  "property": { "minPixels": 50000000 }, "purpose": "004: a 50 MP photo is shown and classified",
  "approvedBy": "claude (delegated by tombarreras)" }
```

`fixtures/synthetic/synthetic.json` entries may carry `property` and `purpose` too.

## Reference outputs and golden results

Pipeline-level outputs (references) and results (`golden-results.json`) gain:

```json
{ "fixtureId": "face-shape/pipeline-01", "faceFound": true, "faceCount": 1, "faceAreas": [40401], "…": "…" }
```

Writers: `GoldenReferenceRecorderTest.kt` (from `faces` it already lists), `scripts/golden/record.ts`
(raw → reference), `src/testing/golden-runner.ts` and `scripts/golden/record-from-results.ts`. The
raw recorder output carries the same two fields per row.

## Preflight additions (`golden-preflight`; new `reason` values)

| Reason | Rule | Message (shape) |
|--------|------|-----------------|
| `too-few-pipeline-fixtures` | non-excluded pipeline fixtures per model ≥ `MIN_PIPELINE_FIXTURES` | `<Model> has <n> pipeline-level fixtures; at least <min> are required: run npm run fixtures:select -- --models <Model>` |
| `census-missing` | every pipeline output in every set has `faceCount` and `faceAreas` consistent with `faceFound` | `<file> has no face census for <fixture>; re-record (README, Golden tests)` |
| `near-tie` | no non-excluded pipeline fixture is a near-tie in any set | `<fixture> is a near-tie on <set>: faces <a1> and <a2> px² are within 5%; exclude it or select another photo` |
| `no-multi-face` | ≥ 1 non-excluded pipeline fixture is clear multi-face in every set | `no pipeline fixture has a largest face ≥ 20% larger than the next on every platform` |
| `unapproved-fixture` | each fixture's effective `approvedBy` is non-null | `<fixture> has no approver` |
| `still-property` | each still fixture has its property (measured with sharp: EXIF orientation tag, width×height, alpha channel present, decode throws; `faces` from the census of the pipeline fixture it shares a file with) | `<fixture>: expected <property>, found <measured>` |

Unchanged: model-level minimum of 5, checksums, stale and coverage checks. `referenceCoverage`
ignores `still` and excluded fixtures.

## Golden runner and comparator

- Skip `still` fixtures and fixtures with `pipelineExcluded`.
- Pipeline level uses the largest face (001 rule, same as 002 FR-041's core selection); census is
  recorded from the full list of faces.
- The comparator does not compare census values between results and references (detector output
  differs between builds); census is checked by preflight against the committed references only.

## Selector (`npm run fixtures:select`)

```
npm run fixtures:select -- --dataset E:\mldata [--models GenderModel2,HairStyleModel4,EyeColorModel3]
                           [--census <golden-results.json | golden/references dir>]
```

- Keeps every fixture of models not listed in `--models` byte for byte.
- Strips `body_`, `shoulders_`, `face_`, `eyes_` before matching originals (A-8); EyeColorModel3 reads
  originals from `features` (A-9).
- With `--census`, skips candidates whose census is a near-tie or has no face, printing
  `skip <folder>/<file>: <reason>` (FR-018).
- Exits 1 listing the folders searched when a model stays below its minimum (US4 scenario 5).

## Margins (core, derived)

`topLabelMargin(output)`, `e2eFixtures(manifest, referenceSets, model)`: the fixtures 003's flows may use
(margin > 0.02 in every set). `npm run golden:e2e-fixtures` prints them per model.

## Recording (`.github/workflows/record-references.yml`)

Manual, `workflow_dispatch` with input `set` (`x86_64` | `arm64`) and `native_ref` (commit of
`tombarreras/facebreak`, default pinned in the workflow). Artifact `references-<set>` contains only
`golden/references/**` JSON and `golden/models.lock.json` (arm64 only). See research R-7 and A-10.
