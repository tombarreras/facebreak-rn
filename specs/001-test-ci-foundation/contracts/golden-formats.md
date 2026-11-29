# Contract: Golden-Output File Formats

All committed golden files are UTF-8 JSON, pretty-printed with 2-space indents, object keys in
a fixed order, arrays sorted as stated, and a trailing newline, so every change is reviewable
line by line (FR-011). Numbers are rounded to 6 decimals. Entity rules are in
[data-model.md](../data-model.md).

## `golden/models.lock.json` (committed)

```json
{
  "version": 1,
  "source": { "repo": "tombarreras/faces-ml-models", "commit": "<40-hex>" },
  "models": [
    {
      "name": "AgeModel5",
      "fileName": "AgeModel5.tflite",
      "sha256": "<64-hex>",
      "sizeBytes": 4305328,
      "cropMode": "shoulders",
      "premium": false,
      "labels": ["1", "10", "100", "..."]
    }
  ]
}
```

`models` is sorted by `name` and has exactly 14 entries.

## `golden/fixtures.manifest.json` (committed)

```json
{
  "version": 1,
  "dataset": "E:\\mldata",
  "selectedAt": "2026-11-25T00:00:00Z",
  "approvedBy": null,
  "privateSource": { "repo": "tombarreras/faces-ml-models", "path": "facebreak-rn-fixtures" },
  "fixtures": [
    {
      "id": "character-flaws/model-01",
      "level": "model",
      "models": ["CharacterFlawsModel3"],
      "origin": { "folder": "character_flaws_cropped_test", "fileName": "<original name>", "license": "bing-license-filter-unverified" },
      "file": "character-flaws/model-01.png",
      "sha256": "<64-hex>",
      "width": 360,
      "height": 360
    }
  ]
}
```

`fixtures` is sorted by `id`. `file` is relative to `fixtures/private/` locally and to
`privateSource.path` in the private repo.

## `golden/references/<level>/<Model>.json` (committed)

`<level>` is `model` or `pipeline`. An architecture whose outputs differ has its own set in
`golden/references/<set>/<level>/<Model>.json`: `x86_64` (pipeline level, from the native app
on an x86_64 emulator) and `ios` (pipeline level, from this app on the iOS simulator; written by
`npm run golden:record-ios`, with `recorder` set to `scripts/golden/record-from-results.ts`). A
file there overrides the default file for the same model and level; the golden check picks the
set by platform and device ABI, and preflight checks every set (research A-49, A-50).

```json
{
  "version": 1,
  "model": "CharacterFlawsModel3",
  "level": "model",
  "modelSha256": "<64-hex>",
  "recordedAt": "2026-11-25T00:00:00Z",
  "recorder": "tools/golden-recorder/GoldenReferenceRecorderTest.kt",
  "runtimeVersion": "2.7.0",
  "device": "<Build.MODEL or emulator name>",
  "outputs": [
    {
      "fixtureId": "character-flaws/model-01",
      "inputSha256": "<64-hex>",
      "faceFound": true,
      "topLabels": ["Vain"],
      "scores": {
        "Bossy": 0.011719,
        "Confused": 0.003906,
        "...": 0
      }
    }
  ]
}
```

`outputs` is sorted by `fixtureId`. `scores` keys follow the model's label order and include
every label. At pipeline level, `faceFound: false` entries have `inputSha256: null`,
`topLabels: []` and `scores: {}`.

## `golden-results.json` (produced by the app on a device; not committed)

```json
{
  "version": 1,
  "platform": "android",
  "appVariant": "test",
  "runtime": "react-native-fast-tflite 3.0.1",
  "startedAt": "...",
  "finishedAt": "...",
  "error": null,
  "results": [
    {
      "fixtureId": "character-flaws/model-01",
      "model": "CharacterFlawsModel3",
      "level": "model",
      "modelSha256": "<64-hex of the bundled model>",
      "inputSha256": "<64-hex>",
      "faceFound": true,
      "topLabels": ["Vain"],
      "scores": { "Bossy": 0.011719 },
      "durationMs": 14
    }
  ]
}
```

A non-null `error` (for example a model that failed to load) fails the golden check and is
shown in the report.

## `artifacts/golden/<platform>/report.json` and `report.md` (produced; not committed)

`report.json` is `{ platform, level summaries, findings: GoldenFinding[] }`, with findings sorted
failures first, then by model and fixture. `report.md` is the same data as a table, starting
with one line per failure:

```text
FAIL  CharacterFlawsModel3  character-flaws/model-03  model  score-out-of-tolerance  Vain 0.414063 vs 0.460938 (|diff| 0.046875 > 0.02)
```

## Regeneration (FR-011)

```text
npm run golden:record -- --native <path to facebreak checkout> [--device <adb serial>]
```

The command rewrites `golden/references/**` and the `sha256` fields of
`golden/models.lock.json`, and prints `git diff --stat golden/`. A deliberate change to golden
outputs is committed with a message that says why (Principle IV).
