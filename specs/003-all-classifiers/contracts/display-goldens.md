# Contract: Display-Text Goldens

Extends 001's [golden-formats.md](../../001-test-ci-foundation/contracts/golden-formats.md). Design:
[research.md](../research.md) §5 and §6.

## `golden/display/cases.json` (committed, generated)

Written by `displayGoldenCases()` (core, `packages/core/src/golden/display-cases.ts`) via
`npm run golden:display-cases`; the recorder's input. Canonical JSON (2-space indent, fixed key
order, trailing newline).

```json
{
  "version": 1,
  "generatedFrom": { "modelsLockSha256": "<64-hex>", "references": "golden/references/{model,pipeline}" },
  "cases": [
    {
      "id": "hair-color/synthetic/a71-blond-red",
      "classifier": "hair-color",
      "source": "synthetic",
      "locale": "en-US",
      "form": "masculine",
      "vectors": { "HairColorModel8": [["Bald", 0], ["Black", 0.01], ["Blond", 0.55], ["...", 0]] }
    }
  ]
}
```

- `cases` sorted by `id`, then `locale`, then `form`. IDs: `<classifierId>/<source>/<name>`;
  model/pipeline cases also carry `"fixtureId"`.
- `vectors` lists every label of each model in model label order (Emotions: the two labels that
  survive `topLabels`, as native passes `take(2)`). Every score is a float32 printed as the shortest
  decimal that `Math.fround` maps back to itself; the parser rejects any other value.
- Locales: every case in `en-US`; in `es` too, with both forms for gendered classifiers.

## `golden/display/<classifierId>.json` (committed, recorded)

```json
{
  "version": 1,
  "classifier": "hair-color",
  "recordedAt": "2026-12-18T00:00:00Z",
  "recorder": "tools/golden-recorder/DisplayGoldenRecorderTest.kt",
  "native": { "repo": "tombarreras/facebreak", "commit": "<40-hex>" },
  "jdk": "17.0.x",
  "outputs": [
    { "id": "hair-color/synthetic/a71-blond-red", "locale": "en-US", "form": "masculine",
      "nativeLines": ["Strawberry Blond (62% Blond / 38% Red)"] }
  ]
}
```

`outputs` has exactly one entry per case of that classifier in `cases.json`, same order. Lines are the
native strings unmodified (including `NaN` if native produced it; the comparator handles D6).

## Recording

```text
npm run golden:display-cases                                   # regenerate cases.json (core only)
npm run golden:record-display -- --native <facebreak checkout> # local, needs JDK 17 + Android SDK
gh workflow run record-references.yml -f set=display           # CI: uploads artifact references-display
```

The script clones the native checkout into a temp directory (the native repository is never changed),
copies the recorder into `app/src/test/java/.../ml/`, runs
`gradlew :app:testDebugUnitTest --tests com.thomasjbarrerasconsulting.faces.ml.DisplayGoldenRecorderTest
-Dfacebreak.displayCases=<abs path> -Dfacebreak.displayOut=<abs path>`, converts the raw output to the
files above, and prints `git diff --stat golden/display`. A deliberate text change is committed with a
message that names it (Principle IV).

## Comparison (FR-022, FR-024)

```ts
export type DisplayException = 'D5-face-shape-slightly-space' | 'D6-empty-or-non-finite';
export function expectedLines(c: DisplayGoldenCase, nativeLines: readonly string[], ctx: DisplayContext):
  { lines: string[]; applied: DisplayException[] };
export function compareDisplay(expected: readonly string[], actual: readonly string[]):
  { equal: true } | { equal: false; index: number; expected: string | undefined; actual: string | undefined };
```

- `D5`: only on `face-shape` cases, only the line that starts with the localized `Slightly:` prefix and
  has no space before its final `(`; inserts one space.
- `D6`: when `nativeLines` is empty or any line contains `NaN`, `∞` or `�`, the expected result is
  the classifier's FR-023 line alone.
- No other transformation exists. Each exception has unit tests that it does not fire on other input.

Failure message (one per failing case, all collected before the test fails):

```text
display golden mismatch: classifier=hair-color case=hair-color/synthetic/a71-blond-red locale=es form=masculine
  vectors: HairColorModel8 Blond=0.55 Red=0.33 ...
  line 0: expected "Rubio fresa (62 % Rubio / 38 % Rojo)" got "Rubio fresa (63 % Rubio / 38 % Rojo)"
```

## Gate

- `tests/golden/display.test.ts` runs in `npm test` (verify `unit` check, CI `gate`).
- `tests/golden/display-coverage.test.ts`: every model-level and default-set pipeline reference row
  with a face has a case with identical float32 scores; `cases.json` equals a fresh
  `displayGoldenCases()` output; every recorded file matches `cases.json` one-to-one; every A.7.1,
  A.7.2, A.8.1 entry and every A.10 label is reached by at least one case (SC-002).
- Mutation check (US2 Independent Test): changing Ancestry's `0.0625` to `0.06` makes the suite fail
  with the message above (done once by hand in the implement stage and recorded in research.md).
