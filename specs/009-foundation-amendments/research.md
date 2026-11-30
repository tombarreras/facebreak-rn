# Research: Foundation amendments (009)

## Assumptions

Decisions made by the agent during the unattended clarify stage (2026-11-30). Each is also recorded in
spec.md under "Clarifications".

- **A-1 16 KB check target**: the check inspects the Android package CI already builds for the device
  checks, plus a local release package when one exists. No extra release build is added to CI, because
  native libraries are the same across build variants and an extra build would cost CI time (FR-006).
  Source: spec US1 independent test, 001 CI layout.
- **A-2 001 SC-003 wording after SC-007 is met**: "every CI job finishes in under 30 minutes with a warm
  cache; a cold iOS run finishes in under 45 minutes". The iOS job timeout stays at 45 minutes so cold runs
  (first run, dependency change, eviction) do not fail. This removes the contradiction between FR-041's
  original "every job under 30 minutes" and US7 scenario 4 / SC-007's cold-run limit. Source: spec SC-007.
- **A-3 Face census platforms**: recorded on Android arm64, Android x86_64 and iOS, i.e. every platform
  that has pipeline references. The existing references (for example
  golden/references/pipeline/FaceShapeModel1000d.json) record only `faceFound`, so the recorder in
  tools/golden-recorder must also write the face count and the two largest face areas. The native app
  itself is not modified. Source: 001 per-architecture golden layout (001 spec, research A-49).
- **A-4 Test-only code area**: `src/testing/`. metro.config.js replaces every module under it with the
  same-named file in `src/testing-stub/` for production builds, so stubs are production code and need no
  registry entry. Source: 001 code.
- **A-5 50 MP fixture**: generated reproducibly by upscaling an existing private face fixture, so 004 can
  classify it (004 Edge Cases, SC-001, SC-003 require 50 MP photos to be shown and classified). Because it
  contains a real face it stays private and is published to the private store like other face fixtures.

## Delegated reviews

None yet in this stage. Fixture selection approvals (FR-022) are recorded here when fixtures are chosen.
