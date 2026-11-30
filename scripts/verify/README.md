# The verify command

`npm run verify` (full), `npm run verify:fast` (no device checks), `npm run verify -- --only <ids>`
(selected checks, local use) and `npm run verify -- --job <ci-job>` (the checks one CI job runs). The
contracts are [001 verify-cli.md](../../specs/001-test-ci-foundation/contracts/verify-cli.md) and
[009 verify-cli-amendments.md](../../specs/009-foundation-amendments/contracts/verify-cli-amendments.md).

## How a check is defined

Every check is one entry in `CHECKS` in
[packages/core/src/verify/check-ids.ts](../../packages/core/src/verify/check-ids.ts). The list order
is the run order. Each definition has:

| Field | Meaning |
|-------|---------|
| `id` | kebab-case check ID, shown in the summary |
| `modes` | `['fast', 'full']` or `['full']` (fast mode skips the rest with `not-run: fast mode`) |
| `macOnly` | true for checks that need macOS (iOS builds and simulators) |
| `dependsOn` | checks that must not have failed; a failed one makes this check `fail (blocked by …)` |
| `device` | true for checks that run on a device or emulator (only these are retried) |
| `platform` | `android` or `ios` for build, golden and e2e checks |
| `ciJob` | the CI job that runs it: `static`, `android-build`, `android`, `android-16kb` or `ios` |

The runner that does the work is registered in `RUNNERS` in [checks/index.ts](checks/index.ts).

## Adding a check

1. Add one definition to `CHECKS`, in the place it should run.
2. Write the runner (`(ctx: CheckContext) => Promise<CheckOutcome>`) with its test, and add it to
   `RUNNERS` under the same ID.
3. That is all. The check appears in the summary, runs in the modes it declares, and runs in its CI
   job, because every job in `.github/workflows/ci.yml` calls `npm run verify -- --job <ci-job>`.

Two tests keep this true: `scripts/verify/checks/index.test.ts` fails with `<id> has no runner` or
`<id> has no definition` when the two lists disagree, and `tests/repo/ci-workflow.test.ts` fails if a
CI job selects checks with `--only` instead of `--job`.

### Example

A static check that runs everywhere, in the `static` CI job:

```ts
// packages/core/src/verify/check-ids.ts, in DEFINITIONS:
{ id: 'spelling', modes: BOTH, macOnly: false, dependsOn: [], device: false, ciJob: 'static' },

// scripts/verify/checks/spelling.ts
export const spelling: CheckRunner = async (ctx) => {
  const result = await ctx.run('npx', ['cspell', '--no-progress', '.']);
  return result.exitCode === 0 ? { status: 'pass' } : { status: 'fail', reason: 'spelling mistakes (see log)' };
};

// scripts/verify/checks/index.ts, in RUNNERS:
spelling,
```

## Checks in other CI jobs

`--job` runs a job's checks in full mode with the job's platform. A dependency that belongs to an
earlier job (for example `e2e-android` needs `build-android`, which runs in `android-build`) is
satisfied when its output exists (`artifacts/build/android/app-test.apk`, `artifacts/build/ios/DerivedData`);
otherwise the dependent check is `not-run` and names the missing output. `--job` and `--only` cannot be
combined.
