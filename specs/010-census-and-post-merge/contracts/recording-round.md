# Contract: recording round and census switch-on

Delivers 009 FR-014 to FR-016, FR-019 to FR-026 and the `still/two-faces` part of FR-027 (this spec
FR-001, FR-002, FR-005). Decisions: [research.md](../research.md) R-1, R-2, A-6 to A-10. Reference and
manifest formats are 009's (`specs/009-foundation-amendments/contracts/golden-amendments.md`).

## Commands

| Step | Command | Output taken |
|------|---------|--------------|
| select | `npm run fixtures:select -- --dataset E:\mldata --models GenderModel2,HairStyleModel4,EyeColorModel3` | manifest entries, private images |
| re-select | same, with `--census <references dir or results.json>` | skips near-tie and faceless photos, printing each skip |
| still | `npm run fixtures:still -- --face character-flaws/pipeline-01 --dataset E:\mldata --two-faces <pipeline fixture id>` (regenerates the unchanged `still/50mp` too) | `still/two-faces` image and entry |
| publish | `npm run fixtures:publish` to a branch of `tombarreras/faces-ml-models`, merged by pull request | new `source.commit` for `golden/models.lock.json` |
| arm64 | `gh workflow run record-references.yml --ref 010-census-and-post-merge -f set=arm64` then `gh run download <id> -n references-arm64` | `golden/references/pipeline/*.json` only (A-8) |
| x86_64 | same with `-f set=x86_64`, artifact `references-x86_64` | `golden/references/x86_64/pipeline/*.json` |
| iOS | `gh workflow run ci.yml --ref 010-census-and-post-merge`, `gh run download <id> -n verify-ios`, `npm run golden:record-ios -- --results <dir>/golden/ios/results.json --device "<simulator>"` | `golden/references/ios/pipeline/*.json` |
| drift | `npm run golden:drift -- --base origin/main` | Markdown list for the commit message |
| check | `npm run verify:fast -- --only golden-preflight` | `pass` with census rules on |

## `golden:drift` (new)

```
npm run golden:drift -- --base <git ref> [--tolerance 0.02]
```

- Compares every file under `golden/references/` that differs from `<git ref>` (added files compare
  against nothing).
- Prints, per file, the entries of [data-model.md](../data-model.md) "Reference drift entry": scores
  moved by more than the tolerance, top labels changed, `faceFound` flips, input hash changes, census
  changes between two census-bearing files, outputs added or removed.
- Ends with one summary line: `N values moved by more than 0.02 in M files` or
  `no value moved by more than 0.02`.
- Exit code 0 always (it reports; it does not gate). An unreadable or invalid reference file exits 1
  naming the file.

## The census commit

One commit on the feature branch, containing exactly:
- the re-recorded `golden/references/pipeline/`, `x86_64/pipeline/` and `ios/pipeline/` files
  (existing and new models);
- `CENSUS_RULES_ENABLED = true` in `packages/core/src/golden/preflight.ts`
  (`packages/core/build/` is not tracked);
- any `pipelineExcluded` flags found necessary in R-1 step 5.

Its message names the recording runs (run IDs and devices) and carries the `golden:drift` list
(Principle IV). After it, `golden-preflight` passes locally and `golden-android` and `golden-ios` pass in
CI. Before it, no pushed commit sets the flag to true.

## Partial path (FR-005)

If the arm64 recording cannot run (two failed attempts, or the emulator cannot boot): the branch reverts
the manifest commit, records x86_64 and iOS against the 001 manifest, and commits those two sets with
`CENSUS_RULES_ENABLED = false`. The feature's result is `blocked` with:

> Record the arm64 default set: attach the arm64 phone (SM-A546U1) and run
> `npm run golden:record -- --native <facebreak checkout>` (009 research A-10).

## Preflight messages relied on

Unchanged from 009 (`census-missing`, `near-tie`, `no-multi-face`, `unapproved-fixture`, the pipeline
minimum message). The plants in [quickstart.md](../quickstart.md) §2 check each of them on the committed
references.
