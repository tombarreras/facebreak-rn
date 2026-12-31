# FaceBreak Constitution

FaceBreak is a cross-platform (iOS + Android) React Native / Expo app that classifies faces with
on-device TFLite models, some of them deliberately humorous.

## Core Principles

### I. Spec First

- Work on any feature MUST start with a spec (`/speckit-specify`), followed by a plan and tasks,
  before any production code is written.
- Behaviour changes MUST update the spec first; the code follows the spec, not the other way round.
- Exploratory spikes are allowed but MUST be thrown away or folded into a spec before they merge.

Rationale: the specs are the source of truth for both people and agents, and keep automated
implementation aligned with intent.

### II. Pure TypeScript Core

- All app logic MUST live in a pure TypeScript core. That includes classification flow, result
  ranking, model selection, premium and entitlement rules, settings, and state.
- The core MUST NOT import React Native, Expo, or native modules, and MUST run under Jest in
  Node.js alone.
- Native and UI layers MUST stay thin adapters: rendering, camera access, model execution, and
  platform APIs only, with no business rules.
- Every core module MUST have Jest unit tests.

Rationale: a platform-free core is fast to test, identical on iOS and Android, and easy for agents
to change safely.

### III. Injectable Camera Pipeline

- The camera pipeline MUST accept injected frames (still images, recorded sequences, or
  synthetic frames) through the same interface as the real camera.
- Every feature that consumes camera input MUST be testable without a physical camera, on
  simulators, emulators, CI, and device farms.

Rationale: camera-dependent code is otherwise untestable in automation.

### IV. Golden-Output Model Tests

- Every shipped model MUST have golden-output tests: a fixed set of input images with recorded
  expected outputs (labels and scores within a stated tolerance).
- Golden tests MUST pass before any change to model files, the inference runtime,
  preprocessing, or postprocessing merges.
- Intentionally changing a golden output MUST be called out explicitly in the change and
  justified (for example, a retrained model).

Rationale: model results can drift silently when runtimes or preprocessing change; golden tests
make drift visible.

### V. End-to-End Coverage with Maestro

- Every user-facing feature MUST have at least one Maestro end-to-end flow that covers its primary
  acceptance scenario.
- End-to-end flows MUST run against the fake (injected) camera, never a live one.
- A feature is not done until its Maestro flows pass on Android and the iOS flows pass on iOS.
- The iOS flows are a small subset of the Maestro flows, tagged `ios`. They MUST include the smoke
  flow and a flow that shows a classification result. A feature whose behaviour depends on iOS-only
  native code that no iOS check covers MUST add or extend an iOS flow, or justify in its plan why not.

Rationale: unit tests prove the core; end-to-end tests prove the shipped app actually works.
(Amended 2026-12-30: ML Kit has no arm64 simulator build, so CI runs the iOS app under Rosetta, too
slowly for the full set to finish; 010 research A-52.)

### VI. No Secrets in the Repository

- Signing keys, keystores, provisioning profiles, certificates, API keys, and credentials MUST
  NOT be committed. This includes `*.jks`, `*.keystore`, `*.p12`, `*.p8`, `*.mobileprovision`,
  and `.env*`.
- Secrets MUST come from the environment, CI secret stores, or EAS credentials.
- A committed secret MUST be treated as compromised: rotate it, then purge it from the history.

Rationale: this is a public résumé repository, and a leaked signing key cannot be taken back.

## Technology & Platform Constraints

- Stack: React Native with Expo, written in TypeScript with strict mode on.
- Targets: iOS and Android from a single codebase. Platform-specific code MUST sit behind
  a shared interface.
- Inference MUST run on-device with TFLite models; classification MUST NOT require a network
  connection.
- Testing: Jest for the core and unit tests, Maestro for end-to-end tests.
- Humorous models are a deliberate part of the product. Specs MUST describe their intended tone,
  and they MUST be presented as entertainment.
