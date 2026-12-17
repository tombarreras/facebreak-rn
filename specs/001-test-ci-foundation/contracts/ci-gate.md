# Contract: CI Gate and Repository Protection

FR-020 - FR-024, US5. Defined in `.github/workflows/ci.yml`. All third-party actions are pinned
by full commit SHA, with the release tag in a comment.

## Triggers

```yaml
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, ready_for_review]
  push:
    branches: [main]
  workflow_dispatch: {}        # manual runs on main, available only after ci.yml is merged (research A-33)
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
```

## Jobs

| Job | Runner | Runs when | Steps (summary) | Timeout |
|-----|--------|-----------|-----------------|---------|
| `changes` | ubuntu-24.04 | always | full-history checkout, `node scripts/ci/docs-only.ts`: output `docs_only` is `true` only when every changed file is Markdown (pull request: against the base branch; push: against the previous head; manual runs and new branches: `false`) | 5 min |
| `static` | ubuntu-24.04 | always | checkout (full history), Node 24, `npm ci`, `npm run verify:fast` (secrets included, gitleaks 8.30.1 downloaded with checksum check) | 15 min |
| `android-build` | ubuntu-24.04 | unless `docs_only` (`needs: changes`) | `npm ci`, `assets:fetch` (secret), Java 17, Gradle cache and build cache, ccache for the C++ build, `verify --only golden-preflight,build-android` for the x86_64 ABI only; uploads the APK, encrypted, as `android-apk` | 30 min |
| `android` | ubuntu-24.04 (KVM enabled) | after `android-build` (`needs`) | `npm ci`, Java 17, downloads `android-apk` and decrypts it to `artifacts/build/android/` (secret), Maestro 2.12.1, `verify --only golden-android,e2e-android` inside `android-emulator-runner` (API 35, x86_64, google_apis); reads only committed golden files, so it uses the secret only to decrypt the APK | 30 min |
| `ios` | macos-26 | not `docs_only`, and `github.event_name == 'workflow_dispatch' \|\| (github.event_name == 'pull_request' && !github.event.pull_request.draft)` (not on branch pushes or drafts) | newest installed Xcode 26 (Expo 58's Swift packages need newer than 26.3, the newest on macos-15), `npm ci`, `assets:fetch`, Pods cache, Maestro 2.12.1, `verify --only build-ios,golden-ios,e2e-ios --platform ios` | 45 min (SC-003, amended 2026-11-30) |
| `gate` | ubuntu-24.04 | always (`if: always()`) | Fails unless `changes` succeeded. For a `docs_only` change it passes when `static` succeeded and the device jobs were skipped (or passed). Otherwise it fails unless `static`, `android-build` and `android` succeeded, and `ios` succeeded; a skipped `ios` is a failure on a ready PR and allowed only on drafts and branch pushes. Amended 2026-12-17 (FR-020): a cancelled `ios` (job timeout, no runner), or a failed one whose `failure_kind` output is `infra` (every failure a simulator command timing out), passes with a warning | 2 min |

The Android build and the emulator checks are separate jobs so that each fits its 30-minute
limit (SC-003): in one job, the build left no time for the device checks.

`gate` is the single check that means "mergeable". On a draft PR it is green only for the
Android part and its summary says `iOS pending: mark ready for review`.

Each job writes a step summary (`$GITHUB_STEP_SUMMARY`) from `artifacts/verify/summary.json`,
and an annotation per `fail` and `flaky` check.

## Artifacts (FR-022)

Every verify job uploads with `if: always()`, `retention-days: 14`:

| Artifact name | Contents |
|---------------|----------|
| `verify-static` | `artifacts/verify/` |
| `verify-android-build` | `artifacts/verify/` (golden-preflight and build-android logs) |
| `verify-android` | `artifacts/verify/`, `artifacts/golden/android/`, `artifacts/e2e/android/` (screenshots, `recording.mp4`, `device.log`, Maestro output, per attempt) |
| `verify-ios` | the same for iOS |

`android-build` also uploads `android-apk`, the hand-off to `android`, with `retention-days: 3`
and only when the build succeeded. The test APK bundles the private models and fixture images,
and artifacts can be downloaded by anyone who can see the repository, so only an AES-256
encrypted copy (`openssl enc -aes-256-cbc -pbkdf2`, passphrase `FACEBREAK_ASSETS_TOKEN`) is
uploaded. No job uploads a plaintext APK, app bundle or `artifacts/build/` (tested).

## Secrets (FR-023, FR-024)

| Secret | Used by | Scope |
|--------|---------|-------|
| `FACEBREAK_ASSETS_TOKEN` | `android-build`, `ios` (`assets:fetch`); `android-build` and `android` (APK encryption) | Fine-grained PAT, read-only, contents of `tombarreras/faces-ml-models` only |

No signing material is used in this feature. Pull requests from forks get no secrets, so their
golden checks fail with "models unavailable" (edge case), never pass.

The `secrets` check fails the PR when gitleaks finds a match in the PR's commits
(`origin/main..HEAD`) or the working tree. `.gitleaks.toml` extends the default rules with path
rules for `*.jks`, `*.keystore`, `*.p12`, `*.p8`, `*.mobileprovision`, `.env*`,
`google-services.json` and `GoogleService-Info.plist`.

## Repository protection (FR-021)

The repository is public, and GitHub's branch protection on main requires the `gate` check and
blocks force pushes and deletion (admins may bypass in an emergency). It is also enforced on the
agent side:

1. `.claude/settings.json` (committed) `permissions.deny` includes:
   `Bash(git push origin main*)`, `Bash(git push * main*)`, `Bash(git push *:main*)`,
   `Bash(git push --force*)`, `Bash(git push -f*)`, `Bash(git push --force-with-lease*)`,
   `Bash(gh pr merge*--admin*)`, `Bash(gh pr merge*--auto*)`, and the same patterns for
   `PowerShell(...)`. `permissions.allow` holds `Bash(gh pr merge*)` and
   `PowerShell(gh pr merge*)`: the agent merges its own feature pull requests under the
   constitution's autopilot conditions (v1.3.0) without a prompt.
2. `.githooks/pre-push` (committed, POSIX sh): reads the refs on stdin and exits 1 with
   `Direct pushes to main are not allowed. Open a pull request.` when any remote ref is
   `refs/heads/main`. `npm install` runs `prepare`, which runs
   `git config core.hooksPath .githooks` for this repository.
3. Only the maintainer merges, after `gate` is green.

Checks for these: a Jest test runs the hook script with a `refs/heads/main` line on stdin and
expects exit 1, and with a feature branch and expects exit 0. Another test checks that
`.claude/settings.json` contains the deny rules above.
