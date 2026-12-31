---

description: "Task list for feature 001-test-ci-foundation"
---

# Tasks: Test & CI Foundation

**Input**: Design documents from `specs/001-test-ci-foundation/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: REQUIRED. The constitution (Principles II-V) requires a Jest test for every core module,
golden tests for models and Maestro flows for flows that run in the app. Every task that changes
behaviour is paired with the test that proves it. Within each story, the test tasks come first and
MUST fail before the implementation task they cover is done. Tasks that only add configuration
data with no behaviour (for example `.nvmrc`) have no test of their own.

**Organization**: tasks are grouped by user story, so each story can be built and checked on its
own. Phase order follows dependencies: US1 (P1), US3 (P1), US2 (P1), US4 (P2), US5 (P2). The three
P1 stories have the same priority. US3 comes before US2 because the golden runner needs the
Android test build and the fixture asset map that US3 delivers (research A-26).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: the user story the task belongs to (US1-US5)
- Every task names its exact file paths

## Path conventions

Paths follow [plan.md, Project Structure](plan.md#project-structure):
- Expo app at the repo root (`app/`, `src/`)
- pure core in `packages/core/src/`
- Node 24 tooling in `scripts/`
- repository-level tests in `tests/repo/` and `tests/golden/`

Jest projects (research A-27): `core` (`packages/core/**/*.test.ts`, node), `app`
(`src/**/*.test.ts(x)`, jest-expo) and `tooling` (`scripts/**/*.test.ts` and `tests/**/*.test.ts`,
node).

---

## Phase 1: Setup (shared infrastructure)

**Purpose**: an empty, compiling Expo + workspace project with every tool from research §1 pinned.

- [X] T001 Add the A-15 ignores to `.gitignore`: `*.tflite`, `assets/models/`, `fixtures/private/`, `artifacts/`, `android/`, `ios/`, `src/testing/*.generated.ts`, `packages/core/src/__boundary_probe__*`. Keep the existing signing and `.env*` rules. Keep `fixtures/synthetic/` tracked.
- [X] T002 Create the root `package.json`: `private`, `workspaces: ["packages/*"]`, `engines.node` `>=24.3.0 <25`, `packageManager` `npm@11.13.0`, and every dependency from research §1 at an **exact** version (no `^` or `~`). Add a `yaml` 2.x devDependency pinned exactly (research A-28). Add script entries `verify`, `verify:fast`, `assets:fetch`, `fixtures:select`, `fixtures:publish`, `fixtures:synthetic`, `fixtures:map`, `golden:record` and `prepare`, pointing at the `scripts/` files created later. Add `.nvmrc` containing `24`. Run `npm install` to produce `package-lock.json`, then `npx expo install --check` to confirm the Expo patch versions.
- [X] T003 [P] Create `packages/core/package.json` (`@facebreak/core`, `type: module`, `main`/`types` -> `src/index.ts`; the only runtime dependency is `fast-png` 8.0.0), `packages/core/tsconfig.json` (`strict`, `lib: ["ES2023"]`, `types: []`, `composite: true`) and `packages/core/src/index.ts` (empty barrel).
- [X] T004 [P] Create `tsconfig.base.json` (strict settings shared by all projects), a root `tsconfig.json` (app; extends `expo/tsconfig.base` and the shared base; references `packages/core`) and `scripts/tsconfig.json` (Node 24 type stripping: `module: nodenext`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, `noEmit`), so that `npx tsc -b` type-checks the app, core, scripts and tests.
- [X] T005 [P] Create `babel.config.js` (`babel-preset-expo`) and `app.config.ts`. `app.config.ts` reads `APP_VARIANT` (`development` | `test` | `production`, default `production`) and sets the name, the Android package and iOS bundle ID per research §3 (`com.thomasjbarrerasconsulting.faces` with `.dev`/`.test` suffixes), `android.versionCode: 55`, the plugins (`expo-router`, `expo-build-properties`, `react-native-vision-camera`, `expo-dev-client` for development only) and `extra.appVariant`. It also exposes `EXPO_PUBLIC_APP_VARIANT`.
- [X] T006 [P] Create `metro.config.js`: add `tflite` and `png` to `resolver.assetExts`. When `APP_VARIANT=production`, a `resolveRequest` hook redirects every import that resolves under `src/testing/` to the same file under `src/testing-stub/` (research §3).
- [X] T007 [P] Create `eslint.config.mjs` (flat config): `eslint-config-expo`, `typescript-eslint` recommended-type-checked for `**/*.ts(x)`, `no-unused-vars` as an error, ignores for `android/`, `ios/`, `artifacts/`, `node_modules/`, `*.generated.ts`. Add `no-restricted-imports` for `packages/core/**`, banning `react`, `react-native`, `expo`, `expo-*`, `@expo/*`, `react-native-*`, `@react-native*` and relative paths that leave `packages/core/` (research §8, layer 2).
- [X] T008 [P] Create `jest.config.ts` with the three projects `core`, `app` and `tooling` (research A-27), plus a `jest-junit` reporter writing to `artifacts/verify/junit/`. `core` and `tooling` use `testEnvironment: node` and `babel-jest`, with no React Native preset.
- [X] T009 Create the expo-router skeleton: `app/_layout.tsx` (a Stack with no header) and `app/index.tsx`, which renders a placeholder root `View` with `testID="main-screen"` (FR-001; [contracts/test-build-launch.md](contracts/test-build-launch.md)). US3 adds the frame information to this screen.
- [X] T010 Update the `unit` row of [contracts/verify-cli.md](contracts/verify-cli.md) to `jest --selectProjects core app tooling`, so the contract matches research A-27.

**Checkpoint**: `npx tsc -b`, `npx eslint . --max-warnings 0` and `npx jest` all run. Jest reports no tests yet.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the platform-free core rule, the config rules from the constitution, and the agent-side
protection of `main` (FR-021). These guard every later task.

**CRITICAL**: no user story work starts until this phase is complete.

### Tests (write first, see them fail)

- [X] T011 [P] Write `src/config/app-config.test.ts`. For each `APP_VARIANT` value, it evaluates `app.config.ts` and asserts the Android package and iOS bundle ID from research §3. It asserts that the default variant is `production` and that `android.versionCode` is an integer greater than 54 (constitution, Release & Migration).
- [X] T012 [P] Write `tests/repo/pre-push.test.ts`. It runs `.githooks/pre-push` with `sh`. With `refs/heads/feature refs/heads/main <sha> <sha>` on stdin it expects exit 1 and the message `Direct pushes to main are not allowed. Open a pull request.`; with a feature-branch remote ref it expects exit 0 ([contracts/ci-gate.md](contracts/ci-gate.md), Repository protection). It also has an end-to-end case (research A-35): in a temporary directory it creates a bare repository and a clone with `core.hooksPath` pointing at a copy of the hook, then a real `git push <bare> HEAD:main` is rejected with the contract message and leaves the bare repo's `main` absent, while `git push <bare> HEAD:refs/heads/scratch` succeeds. It never touches this repository's remotes.
- [X] T013 [P] Write `tests/repo/claude-settings.test.ts`. It parses `.claude/settings.json` and asserts that `permissions.deny` contains every `Bash(...)` pattern listed in [contracts/ci-gate.md](contracts/ci-gate.md) and the same patterns as `PowerShell(...)`.
- [X] T014 [P] Write `tests/repo/core-boundary.test.ts`. It writes a probe file `packages/core/src/__boundary_probe__.ts` that imports `react-native`, runs dependency-cruiser through its JS API with `.dependency-cruiser.cjs`, and expects a violation that names the probe file and the module. It then writes a probe that imports `../../../src/ui/x` and expects a violation. It deletes the probes in `finally`. A clean `packages/core` must give zero violations.
- [X] T015 [P] Write `tests/repo/prepare-hooks.test.ts`. In a temporary `git init` directory, running `scripts/setup/install-hooks.ts` sets `core.hooksPath` to `.githooks` in the repo-local config. Outside a git work tree it exits 0 and prints a skip message.

### Implementation

- [X] T016 Create `.githooks/pre-push` (POSIX sh, LF line endings, executable bit set with `git update-index --chmod=+x`). It reads `<local ref> <local sha> <remote ref> <remote sha>` lines from stdin and exits 1 with the contract message when any remote ref is `refs/heads/main`. Add a `.gitattributes` entry `.githooks/* text eol=lf`. Makes T012 pass.
- [X] T017 Create `scripts/setup/install-hooks.ts`, which runs `git config core.hooksPath .githooks` (repo-local) when it runs inside a git work tree, and wire it to the `prepare` script in `package.json`. Makes T015 pass.
- [X] T018 [P] Create the committed `.claude/settings.json` with the `permissions.deny` rules from [contracts/ci-gate.md](contracts/ci-gate.md). It only adds deny rules: it MUST NOT allow anything and MUST NOT touch `.claude/settings.local.json`. Makes T013 pass.
- [X] T019 [P] Create `.dependency-cruiser.cjs` with a `core-boundary` rule set: modules under `packages/core/` must not depend on `react`, `react-native`, `expo`, `expo-*`, `@expo/*`, `react-native-*`, `@react-native*`, Node built-ins (`node:*`, `fs`, `path`, and so on) or any path outside `packages/core/` (research §8, layer 1). Makes T014 pass.
- [X] T020 Make T011 pass: fix `app.config.ts` until the variant, ID and versionCode assertions hold.

**Checkpoint**: `npx jest` passes. A push to `main` is rejected locally. `depcruise packages/core` is clean.

---

## Phase 3: User Story 1 - One command decides "done" (Priority: P1) MVP

**Goal**: `npm run verify` and `npm run verify:fast` run the checks from
[contracts/verify-cli.md](contracts/verify-cli.md) in the stated order. A failure never stops
independent checks. The command prints the summary table, writes `artifacts/verify/summary.json` and
exits 0, 1 or 2 as specified.

**Independent Test**: on the skeleton, `npm run verify -- --only typecheck,lint,core-boundary,unit`
passes. Planting a type error, an unused variable, `expect(1).toBe(2)` and a `react-native` import in
core (one at a time) each turns exactly the expected row to `FAIL`, names the cause, and the other
rows still run. (Before US2, US3 and US5 are done, the full and fast modes report their checks as
`fail (not implemented)`, by design: research A-29.)

### Tests for User Story 1 (write first, see them fail)

- [X] T021 [P] [US1] Write `packages/core/src/verify/check-ids.test.ts`. It asserts that `CHECKS` lists exactly the 13 IDs from [contracts/verify-cli.md](contracts/verify-cli.md), in contract order, each with its mode (`fast`+`full` or `full`), its `macOnly` flag and its `dependsOn` list (`golden-android` -> `golden-preflight`, `build-android`; `e2e-android` -> `build-android`; and the same for iOS). This covers data-model.md `CheckResult.id`.
- [X] T022 [P] [US1] Write `packages/core/src/verify/check-result.test.ts` for `validateCheckResult`. `not-run` and `fail` without a `reason` are rejected; `attempts` > 1 is allowed only for device checks; `blockedBy` must name a known check. This covers data-model.md `CheckResult.status`, `CheckResult.reason`, `CheckResult.attempts` and `CheckResult.blockedBy`.
- [X] T023 [P] [US1] Write `packages/core/src/verify/run-plan.test.ts` for `planRun({ mode, host, only, platform })`:
  - fast mode marks `build-*`, `golden-android`, `golden-ios`, `e2e-*` as `not-run` with reason `fast mode`;
  - a host without iOS marks every iOS check `not-run` with reason `iOS unavailable on this host`, never `pass` (FR-019);
  - `--only` keeps only the listed IDs;
  - `--platform android` drops the iOS device checks;
  - an unknown ID is an argument error.
  This covers data-model.md `VerifyRun.mode`.
- [X] T024 [P] [US1] Write `packages/core/src/verify/aggregate.test.ts` for `resolveBlocked` and `exitCodeFor`. A check whose prerequisite is `fail` becomes `fail` with `blockedBy` set; independent checks keep their own result (US1 AC3); `exitCode` is 1 if and only if any check is `fail`, and `flaky`/`not-run` never fail it. This covers data-model.md `VerifyRun.exitCode`.
- [X] T025 [P] [US1] Write `packages/core/src/verify/summary.test.ts` for `formatSummary(run)`. Use a snapshot of the exact layout in [contracts/verify-cli.md](contracts/verify-cli.md), Output: the header line with mode, OS and iOS note, aligned columns, a details line and `-> <path>` line per failure, and `RESULT: FAIL (2 failed, 1 flaky, 4 not run)`. `NOT A COMPLETION GATE` appears for fast mode and `--only`, and only for those.
- [X] T026 [P] [US1] Write `scripts/verify/cli.test.ts` for argument parsing: `--fast`, `--only a,b`, `--platform ios`. Bad arguments give exit code 2 with a usage message.
- [X] T027 [P] [US1] Write `scripts/verify/harness.test.ts`. It runs the harness with fake check runners (injected) and a temporary `artifacts/` directory:
  - every independent check runs after an early failure;
  - each check's output goes to `artifacts/verify/<id>.log`;
  - `summary.json` validates as a `VerifyRun`;
  - a check with no registered runner is `fail` with reason `not implemented` (research A-29);
  - a runner that throws gives `fail`, not a crash;
  - a harness crash gives exit code 2;
  - the process exit code equals `exitCodeFor`.
- [X] T028 [P] [US1] Write `scripts/verify/checks/parsers.test.ts`, using captured sample output stored in `scripts/verify/checks/__fixtures__/`. The `tsc` parser returns the first `file(line,col): error TSxxxx`. The ESLint parser returns the rule and file. The Jest parser returns the first failing test's full name from the JUnit XML. The dependency-cruiser parser returns `<file> imports "<module>"`.

### Implementation for User Story 1

- [X] T029 [P] [US1] Implement `packages/core/src/verify/check-ids.ts` (`CHECKS`, `CheckId`) and `packages/core/src/verify/check-result.ts` (`CheckStatus`, `CheckResult`, `validateCheckResult`), per data-model.md `CheckResult.id`, `CheckResult.status`, `CheckResult.reason`, `CheckResult.durationMs`, `CheckResult.attempts`, `CheckResult.details` and `CheckResult.blockedBy`. Makes T021 and T022 pass.
- [X] T030 [US1] Implement `packages/core/src/verify/run-plan.ts` and `packages/core/src/verify/aggregate.ts` (`VerifyRun` type, `planRun`, `resolveBlocked`, `exitCodeFor`), per data-model.md `VerifyRun.mode`, `VerifyRun.host` and `VerifyRun.exitCode`. Makes T023 and T024 pass.
- [X] T031 [US1] Implement `packages/core/src/verify/summary.ts` (`formatSummary`) and export the verify module from `packages/core/src/index.ts`. Makes T025 pass.
- [X] T032 [US1] Implement `scripts/verify/cli.ts` (argument parsing, exit code 2 on bad input) and `scripts/verify/host.ts` (OS; `iosAvailable` = macOS with `xcrun`; `androidAvailable` = SDK found through `ANDROID_HOME` or `%LOCALAPPDATA%\Android\Sdk`, research A-19). Makes T026 pass.
- [X] T033 [US1] Implement `scripts/verify/run-command.ts`, which spawns a command with a timeout, streams its output to `artifacts/verify/<id>.log` and returns the exit code, the duration and the log tail. Then implement `scripts/verify/main.ts`, which builds the plan, runs the registered runners in contract order, resolves blocked checks, writes `artifacts/verify/summary.json`, prints `formatSummary` and exits. Wire `npm run verify` (`node scripts/verify/main.ts`) and `npm run verify:fast` (`... --fast`) in `package.json`. Makes T027 pass.
- [X] T034 [P] [US1] Implement the output parsers in `scripts/verify/checks/parsers.ts`. Makes T028 pass.
- [X] T035 [US1] Implement the runners `scripts/verify/checks/typecheck.ts` (`tsc -b`), `lint.ts` (`eslint . --max-warnings 0`), `core-boundary.ts` (`depcruise packages/core --config .dependency-cruiser.cjs`) and `unit.ts` (`jest --selectProjects core app tooling --ci`, with JUnit output), and register them in `scripts/verify/checks/index.ts`. Each failure's `reason` is the parsed first failing item, and `details` points at the log (FR-018).
- [X] T036 [US1] Check the independent test by hand: plant each of the four failures from [quickstart.md](quickstart.md) Scenario 2, rows 1-4, one at a time on a scratch change, run `npm run verify -- --only typecheck,lint,core-boundary,unit`, confirm the named `FAIL` row and that the other rows ran, then revert. Record the four outcomes in the "Validation log" section of [research.md](research.md).

**Checkpoint**: the gate exists and catches the four static failure kinds. MVP reached.

---

## Phase 4: User Story 3 - Camera features are testable without a camera (Priority: P1)

**Goal**: one `FrameSource` interface ([contracts/frame-source.md](contracts/frame-source.md)), a fake
source that replays committed synthetic fixtures chosen by launch arguments, a real VisionCamera
source, a main screen and an error screen with the contract testIDs, and a `release-guard` check
proving the production bundle cannot contain the fake source (FR-004 - FR-006).

**Independent Test**: build the Android test variant (`npm run verify -- --only build-android`),
install it, run `maestro test e2e/flows/fake-sequence.yaml` and `maestro test
e2e/flows/missing-fixture.yaml` ([quickstart.md](quickstart.md) Scenario 3), and run `npm run verify
-- --only release-guard,unit`.

### Tests for User Story 3 (write first, see them fail)

- [X] T037 [P] [US3] Write `packages/core/src/frames/frame.test.ts` for `validateFrame`. It rejects width or height ≤ 0, `data.length !== width*height*4`, a sequence that does not start at 0 and grow by 1, and a timestamp that goes backwards. This covers data-model.md `Frame.width`, `Frame.height`, `Frame.data`, `Frame.sequence`, `Frame.timestampMs` and `Frame.sourceId`.
- [X] T038 [P] [US3] Write `packages/core/src/frames/config.test.ts` for `parseFrameSourceConfig` and `assertFrameSourceAllowed`. It covers the defaults (`fps` 5, `loop` true), `fps` outside 1-30 rejected, `fixtureId` required for `fake`, and `assertFrameSourceAllowed({kind:'fake',...}, 'production')` throwing while `development` and `test` are allowed. This covers data-model.md `FrameSourceConfig.kind`, `FrameSourceConfig.fixtureId`, `FrameSourceConfig.fps` and `FrameSourceConfig.loop`.
- [X] T039 [P] [US3] Write `packages/core/src/frames/state-machine.test.ts` for the transitions in data-model.md (FrameSource state machine): `idle -> starting -> running -> stopped`; `start()` while running is a no-op; `stop()` is idempotent; `failed` is terminal; a sequence with `loop=false` ends in `stopped`.
- [X] T040 [P] [US3] Write `packages/core/src/image/png.test.ts` for `decodePngToRgba`. Decoding a committed synthetic PNG gives RGBA8 of the right length and a known SHA-256; grey and RGB PNGs expand to RGBA; a corrupt file throws a `decode-failed` error. Also write `packages/core/src/image/rgba.test.ts` (Constitution II: every core module is tested) for the RGBA helpers and the pure-TypeScript SHA-256 (research A-30): the FIPS 180-4 known vectors (`""`, `"abc"`, the 448-bit two-block message, one million `a`), inputs of 55, 56 and 64 bytes (padding boundaries), and agreement with Node's `crypto` on random buffers (the test may import `node:crypto`; the implementation may not).
- [X] T041 [P] [US3] Write `scripts/fixtures/generate-synthetic.test.ts`. Running the generator into a temporary directory twice gives byte-identical PNGs whose SHA-256s equal those committed in `fixtures/synthetic/synthetic.json`. This covers data-model.md `SyntheticFixture.id`, `SyntheticFixture.frames` and `SyntheticFixture.sha256`.
- [X] T042 [P] [US3] Write `scripts/fixtures/generate-map.test.ts`. The generator writes `src/testing/fixtures.generated.ts` with one `require()` per frame of every synthetic fixture (and of every private fixture present in `fixtures/private/`), keyed by fixture ID and in frame order. A missing private folder still produces the synthetic entries. (T097 extends this test for `src/testing/models.generated.ts`.)
- [X] T043 [P] [US3] Write `src/testing/fake-frame-source.test.ts` (asset loading mocked to read the committed PNG bytes):
  - frames arrive in fixture order with `sequence` 0, 1, 2 ... and `sourceId` = fixture ID;
  - each frame's pixel SHA-256 equals the decoded fixture's;
  - `loop=true` wraps around;
  - `loop=false` stops after the last frame;
  - an unknown ID ends in `failed` with code `fixture-not-found` and a message containing the ID, and no frame is emitted;
  - the module source contains `FACEBREAK_FAKE_FRAME_SOURCE`.
- [X] T044 [P] [US3] Write `src/testing-stub/fake-frame-source.test.ts`: constructing the stub throws an error saying the fake frame source is not available in production. Also write `tests/repo/testing-stubs.test.ts` (research A-34): for every module under `src/testing/` that is imported from outside `src/testing/` (found by scanning `app/` and `src/` imports, ignoring `*.test.ts(x)` and `*.generated.ts`), a file with the same name exists in `src/testing-stub/` and exports the same names. A missing stub fails and names the module.
- [X] T045 [P] [US3] Write `src/adapters/launch-args.test.ts` (library mocked). It parses the arguments from [contracts/test-build-launch.md](contracts/test-build-launch.md) with their defaults; invalid values give a typed error; for variant `production` every argument is ignored and the result is `{ mode: 'app', frameSource: { kind: 'camera' } }`.
- [X] T046 [P] [US3] Write `src/adapters/frame-source-factory.test.ts`. `createFrameSource({kind:'fake',...}, 'production')` throws before any fake code runs (FR-006); `fake` in `test` returns a FakeFrameSource; `camera` returns a CameraFrameSource.
- [X] T047 [P] [US3] Write `src/adapters/camera/camera-frame-source.test.ts` (VisionCamera mocked, research A-2). Frames are converted to RGBA `Frame`s with `sourceId` `camera` and throttled to ≤ 5 fps (A-3); a denied permission gives `permission-denied`; no device gives `camera-unavailable`.
- [X] T048 [P] [US3] Write `src/ui/main-screen.test.tsx` (React Native Testing Library, fake source injected). `main-screen` renders; `frame-source-id` shows the fixture ID; `frame-count` goes up as frames arrive; when the source fails, `frame-source-error` shows the error code and the fixture ID instead of a blank screen (US3 AC3).
- [X] T049 [P] [US3] Write `scripts/verify/checks/release-guard.test.ts` against temporary export directories. A bundle containing `FACEBREAK_FAKE_FRAME_SOURCE` fails and the reason names the bundle path; an exported asset whose hash matches a file under `fixtures/` fails; a clean export passes; a failed export command fails.
- [X] T050 [P] [US3] Write `scripts/verify/device/android.test.ts` (spawn mocked). It covers SDK path resolution (A-19), JBR fallback for `JAVA_HOME`, booting `FACEBREAK_AVD` when no device is online with a 5-minute boot timeout, install with a 2-minute timeout (A-20), and failure reasons that name the step that timed out.
- [X] T051 [P] [US3] Write `scripts/verify/checks/build-android.test.ts` (spawn mocked). It checks the command sequence `APP_VARIANT=test npx expo prebuild --platform android --no-install --clean` then `gradlew :app:assembleRelease` (debug signing, research A-24), the APK path it reports, and `fail` with the Gradle error tail when the build fails.

### Implementation for User Story 3

- [X] T052 [P] [US3] Implement `packages/core/src/frames/frame.ts`, `frame-source.ts` (the types from [contracts/frame-source.md](contracts/frame-source.md)), `config.ts` and `state-machine.ts`, export them from `packages/core/src/index.ts`, per data-model.md `Frame.*` and `FrameSourceConfig.*`. Makes T037, T038 and T039 pass.
- [X] T053 [P] [US3] Implement `packages/core/src/image/png.ts` (a `fast-png` wrapper giving RGBA8) and `packages/core/src/image/rgba.ts` (helpers, including a SHA-256 over the pixel bytes that works in core and RN; use a pure-JS SHA-256 in core, research A-30). Makes T040 (`png.test.ts` and `rgba.test.ts`) pass.
- [X] T054 [US3] Implement `scripts/fixtures/generate-synthetic.ts` (a 64x64 gradient, a 64x64 checkerboard and a 3-frame numbered `sequence-3`, encoded with `fast-png`), run it, and commit `fixtures/synthetic/*.png` and `fixtures/synthetic/synthetic.json`. Wire it to `npm run fixtures:synthetic`. Makes T041 pass.
- [X] T055 [US3] Implement `scripts/fixtures/generate-map.ts`, writing `src/testing/fixtures.generated.ts` (gitignored). Run it from `prepare` and before every build and export in the harness, and wire it to `npm run fixtures:map`. Makes T042 pass.
- [X] T056 [US3] Implement `src/testing/fake-frame-source.ts` (contains the sentinel string `FACEBREAK_FAKE_FRAME_SOURCE`; loads fixture frames through `expo-asset` and `expo-file-system` from `fixtures.generated.ts`, decodes them with core, and emits them at `fps` following the core state machine), and `src/testing-stub/fake-frame-source.ts` (throws). Makes T043 and T044 pass.
  In `metro.config.js` (T006), a production import under `src/testing/` with no matching stub fails the resolve with an error naming the missing stub, rather than falling back to the real module.
- [X] T057 [P] [US3] Implement `src/adapters/launch-args.ts` with `react-native-launch-arguments`. Makes T045 pass.
- [X] T058 [P] [US3] Implement `src/adapters/camera/camera-frame-source.ts` (VisionCamera 5.2.4 frame processor -> downscaled RGBA `Frame`, ≤ 5 fps). Makes T047 pass.
- [X] T059 [US3] Implement `src/adapters/frame-source-factory.ts` (`createFrameSource` calls `assertFrameSourceAllowed` first, then imports the fake source from `src/testing/`). Makes T046 pass.
- [X] T060 [US3] Implement `src/ui/use-frame-source.ts`, `src/ui/MainScreen.tsx` (`main-screen`, `frame-source-id`, `frame-count`) and `src/ui/FrameSourceErrorScreen.tsx` (`frame-source-error`, with the code and fixture ID), and use them from `app/index.tsx` with the variant from `EXPO_PUBLIC_APP_VARIANT` and the launch arguments. Makes T048 pass.
- [X] T061 [US3] Implement `scripts/verify/checks/release-guard.ts`. It runs `APP_VARIANT=production npx expo export --platform android --platform ios --output-dir artifacts/release-guard/export`, scans every bundle for the sentinel, and compares every exported asset's hash with the files under `fixtures/`. Register it. Makes T049 pass (FR-006).
- [X] T062 [US3] Implement `scripts/verify/device/android.ts` (adb, emulator boot, install, `run-as` file pull) and `scripts/verify/checks/build-android.ts`, and register `build-android`. Makes T050 and T051 pass.
- [X] T063 [P] [US3] Write the Maestro flow `e2e/flows/fake-sequence.yaml`: it launches with `frameSource: fake`, `fixture: synthetic/sequence-3`, `loop: false`, `fps: 2`, waits for `main-screen` (≤ 60 s), asserts `frame-source-id` = `synthetic/sequence-3`, and asserts that `frame-count` reaches `3` and stays at `3`.
- [X] T064 [P] [US3] Write the Maestro flow `e2e/flows/missing-fixture.yaml`: it launches with `fixture: synthetic/does-not-exist`, waits for `frame-source-error` (≤ 60 s), and asserts that it contains `fixture-not-found` and `synthetic/does-not-exist`.
- [X] T065 DONE in CI (run 46283922389): the Android build and e2e-android ran on the CI emulator. Original: [US3] BLOCKED: this Windows machine has no Android NDK/CMake (needed by the RN 0.88 and Nitro native builds) and no Maestro, and installing either is a machine-level tool install the pipeline may not do; the `release-guard` half (including the planted alias removal) was run and is recorded in research.md. Check the independent test by hand on an Android emulator: build, install, run both flows with `maestro test` and `npm run verify -- --only release-guard`. Then plant the `metro.config.js` alias removal ([quickstart.md](quickstart.md) Scenario 2, last row), confirm that `release-guard` fails with the bundle path, and revert. Record the outcomes in the [research.md](research.md) Validation log. Also do the one manual real-camera spot check from A-2 on a device if one is available; otherwise record that it is still pending.

**Checkpoint**: camera input can be tested without a camera, and release builds are proven free of the fake source.

---

## Phase 5: User Story 2 - Golden outputs match the shipping app (Priority: P1)

**Goal**: all 14 models are checked on device against references recorded from the native Android
app: model level (top label exact, every score within ±0.02) and pipeline level (top label). Missing
or stale assets fail with a fix message. References are regenerated by one documented command into
diffable JSON (FR-007 - FR-013).

**Independent Test**: `npm run verify -- --only golden-preflight,build-android,golden-android`
passes, and `artifacts/golden/android/report.md` lists ≥ 5 passing model-level fixtures per model.
Then change one value in the core channel lookup table: `unit` and `golden-android` fail, naming the
model, the fixture and the difference ([quickstart.md](quickstart.md) Scenario 4).

### Tests for User Story 2 (write first, see them fail)

- [X] T066 [P] [US2] Write `packages/core/src/models/model-names.test.ts`. `MODEL_NAMES` has the 14 models from research §5.3, sorted; `CROP_MODES` matches research A-10 for every model; `premium` is true only for `AncestryModel9` and `CharacterFlawsModel3`. This covers data-model.md `ModelFile.name`, `ModelFile.cropMode` and `ModelFile.premium`.
- [X] T067 [P] [US2] Write `packages/core/src/models/labels.test.ts` for `extractLabels(modelBytes)`. Build, in the test, a fake model: arbitrary bytes followed by a zip archive containing `labels.txt`. It returns the labels in file order and trims a trailing blank line; a model with no `labels.txt` gives a clear error; an unsupported compression method gives an error naming the method (research A-31). This covers data-model.md `ModelFile.labels`.
- [X] T068 [P] [US2] Write `packages/core/src/image/resize.test.ts` for `resizeNearest(rgba, w, h, 224, 224)`. Compare against hand-computed source indices for an odd size (for example 7x5 -> 3x3) and a downscale from 360, using Android's `createScaledBitmap(filter=false)` sampling (research §5.2), and check that output dimensions and length are exact.
- [X] T069 [P] [US2] Write `packages/core/src/models/input-tensor.test.ts`. The 256-entry channel lookup table equals the values given by applying `NormalizeOp(0,255) -> QuantizeOp(0, 0.003921569) -> CastOp(UINT8)` in float32, as the native app does. Commit the expected table as a literal in the test, derived from the native code at `C:\projects\tombarreras\facebreak` (`ModelInput`), not from the implementation. `buildInputTensor` drops alpha and gives 224*224*3 uint8 values; `inputSha256` is stable for a synthetic fixture.
- [X] T070 [P] [US2] Write `packages/core/src/geometry/face-box-expander.test.ts` and `packages/core/src/geometry/bitmap-cropper.test.ts`. They port the native `FaceBoundingBoxExpander` and `BitmapCropper` cases for each crop mode (`shoulders`, `face`, `eyes`), including clamping at the image edges, with expected rectangles computed from the native Kotlin in `C:\projects\tombarreras\facebreak`.
- [X] T071 [P] [US2] Write `packages/core/src/golden/schemas.test.ts` for the validators `parseModelsLock`, `parseFixtureManifest`, `parseReferenceFile` and `parseGoldenResults`, with one passing case per file format in [contracts/golden-formats.md](contracts/golden-formats.md) and one failing case per rule:
  - data-model.md `ModelsLock.source.repo`, `ModelsLock.source.commit` (40-hex) and `ModelsLock.models` (exactly 14, sorted);
  - `ModelFile.fileName`, `ModelFile.sha256` (64-hex) and `ModelFile.sizeBytes` (> 0);
  - `Fixture.id` (pattern, unique), `Fixture.level`, `Fixture.models` (exactly one for `model` level), `Fixture.origin.folder`, `Fixture.origin.fileName`, `Fixture.origin.license`, `Fixture.sha256`, `Fixture.width` and `Fixture.height` (longest side ≤ 512);
  - `FixtureManifest.approvedBy` (null allowed);
  - `ReferenceOutput.fixtureId`, `ReferenceOutput.model`, `ReferenceOutput.level`, `ReferenceOutput.modelSha256`, `ReferenceOutput.inputSha256` (null only for pipeline level with no face), `ReferenceOutput.faceFound` (always true at model level), `ReferenceOutput.scores` (every label, keys in label order) and `ReferenceOutput.topLabels` (all labels tied at the top score);
  - `GoldenResult.platform` and `GoldenResult.durationMs`.
- [X] T072 [P] [US2] Write `packages/core/src/golden/canonical-json.test.ts` for `toCanonicalJson`: 2-space indent, the fixed key order from [contracts/golden-formats.md](contracts/golden-formats.md), numbers rounded to 6 decimals, arrays sorted as stated (models by `name`, fixtures and outputs by `fixtureId`), a trailing newline, and a stable round trip.
- [X] T073 [P] [US2] Write `packages/core/src/golden/comparator.test.ts` for `compare(reference, results, platform)`. One case per data-model.md `GoldenFinding.reason`:
  - `top-label-mismatch`;
  - `score-out-of-tolerance` (diff 0.0201 fails, 0.02 passes, and every label is compared, research A-11);
  - a tied reference top accepting any tied label;
  - `missing-result`;
  - `no-face` (pipeline level, either side);
  - pipeline level ignoring scores.
  It also checks that `maxAbsDiff`, `worstLabel`, `expectedTop`, `actualTop` and `inputHashMatch` are filled in. This covers data-model.md `GoldenFinding.status`, `GoldenFinding.reason`, `GoldenFinding.maxAbsDiff` and `GoldenFinding.worstLabel`.
- [X] T074 [P] [US2] Write `packages/core/src/golden/preflight.test.ts` for `preflight({ lock, manifest, references, modelHashes, fixtureHashes })`. It covers `model-missing` and `model-checksum-mismatch` (message includes `npm run assets:fetch`), `fixture-missing` and `fixture-checksum-mismatch`, `stale-reference` when `ReferenceOutput.modelSha256` differs from `ModelFile.sha256` (message includes `npm run golden:record`), fewer than 5 model-level fixtures for a model (SC-002, data-model.md Fixture validation), a reference `fixtureId` that is not in the manifest, and all-present giving no findings. It never returns a "skip" (FR-012).
- [X] T075 [P] [US2] Write `packages/core/src/golden/report.test.ts` for `buildReport` and `formatReportMarkdown`. Failures sort first, then by model and fixture; per-level summaries; a FAIL line in the exact format from [contracts/golden-formats.md](contracts/golden-formats.md); a non-null `golden-results.json` `error` shown as a failure.
- [X] T076 [P] [US2] Write `scripts/assets/fetch.test.ts` (GitHub contents API mocked):
  - the token comes from `FACEBREAK_ASSETS_TOKEN`, or else from `gh auth token`;
  - downloads use the commit in `golden/models.lock.json`;
  - files are written to `assets/models/` and `fixtures/private/`;
  - each file is checked against the lock or manifest SHA-256;
  - no token, a 404 and a checksum mismatch each exit non-zero with a message saying how to get access (FR-013);
  - no partial file is left behind on a mismatch.
- [X] T077 [P] [US2] Write `scripts/fixtures/select.test.ts` against a temporary dataset of generated images (made with `sharp`) laid out like `E:\mldata`. It checks the deterministic choice (sorted by file SHA-256, round-robin over labels, 5 per model), conversion to PNG with the longest side ≤ 512, the three pipeline originals with matching file names, `pipelineFixtures: []` when there are none (A-7), the EmotionsModel1600 and `_test` folder rules (A-6), and that a second run gives an identical manifest. This covers data-model.md `Fixture.id` and `Fixture.origin.license`.
- [X] T078 [P] [US2] Write `scripts/golden/record.test.ts` for the conversion from raw recorder output to canonical reference files. Given a sample raw recorder JSON in `scripts/golden/__fixtures__/`, it writes `golden/references/<level>/<Model>.json` exactly as specified and updates only the `sha256` fields of `golden/models.lock.json`. It also checks that the copied recorder file is removed from the native checkout even when the run fails.
- [X] T079 [P] [US2] Write `src/adapters/tflite/tflite-runner.test.ts` (`react-native-fast-tflite` mocked): it loads the model from its bundled asset on CPU with no delegate, runs a uint8 input, maps the output to `{label: score}` in label order with scores dequantized to 0-1, and fails with a clear error when the output size differs from the label count (data-model.md `ModelFile.labels`).
- [X] T080 [P] [US2] Write `src/adapters/face-detection/ml-kit-detector.test.ts` (library mocked): options `minFaceSize 0.1`, accurate mode, no landmarks or contours; it returns the largest face's box or `null`.
- [X] T081 [P] [US2] Write `src/testing/golden-runner.test.ts` (runner, detector and files mocked). For `goldenLevel` `model`, `pipeline` and `all`, it runs every manifest fixture through each listed model, writes `golden-results.json` in the [contracts/golden-formats.md](contracts/golden-formats.md) shape (including `modelSha256` of the bundled file), reports `golden-progress` as `<done>/<total>`, ends with `golden-done` = `ok`, and on a model load failure writes a non-null `error` and shows `error: <message>`.
- [X] T082 [P] [US2] Write `src/ui/golden-route.test.tsx`: `app/golden.tsx` renders `golden-runner` for `test` and `development`, and shows nothing runnable for `production`. Also write `src/testing-stub/golden-runner.test.ts`: the stub exports the same names as `src/testing/golden-runner.ts` and calling it throws a "not available in production" error.
- [X] T083 [P] [US2] Write `scripts/verify/checks/golden.test.ts` with a fake device driver:
  - `golden-preflight` turns core preflight findings into `fail` with a fix message;
  - `golden-android` launches with `mode=golden`;
  - it polls for the results file within the 10-minute budget (research §11);
  - it pulls the file with `run-as`, compares it with `compare`, and writes `artifacts/golden/android/results.json`, `report.json` and `report.md`;
  - a timeout or a non-null `error` gives `fail`;
  - the first FAIL line becomes the row's `reason`.
- [X] T084 [P] [US2] Write `tests/golden/input-parity.test.ts` (tooling project). For every model-level fixture, the core `buildInputTensor` hash equals `ReferenceOutput.inputSha256` from `golden/references/model/*.json`. Missing private fixtures fail with the `npm run assets:fetch` message; they never skip. If A-5 applies (see T099), this test instead asserts that mismatches are reported as diagnostics, and the decision is recorded in research.md.

### Implementation for User Story 2

- [X] T085 [P] [US2] Implement `packages/core/src/models/model-names.ts` and `packages/core/src/models/labels.ts` (a minimal zip central-directory reader for `labels.txt`, research A-31), per data-model.md `ModelFile.name`, `ModelFile.cropMode`, `ModelFile.premium` and `ModelFile.labels`. Makes T066 and T067 pass.
- [X] T086 [P] [US2] Implement `packages/core/src/image/resize.ts` and `packages/core/src/models/input-tensor.ts` (lookup table, `buildInputTensor`, `inputSha256`). Makes T068 and T069 pass.
- [X] T087 [P] [US2] Implement `packages/core/src/geometry/face-box-expander.ts` and `packages/core/src/geometry/bitmap-cropper.ts`. Makes T070 pass.
- [X] T088 [P] [US2] Implement `packages/core/src/golden/schemas.ts` and `packages/core/src/golden/canonical-json.ts`, per the data-model.md fields cited in T071. Makes T071 and T072 pass.
- [X] T089 [US2] Implement `packages/core/src/golden/comparator.ts`, `preflight.ts` and `report.ts`, and export the golden module from `packages/core/src/index.ts`, per data-model.md `GoldenFinding.*` (tolerance 0.02 from FR-009 as a named constant). Makes T073, T074 and T075 pass.
- [X] T090 [US2] Implement `scripts/assets/fetch.ts` and wire it to `npm run assets:fetch`. Makes T076 pass.
- [X] T091 [US2] Implement `scripts/fixtures/select.ts` (uses `sharp`; also writes `fixtures/private/contact-sheet.png` for the A-8 review) and `scripts/fixtures/publish.ts` (copies the PNGs into `facebreak-rn-fixtures/` in a local `faces-ml-models` checkout and prepares a commit there; it never pushes, A-14). Wire `fixtures:select` and `fixtures:publish`. Makes T077 pass.
- [X] T092 [US2] Run `npm run fixtures:select -- --dataset E:\mldata`, check that the manifest is valid with `parseFixtureManifest`, and commit `golden/fixtures.manifest.json` (images stay in gitignored `fixtures/private/`). Fill `golden/models.lock.json` from the models in `tombarreras/faces-ml-models` at its current commit (`source.commit`, `sha256`, `sizeBytes` and `labels` from `extractLabels`, `cropMode`, `premium`), per data-model.md `ModelsLock.*` and `ModelFile.*`. If `E:\mldata` or the private repo cannot be reached, stop this task and report it as blocked.
- [X] T093 DONE 2026-11-26: approved by the maintainer (approvedBy: tombarreras); fixtures pushed to faces-ml-models at dac247f and pinned in models.lock.json. [US2] **Maintainer touchpoint (A-8, A-14)**: the maintainer reviews `fixtures/private/contact-sheet.png`, sets `approvedBy` in `golden/fixtures.manifest.json`, and pushes the commit that `npm run fixtures:publish` prepared in `faces-ml-models`. Then update `golden/models.lock.json` `source.commit` to that commit. Agents do not approve or push this themselves. Until it is done, CI golden checks fail with "models unavailable", as required.
- [X] T094 [US2] Write the instrumentation test `tools/golden-recorder/GoldenReferenceRecorderTest.kt`. It uses the native `TfliteModels` and `ModelInput`, and at pipeline level the native ML Kit detector and `BitmapCropper`. For every fixture and model it writes every label's score, the input tensor SHA-256, the model SHA-256, the runtime version, the device and the time to the app's files directory as raw JSON.
- [X] T095 [US2] Implement `scripts/golden/record.ts` (`npm run golden:record -- --native <path> [--device <serial>]`). It copies the recorder into the native project's `androidTest` sources, pushes the fixtures, runs `connectedAndroidTest` filtered to that class, pulls the output, converts it to canonical references, deletes the copied file in `finally`, and prints `git diff --stat golden/`. Makes T078 pass.
- [X] T096 DONE 2026-11-26: recorded from native 1.54 (TFLite 2.7.0) on a Galaxy A54 (SM-A546U1, API 36, 4 KB pages). Recorder fixes in 50371f3. [US2] Record the references: run `npm run golden:record -- --native C:\projects\tombarreras\facebreak` on an emulator or device, validate every file with `parseReferenceFile`, and commit `golden/references/model/*.json` and `golden/references/pipeline/*.json` with a commit message that says they are the initial recording from native v1.54's runner (Principle IV).
- [X] T097 [P] [US2] Implement `src/adapters/tflite/tflite-runner.ts` and `src/adapters/face-detection/ml-kit-detector.ts`, add the `react-native-fast-tflite` and ML Kit config plugins to `app.config.ts`, and extend `scripts/fixtures/generate-map.ts` to also write `src/testing/models.generated.ts` (a `require()` map of `assets/models/*.tflite`) for the test and development variants only. First extend `scripts/fixtures/generate-map.test.ts` (T042): one `require()` per `assets/models/*.tflite` keyed by model name, and an empty map (not a crash) when `assets/models/` is missing. Makes T079, T080 and the extended T042 pass.
- [X] T098 [US2] Implement `src/testing/golden-runner.ts` (core crop, resize and input tensor, then the TFLite adapter, writing results with `expo-file-system` to the documents directory) and the route `app/golden.tsx` (`golden-runner`, `golden-progress`, `golden-done`; guarded by variant), and route `mode=golden` from `app/index.tsx`. Also create `src/testing-stub/golden-runner.ts` (same exports, throws), so the production export still resolves (research A-34) and `release-guard` stays green. Makes T081, T082 and `tests/repo/testing-stubs.test.ts` (T044) pass.
- [X] T099 [US2] Implement `scripts/verify/checks/golden-preflight.ts` and `scripts/verify/checks/golden-device.ts` (a platform-neutral driver interface plus the Android driver), and register `golden-preflight` and `golden-android`. Makes T083 pass. Then make T084 pass. If Android's nearest-neighbour sampling cannot be matched byte for byte, apply A-5 (input hash becomes a diagnostic in the report) and record in [research.md](research.md) which way it went.
- [X] T100 DONE in CI (run 46283922389): golden-android passed on the API 35 x86_64 emulator against the default and x86_64 reference sets (research A-49). Original: BLOCKED: needs the recorded references (T096) and an Android test build of the RN app (no Android NDK/CMake on this machine). [US2] Check the independent test on an Android emulator: run `npm run verify -- --only golden-preflight,build-android,golden-android` and confirm that every model passes with ≥ 5 model-level fixtures. Then plant these failures from [quickstart.md](quickstart.md) Scenario 2, one at a time, and revert each: change a lookup-table value, rename `assets/models/JawModel5.tflite`, change one byte of a reference's `modelSha256`. Confirm each message. Re-run `golden:record` and confirm that `git diff --stat golden/` is empty (US2 AC3). Record the outcomes and the measured largest score difference per model in the [research.md](research.md) Validation log (input for tightening the tolerance later).

**Checkpoint**: model behaviour is objectively checked against the shipping app on Android.

---

## Phase 6: User Story 4 - End-to-end smoke flow on both platforms (Priority: P2)

**Goal**: a Maestro smoke flow, plus the US3 flows, run by the verify harness on an Android emulator
and an iOS simulator. Each flow has a 3-minute limit, one retry reported as `flaky`, and screenshots,
a recording and logs for every attempt (FR-014 - FR-016). The iOS build and the iOS golden checks
are added too.

**Independent Test**: `npm run verify -- --only build-android,e2e-android` passes locally with
`artifacts/e2e/android/smoke/attempt-1/recording.mp4` present. Changing the smoke flow to wait for
`no-such-screen` fails within 3 minutes and keeps the artifacts. The iOS half is checked by the CI
`ios` job on a ready-for-review PR (US5). `workflow_dispatch` only becomes available once `ci.yml`
is on `main` after the maintainer merges (research A-33).

### Tests for User Story 4 (write first, see them fail)

- [X] T101 [P] [US4] Write `scripts/verify/e2e/maestro-runner.test.ts` (spawn and clock mocked):
  - one `maestro test <flow> --test-output-dir artifacts/e2e/<platform>/<flow>/attempt-<n>/` per flow and attempt;
  - a flow still running at 3 minutes is killed and gives `fail` with reason `timed out after 3m` (FR-016, A-20);
  - a failure followed by a pass on the one retry gives `flaky` with `attempts: 2` (A-17);
  - two failures give `fail`;
  - Maestro missing in full mode gives `fail` with install instructions, not `not-run` (A-19);
  - the first failing flow and step become the row's `reason`.
- [X] T102 [P] [US4] Write `scripts/verify/device/recording.test.ts` (spawn mocked). Each attempt starts `adb shell screenrecord --time-limit 180 --size 1280x720` (Android) or `xcrun simctl io booted recordVideo` (iOS) and a `logcat` or `simctl spawn booted log stream` capture to `device.log`. Both are stopped and pulled into the attempt directory whether the attempt passes, fails or times out.
- [X] T103 [P] [US4] Write `scripts/verify/device/ios.test.ts` and `scripts/verify/checks/build-ios.test.ts` (spawn mocked): `APP_VARIANT=test npx expo prebuild --platform ios --clean`, `pod install`, an `xcodebuild` simulator Release build of the test scheme, finding the `.app`, `simctl boot/install/launch`, and reading the results file through `xcrun simctl get_app_container booted com.thomasjbarrerasconsulting.faces.test data`.
- [X] T104 [P] [US4] Extend `scripts/verify/checks/golden.test.ts` for the iOS driver and for the A-13 fallback: when the pipeline-level detector reports itself unavailable on the iOS simulator, the pipeline-level part of `golden-ios` is reported as `not-run (detector unavailable on iOS simulator)` in the report and summary, never `pass`, while the model level still decides the row's status.

### Implementation for User Story 4

- [X] T105 [US4] Write `e2e/flows/smoke.yaml`: `appId: com.thomasjbarrerasconsulting.faces.test`; launch with `clearState`, `frameSource: fake`, `fixture: synthetic/gradient`; `extendedWaitUntil` `main-screen` (≤ 60 s); assert `frame-source-id` = `synthetic/gradient`; assert that `frame-count` increases between two reads; take a screenshot at the end (FR-014, research §11).
- [X] T106 [US4] Implement `scripts/verify/e2e/maestro-runner.ts` and `scripts/verify/device/recording.ts`, then the check `scripts/verify/checks/e2e-device.ts` (runs every flow in `e2e/flows/` on the installed test build), and register `e2e-android`. Makes T101 and T102 pass.
- [X] T107 [US4] Implement `scripts/verify/device/ios.ts` and `scripts/verify/checks/build-ios.ts`, and register `build-ios`, `golden-ios` (the iOS driver for `golden-device.ts`) and `e2e-ios`, all `macOnly`. Apply the A-13 path: try arm64 first and the x86_64 simulator under Rosetta next; record the outcome in [research.md](research.md). Makes T103 and T104 pass.
- [X] T108 DONE in CI (run 46283922389): e2e-android passed with screen recordings and device logs per attempt. Original: BLOCKED: needs a local Android test build (no Android NDK/CMake on this machine, and installing them is a machine-level change) and Maestro (not installed). The harness, flows, recording and timeouts are implemented and covered by mocked tests. [US4] Check the independent test locally on Android: run `npm run verify` (full) and confirm that the e2e and golden Android rows pass and the iOS rows are `not-run (iOS unavailable on this host)`. Plant the `no-such-screen` change ([quickstart.md](quickstart.md) Scenario 2), confirm it fails within 3 minutes with the artifacts kept, and revert. Record the outcomes in the [research.md](research.md) Validation log.

**Checkpoint**: build, install, launch and the fake camera are proven on Android locally. iOS is ready for CI.

---

## Phase 7: User Story 5 - CI blocks unverified merges and saves artifacts (Priority: P2)

**Goal**: `.github/workflows/ci.yml` with the `static`, `android`, `ios` and `gate` jobs from
[contracts/ci-gate.md](contracts/ci-gate.md), artifacts kept 14 days, a gitleaks secrets check in
verify and CI, and the agent-side protection from Phase 2 (FR-020 - FR-024).

**Independent Test**: [quickstart.md](quickstart.md) Scenario 5. A pushed branch with a failing unit
test makes `static` and `gate` red; fixed, `gate` turns green once the PR is ready and `ios` passes;
the `verify-android` and `verify-ios` artifacts download with screenshots, recordings and logs; a
committed `test.keystore` fails `secrets`.

### Tests for User Story 5 (write first, see them fail)

- [X] T109 [P] [US5] Write `tests/repo/gitleaks-config.test.ts`. It reads `.gitleaks.toml` as text (no TOML dependency, research A-28) and asserts that it extends the default rules and has path rules for `*.jks`, `*.keystore`, `*.p12`, `*.p8`, `*.mobileprovision`, `.env*`, `google-services.json` and `GoogleService-Info.plist` (research A-23).
- [X] T110 [P] [US5] Write `scripts/verify/checks/secrets.test.ts` (spawn mocked). No `gitleaks` on PATH gives `not-run (gitleaks not installed)` locally but `fail` when `CI` is set (A-18). It runs both `gitleaks git --log-opts=origin/main..HEAD` and `gitleaks dir .` with `.gitleaks.toml`. Any finding gives `fail`, naming the file and rule but never the secret value.
- [X] T111 [P] [US5] Write `tests/repo/ci-workflow.test.ts`. It parses `.github/workflows/ci.yml` with `yaml` (A-28) and asserts:
  - the triggers and concurrency from the contract;
  - jobs `static`, `android`, `ios` and `gate` with their runners and timeouts;
  - the exact `ios` `if:` expression;
  - `gate` has `needs` on all three and `if: always()`;
  - every upload step has `if: always()` and `retention-days: 14` (FR-022);
  - every third-party `uses:` is pinned to a 40-hex SHA with a version comment;
  - `FACEBREAK_ASSETS_TOKEN` is passed only to `android` and `ios`.
- [X] T112 [P] [US5] Write `scripts/ci/gate.test.ts` for `decideGate({ static, android, ios, event, draft })`. Success needs `static` and `android` to succeed. `ios` must succeed on a ready PR and on `workflow_dispatch`; a skipped `ios` is allowed only on drafts and branch pushes, with the message `iOS pending: mark ready for review`. Any failure or cancellation is red.
- [X] T113 [P] [US5] Write `scripts/ci/step-summary.test.ts`. A `summary.json` becomes a Markdown table for `$GITHUB_STEP_SUMMARY`, plus one `::error` annotation per `fail` check and one `::warning` per `flaky` check, each with the reason and details path.
- [X] T114 [P] [US5] Write `scripts/ci/install-gitleaks.test.ts`: the installer script downloads gitleaks 8.30.1 to a project-local or runner temp directory (never a global location) and refuses to run it when the SHA-256 does not match the pinned value.

### Implementation for User Story 5

- [X] T115 [P] [US5] Create `.gitleaks.toml`. Makes T109 pass.
- [X] T116 [US5] Implement `scripts/verify/checks/secrets.ts` and register `secrets`. Makes T110 pass.
- [X] T117 [P] [US5] Implement `scripts/ci/gate.ts`, `scripts/ci/step-summary.ts` and `scripts/ci/install-gitleaks.ts` (pinned version and SHA-256 for linux-x64). Makes T112, T113 and T114 pass.
- [X] T118 [US5] Create `.github/workflows/ci.yml` per [contracts/ci-gate.md](contracts/ci-gate.md). Use the action versions from research §1, resolve each to its full commit SHA, and keep the tag in a comment. Use `fetch-depth: 0` for `static`; enable KVM and use `ReactiveCircus/android-emulator-runner` (API 35, x86_64, google_apis, A-25) in `android`; use Maestro 2.12.1 in `android` and `ios`; write the step summary in every job; upload the artifacts from data-model.md `CiArtifact` with `retention-days: 14`; run `scripts/ci/gate.ts` in `gate`. Makes T111 pass.
- [X] T119 DONE 2026-11-26: the maintainer created FACEBREAK_ASSETS_TOKEN. Original: BLOCKED: maintainer touchpoint: create the repository secret `FACEBREAK_ASSETS_TOKEN`. Agents never create or read credentials. [US5] **Maintainer touchpoint (A-14)**: the maintainer creates the repository secret `FACEBREAK_ASSETS_TOKEN` (fine-grained, read-only, contents of `tombarreras/faces-ml-models` only). Agents never create or read credentials. Until then, `android` and `ios` fail with "models unavailable".
- [X] T120 CLOSED as not needed, not carried out (maintainer, 2026-12-31, docs/DECISIONS.md D-6). Original task: BLOCKED: needs throwaway branches pushed and PRs opened, which this pipeline stage may not do (no pushes). The `secrets` part was checked locally with a planted `test.keystore` (research.md Validation log). [US5] Check the independent test (quickstart Scenario 5) on throwaway branches, never on `main`. Push a branch with a planted failing unit test and open a draft PR: `static` and `gate` fail. Fix it and mark the PR ready: `ios` runs and `gate` is green. Download `verify-android` and `verify-ios` and time the spot check (SC-004, < 5 min). Push a branch with a dummy `test.keystore` file (added with `git add -f`, since `.gitignore` excludes it; random bytes, never a real key): `secrets` fails. Do not try a real push to `main` on `origin` (research A-35); the hook is proven by T012's end-to-end case and the deny rules by T013, so confirm both pass in this run's `unit` row. Close the throwaway PRs without merging, delete the branches, and record the outcomes and run URLs in the [research.md](research.md) Validation log.

**Checkpoint**: the gate cannot be bypassed by agents, and its evidence is kept for spot checks.

---

## Phase 8: Polish and cross-cutting concerns

**Purpose**: the success criteria that span stories, and documentation.

- [X] T121 [P] Write `README.md` sections on setup (`npm ci`, `assets:fetch`), the verify modes and what "done" means (local full verify plus the CI `gate`), and the golden regeneration procedure (`golden:record`, reviewing `git diff golden/`, commit message rule from Principle IV). This is the "documented procedure" of FR-011.
- [X] T122 CLOSED as not needed, not carried out (maintainer, 2026-12-31, docs/DECISIONS.md D-6). Original task: BLOCKED: Scenario 1 cannot pass yet (the fixture upload and an approved recording are pending, T093). Scenario 2 rows 1-4 and the release-guard row were run and recorded in research.md; the golden, e2e and device rows need a device build of the RN app (see T100, T108). Run quickstart Scenario 1 and Scenario 2 in full (every row of the planted-failure table, one at a time, reverting each). Confirm zero missed failures (SC-001) and record each row's result in the [research.md](research.md) Validation log.
- [X] T123 DONE (CI run 46283922389): every job under 30 min (android-build 7 min warm, android 10 min, ios 18 min) and the whole run in about 19 min, within SC-003 as amended. Original: BLOCKED: `npm run verify:fast` took about 28 s locally (recorded in research.md). The full CI duration needs CI runs on a pushed PR, which this stage may not create. Measure `npm run verify:fast` on the dev machine (target < 2 min) and the duration of a full CI run (target < 30 min) (SC-003). If either is over, speed it up without dropping checks (for example caching `release-guard`'s export inputs, or Gradle and Pods caches), and record the timings in the [research.md](research.md) Validation log.
- [X] T124 CLOSED as not needed, not carried out (maintainer, 2026-12-31, docs/DECISIONS.md D-6). Original task: BLOCKED: needs 20 CI runs on the feature PR, which does not exist yet (this stage does not push or open PRs). Run the CI workflow 20 times on one unchanged commit (Scenario 6, SC-005). Before the maintainer merges, `ci.yml` is not on `main`, so `workflow_dispatch` is unavailable and agents may not push to `main` (research A-33): use the feature PR's head commit, with no pushes in between, and repeat its run with `gh run rerun <run-id>` (never `--failed` only) until 20 completed runs exist. Count smoke-flow `fail` and `flaky` results separately (≤ 1 `fail` allowed) and record them in the [research.md](research.md) Validation log. If `ios` is included, check the Actions minutes budget first (A-21). If the budget does not allow it, run Android only and record that. Record that the maintainer may repeat the measurement with `workflow_dispatch` on `main` after the merge.
- [X] T125 DONE (CI run 46283922389): the full gate passed with static, android-build, android and ios all green. Original: BLOCKED: the full verify cannot pass on this machine (no Android native build toolchain for the RN app, no Maestro, fixture upload pending), and the CI gate needs a PR. Run `npm run verify` (full) on the final branch state and confirm `RESULT: PASS` with only the iOS rows `not-run`. Confirm the CI `gate` is green on the feature PR. Update the `Status` of [spec.md](spec.md) only if the maintainer asks.

---

## Dependencies and execution order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup; blocks every story.
- **US1 (Phase 3)**: depends on Foundational. Every later story registers its checks in the US1 harness, so US1 blocks the `scripts/verify/checks/*` tasks of US3, US2, US4 and US5. Their core, app and test tasks can start right after Foundational.
- **US3 (Phase 4)**: depends on US1 for T061-T062 only.
- **US2 (Phase 5)**: core golden tasks (T066-T075, T085-T089) depend only on Foundational. The device tasks (T097-T100) depend on US3: the fixture map (T055), PNG decoding (T053) and `build-android` (T062).
- **US4 (Phase 6)**: depends on US1 and US3 (build and install). `golden-ios` (T107) depends on US2's `golden-device.ts` (T099).
- **US5 (Phase 7)**: depends on US1 (verify) and, for the `android` and `ios` jobs to be green, on US2 to US4. T118 can be written as soon as US1 is done.
- **Polish (Phase 8)**: depends on every story.

### Within each story

- Test tasks first; each must fail before the implementation task that makes it pass.
- Core types and functions, then adapters, then UI and routes, then harness check registration.
- Maintainer touchpoints (T093, T119) do not block any other task. The checks they feed fail visibly until they are done.

### Parallel opportunities

- Setup: T003-T008 in parallel after T002.
- Foundational: all five tests (T011-T015) in parallel; T018 and T019 in parallel.
- US1: T021-T028 in parallel; T029 and T034 in parallel.
- US3: T037-T051 in parallel; T052, T053, T057 and T058 in parallel; T063 and T064 in parallel.
- US2: T066-T084 in parallel; T085-T088 and T097 in parallel.
- US4: T101-T104 in parallel.
- US5: T109-T114 in parallel; T115 and T117 in parallel.
- After US1, the core-only parts of US3 and US2 can be worked on at the same time.

## Parallel example: User Story 2

```text
# All core golden tests at once:
Task: "T066 model-names.test.ts"   Task: "T067 labels.test.ts"
Task: "T068 resize.test.ts"        Task: "T069 input-tensor.test.ts"
Task: "T070 geometry tests"        Task: "T071 schemas.test.ts"
Task: "T073 comparator.test.ts"    Task: "T074 preflight.test.ts"

# Then the independent core implementations:
Task: "T085 model-names.ts + labels.ts"   Task: "T086 resize.ts + input-tensor.ts"
Task: "T087 geometry"                     Task: "T088 schemas.ts + canonical-json.ts"
```

## Parallel example: User Story 3

```text
Task: "T037 frame.test.ts"   Task: "T038 config.test.ts"   Task: "T043 fake-frame-source.test.ts"
Task: "T048 main-screen.test.tsx"   Task: "T049 release-guard.test.ts"
```

## Implementation strategy

### MVP first (User Story 1)

1. Phase 1 and Phase 2: the project compiles, core is fenced, and `main` is protected.
2. Phase 3 (US1): `npm run verify -- --only typecheck,lint,core-boundary,unit` is a real gate.
3. Stop and check T036. From here on every task is judged by this gate.

### Incremental delivery

1. US3: the fake camera and the release guard. The first Android test build.
2. US2: the golden gate on Android (needs the maintainer's fixture approval for the final state).
3. US4: the e2e harness, recordings, the iOS build and checks.
4. US5: CI and the `gate` check. iOS is proven here.
5. Polish: the success criteria are measured and recorded.

The fast and full modes report checks that are not built yet as `fail (not implemented)` (A-29), so
until US5 is done, interim progress is checked with `--only`, which prints `NOT A COMPLETION GATE`.

## Notes

- Never weaken, skip or delete a test to make it pass. A check is never reported `pass` unless it ran and passed.
- Never commit `*.tflite`, fixture images, signing material or credentials (Principle VI, FR-007, FR-013).
- Never push to, commit to or merge into `main`. Throwaway PRs for T120 are closed, not merged.
- Commit after each task or logical group, on `001-test-ci-foundation`.

---

## Phase 9: Convergence

- [X] T126 DONE 2026-11-26 with T096 (Galaxy A54). Original note: The only system image is `android-37.2-beta3/google_apis_playstore_ps16k` (16 KB page size, which the native TFLite library cannot load), no device is attached, and installing a 4 KB page-size image is a machine-level change. [US2] Make the still-failing `golden-preflight` check pass. Record `golden/references/model/*.json` (all 14 models) and `golden/references/pipeline/*.json` with `npm run golden:record -- --native C:\projects\tombarreras\facebreak --device <serial>` on a 4 KB page-size emulator (for example API 35 `google_apis` x86_64) or a device. Validate them with `parseReferenceFile`, commit them, and confirm that `npm run verify -- --only golden-preflight` passes without changing the check, per FR-008, FR-011, FR-012 and SC-002 (missing)
