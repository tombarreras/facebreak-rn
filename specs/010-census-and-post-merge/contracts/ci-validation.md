# Contract: CI validation (16 KB plants, caches, counted runs)

Delivers this spec's US3 (009 FR-035, FR-041, FR-042, SC-001's 16 KB plants, SC-005 to SC-007) and the
CI-only sections of 009 T094. Decisions: [research.md](../research.md) R-3, R-4, R-7, A-11, A-13, A-14.
009's CI contract (`specs/009-foundation-amendments/contracts/ci-amendments.md`) is unchanged except for
the one input below.

## `ci.yml` input `plants_16kb`

```yaml
on:
  workflow_dispatch:
    inputs:
      ios_cache: …            # unchanged
      plants_16kb:
        description: Run the 16 KB planted failures on a copy of the APK (009 SC-001)
        type: boolean
        default: false
```

- Step in `android-build`, after `verify --job android-build`, with
  `if: github.event_name == 'workflow_dispatch' && inputs.plants_16kb`.
- Runs `node scripts/verify/native-16kb-plants.ts`. Pull request and push runs never run it;
  `tests/repo/ci-workflow.test.ts` asserts the condition.
- No new artifact and no plaintext APK upload: `plants.md` goes into the existing `verify-android-build`
  artifact (`artifacts/verify/native-16kb/`), and the planted copies live in `$RUNNER_TEMP` only.

## `native-16kb-plants.ts`

| Plant | Made by | Expected `native-16kb` result |
|-------|---------|-------------------------------|
| `p_align` 4096 | first 64-bit `lib/<abi>/*.so`, every `PT_LOAD` `p_align` set to 4096 (`plantAlignment` in `packages/core/src/native/plants.ts`) | `fail`, reason contains `segment alignment 4096 < 16384` |
| deflated | the same library re-written DEFLATED | `fail`, reason contains `stored compressed in` |
| no `lib/` | every `lib/` entry removed | `fail`, reason contains `no native libraries found in` |

Each plant runs the check with `FACEBREAK_RELEASE_PACKAGE=<copy>`. Output table:
`| plant | expected | status | reason |`. Exit 1 if any plant is not `fail` with its expected text.

## Run metrics (`scripts/ci/run-metrics.ts`)

```
node scripts/ci/run-metrics.ts --runs <id>[,<id>…] [--out <file>]
```

- Uses `gh` only (research R-7: about 6 API requests per run). Never polls.
- Prints Markdown for 009 research:
  - **SC-005**: run, date, Gradle restore (`exact` / `prefix` / `miss`), ccache restore, save steps
    skipped (yes/no), `android-build` minutes; verdict line.
  - **SC-007**: run, date, iOS job minutes, ccache hit rate, under 30 (yes/no); verdict `n of 10 under 30
    minutes` (met when n ≥ 9).
  - **US4**: run, flow, attempt, seconds, phases; verdict `every attempt under 3 minutes: yes/no`.
- A run whose log or artifact cannot be read is listed with `unreadable` and does not count; the
  verdicts say how many runs counted.

## Records (in `specs/009-foundation-amendments/research.md`)

| Section | Content |
|---------|---------|
| Planted failures | the three APK plants (run ID, date), the four census plants on the committed references |
| Cache cleanup | per A-14: before/after totals, what the prune deleted, what was deleted by hand |
| Cache measurements | SC-005 table; SC-006 total and date, or `pending until 2026-12-08` |
| iOS cache | SC-007 table, FR-042 comparison (run IDs of the warm and the `ios_cache: skip` runs, identical or the differences), plan B if applied |
| iOS flow timings | US4 table and the ceiling decision |
| CI validation | 009 quickstart §3, §4, §6, §7 walked, each with run ID and outcome (T094) |

Every entry has a date and run IDs (FR-006).

## API budget

One CI watcher at a time, polling no more often than every 2 minutes. Dispatches and downloads are single
calls. The whole feature stays far below 5,000 requests per hour.
