# Quickstart: Validating All Classifiers, Display Rules & Golden Parity

Run from the repository root on the Windows dev machine unless noted. Device runs (Android emulator,
iOS simulator) happen in CI. Contracts: [contracts/](contracts/); entities: [data-model.md](data-model.md).

## Prerequisites

- `npm ci`; `npm run assets:fetch` (models and private fixtures; needs `FACEBREAK_ASSETS_TOKEN`).
- For recording only: the native checkout `C:\projects\tombarreras\facebreak` (read-only), or the
  `record-references` workflow.

## 1. Core rules and goldens (no device)

| Step | Command | Expected |
|---|---|---|
| Type check, lint | `npm run typecheck`, `npm run lint` | clean |
| Rule unit tests | `npx jest packages/core/src/classifiers` | every Appendix A branch, boundary and table entry passes (SC-002) |
| Percent formatter | `npx jest packages/core/src/i18n/percent` | half-even ties, `es` no-break space, non-finite throws |
| Display goldens | `npx jest tests/golden/display` | 100 % of cases equal, D5/D6 counts printed (SC-001) |
| Golden coverage | `npx jest tests/golden/display-coverage` | every reference row and table entry covered; `cases.json` fresh |
| Model/pipeline goldens unchanged | `git diff --stat main -- golden/references` | empty (FR-025, SC-003) |

**Mutation check** (US2): change `0.0625` to `0.06` in `rules/ancestry.ts`, run
`npx jest tests/golden/display`: fails naming `ancestry`, the case, locale, form, the vector and the
first differing line (contracts/display-goldens.md). Revert.

## 2. Recording display goldens (when cases or native change)

```text
npm run golden:display-cases
gh workflow run record-references.yml -f set=display
gh run download <run id> -n references-display -D golden/display
git diff --stat golden/display
```

Expected: one file per classifier, one output per case; the recorder ran against the pinned native
commit. Review per research.md § Delegated reviews before committing.

## 3. Strings

```text
npm run i18n:import-display -- --native C:\projects\tombarreras\facebreak
git diff --exit-code packages/core/src/i18n/
```

Expected: no diff (the committed tables equal a fresh import).

## 4. Full gate

```text
npm run verify            # typecheck, lint, Jest (incl. display goldens), core boundary, release guard, ...
```

In CI (pull request): model and pipeline goldens on Android and iOS, and every Maestro flow on both
platforms.

## 5. End-to-end scenarios (CI, both platforms)

| Flow | Story | What proves it |
|---|---|---|
| `classifiers-free.yaml` | US1, US4, SC-004 | each free classifier's pattern within 2 s; framing line on every result |
| `classifiers-parity.yaml` | US2 | the computed native first line on stable fixtures |
| `classifiers-premium.yaml` | US3, US4, SC-004, SC-005, SC-007 | markers, locked choice keeps Age and counts a premium request; each premium result within 2 s; Ancestry line only on Ancestry |
| `classifier-persistence.yaml` | US5, SC-006 | Emotions restored after relaunch; Age after clear; locked saved premium → Age |
| `classifiers-spanish.yaml` | US6 | `Femenina (` / `Masculino (`; feminine Character line |

Expected-line refresh after a reference re-record: `npm run golden:e2e-lines`, update the flows,
`npx jest tests/repo/e2e-flows` passes.

## 6. Manual spot checks (optional, test build on a phone)

- `adb shell am start ... --es locale es --es entitlement premium` with the fake camera: cycle all 11
  classifiers; every result has the framing line; TalkBack reads "Ancestry, premium" for a locked
  entry under `entitlement free`.
- Kill and relaunch: the last free classifier is selected.