- Privacy:
  - The app MUST NOT include advertising or tracking SDKs, and MUST NOT add analytics of its own.
  - One exception is allowed: Google ML Kit (on-device face detection) sends Google diagnostics
    and usage metrics about the API (device and app details, performance, events, error codes,
    a per-installation identifier), never photos, frames, or results. Google documents no way to
    turn this off. It MUST be disclosed in the in-app privacy notice, the hosted policy, the iOS
    privacy manifest, and both store privacy forms.
  - Photos, camera frames, and classification results MUST NOT leave the device, except when
    the user explicitly shares a result.
  - Network access is limited to the app stores' purchase APIs and ML Kit's diagnostics.
  - No data is used for tracking, so no iOS App Tracking Transparency prompt is needed; ML Kit's
    diagnostics are disclosed, not consented to by a form. Adding any other data collection
    requires an amendment to this constitution.

  Rationale (amended 2026-12-22): no face detector without telemetry keeps parity with the native
  app's ML Kit face boxes and golden references (007 research A-41, A-45).

## Release & Migration Constraints

The Android build replaces the existing Google Play listing as an update for current users. The
iOS build is a new App Store listing.

- The Android application ID MUST remain `com.thomasjbarrerasconsulting.faces`, signed through
  the existing Play App Signing setup.
- The Android `versionCode` MUST be greater than 54, the last release of the native app.
- The premium in-app product ID MUST remain `premium`. Existing purchases MUST be recognized
  and restored automatically on first launch, with no action from the user.
- Premium unlocks the Ancestry and Character Flaws classifiers. There are no ads to remove.
- Feature parity: the first Play release MUST include every native-app feature that has not
  been explicitly retired. Retired so far:
  - ads
  - analytics
  - the GDPR consent form
  - the analytics and personalized-ads switches
- Play releases MUST use a staged rollout. The rollout MUST pause if crash rates or ratings get
  worse than the native app's baseline.
- Minimum Android version is whatever the chosen Expo SDK supports. Users on older devices keep
  the last native release; check how many there are in Play Console before the first release.
- Settings saved by the native app need not be migrated. Premium status MUST be.

## Development Workflow & Quality Gates

- Process: constitution → specify → clarify → plan → tasks → implement → converge. Implement and
  converge repeat until converge reports no remaining work.
- Each plan MUST include a Constitution Check confirming compliance with Principles I–VI, or
  documenting a justified exception.
- Merge gates. A change MUST NOT merge unless all of these pass:
  - type check
  - lint
  - Jest
  - golden-output tests (when the change touches models or inference)
  - the Maestro flows for the affected features
- Agent-produced changes are held to the same gates and review as human changes.
- Changes reach main only by merging a pull request whose CI gate is green, never by a direct
  push. The hosting service enforces this: main requires the `gate` check.
- Autopilot. Features are built unattended, and the coding agent merges its own feature pull
  requests without asking, when all of these hold:
  - the CI gate is green on the pull request's head commit;
  - the pipeline's independent review has no confirmed finding left unfixed;
  - the pull request is not a draft (the pipeline converged and its full verify passed).
  The agent merges only through the hosting service's pull request merge, never bypassing
  required checks, never with auto-merge, never by pushing to main or force-pushing. When a
  condition fails, the agent leaves a draft pull request and reports why.
- Delegated reviews. Review and approval steps that specs assign to the maintainer (fixture
  selections, machine translations, user-facing wording) are delegated to the coding agent. It
  records each one in the feature's research.md under "Delegated reviews", with what it checked,
  so the maintainer can spot-check after merge. Only the maintainer handles credentials, store
  and payment accounts, signing material, legal text sign-off and anything that costs money; the
  agent stops and asks for those, batching its questions.

## Governance

- This constitution supersedes other project practices. Where guidance conflicts, it wins.
- Amendments are made with `/speckit-constitution`. Each amendment MUST state its rationale and
  include a Sync Impact Report for review.
- Versioning follows semantic versioning:
  - MAJOR: a principle is removed or redefined incompatibly.
  - MINOR: a principle or section is added or materially expanded.
  - PATCH: clarifications and wording only.
- Specs, plans, and reviews MUST verify compliance. Any added complexity or exception MUST be
  justified in the plan.

**Version**: 1.5.0 | **Ratified**: 2026-11-24 | **Last Amended**: 2026-12-30
