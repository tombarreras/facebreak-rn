# Contract: verify command amendments

Additions to 001's [verify-cli.md](../../001-test-ci-foundation/contracts/verify-cli.md). Covers FR-004,
FR-031. Decision: research R-10.

## Check definitions

`packages/core/src/verify/check-ids.ts` exports one ordered `CHECKS` list; `CHECK_IDS` is derived from
it. Each definition gains `ciJob: 'static' | 'android-build' | 'android' | 'android-16kb' | 'ios'`.

| id | modes | dependsOn | device | ciJob |
|----|-------|-----------|--------|-------|
| typecheck, lint, core-boundary, unit, release-guard, secrets | fast, full | – | no | static |
| golden-preflight | fast, full | – | no | android-build |
| build-android | full | – | no | android-build |
| **native-16kb** (new) | full | build-android | no | android-build |
| golden-android | full | golden-preflight, build-android | yes | android |
| e2e-android | full | build-android | yes | android |
| **e2e-android-16kb** (new) | full | build-android | yes | android-16kb |
| build-ios | full | – | no | ios |
| golden-ios | full | golden-preflight, build-ios | yes | ios |
| e2e-ios | full | build-ios | yes | ios |

Run order is list order; `native-16kb` follows `build-android`, `e2e-android-16kb` follows
`e2e-android`.

## New option `--job <ciJob>`

`npm run verify -- --job android-build` selects the checks whose `ciJob` matches, in full mode, with
the job's platform. It may not be combined with `--only`. Dependencies outside the job (for example
`golden-android` needs `build-android`, built in the previous job) are satisfied when their output
exists (001's existing rule for the split Android jobs); otherwise the dependent check is `not-run`
with the reason. `--only` keeps working for local use. The `static` job still excludes
`golden-preflight` because it moved to `ciJob: android-build` (it needs private assets, 001 A-37).

## Adding a check (documented in `scripts/verify/README.md`)

1. Add one definition to `CHECKS` (id, modes, dependsOn, device, platform, ciJob).
2. Add its runner to `RUNNERS` in `scripts/verify/checks/index.ts`.
3. Done: it appears in the summary, runs in the declared modes, and runs in its CI job via `--job`.
   A unit test fails if a definition has no runner or a runner has no definition, and
   `tests/repo/ci-workflow.test.ts` fails if a CI job uses `--only` instead of `--job`.
