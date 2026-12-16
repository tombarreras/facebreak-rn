# Feature Specification: Face census, new pipeline fixtures and post-merge validation

**Feature Branch**: `010-census-and-post-merge`

**Created**: 2026-11-30

**Status**: Draft

**Input**: Split out of 009 (Foundation amendments) on 2026-11-30, by the maintainer's decision. The
remaining 009 work needs `record-references.yml` and 009's cache changes on main before it can run, and
they reach main only when 009 merges. This feature finishes that work: re-record every pipeline reference
with a face census, then switch on the census rules. It also adds the GenderModel2, HairStyleModel4 and
EyeColorModel3 pipeline fixtures and the two-face still fixture, and validates 009's Android cache, iOS
cache and 16 KB checks on main.

## Overview

009 built the tooling for all its user stories. It did not finish the parts that need a run on main
(009 research A-26):

- **Recording**: GitHub runs a `workflow_dispatch` workflow only when the file exists on the default
  branch, so `record-references.yml` cannot record anything until 009 merges. The census rules (near-tie,
  clear multi-face, per-model pipeline minimum) stay off on main (`CENSUS_RULES_ENABLED = false`) until
  every pipeline reference carries a census. Turning them on earlier would make main's preflight fail.
- **Cache validation**: 009's Gradle and iOS caches save only from main. Their success criteria can only
  be measured on pull requests opened after main has saved.

The normative requirement text stays in `specs/009-foundation-amendments/spec.md`. This spec names which
of those requirements it delivers and adds only what the split itself needs.

## Clarifications

### Session 2026-11-30

- Q: Is anything re-specified? → A: No. 009's FR and SC text applies unchanged. This spec only moves the
  work and its acceptance here.

### Session 2026-12-01

- Q: If the arm64 (default) set cannot be recorded in CI, what may still land, and do the census rules switch on? → A: The x86_64 and iOS re-recordings (with census) may be committed with the census rules still off. The new pipeline fixtures, the arm64 re-recording and the switch-on wait until the arm64 set is recorded; that step is reported as blocked with the maintainer action from 009 A-10, and the rules are never switched on early or weakened (answered from 009 research A-10 and A-26, and FR-002 of this spec).
- Q: Which CI runs count toward the "10 consecutive pull request runs" in 009 SC-005, SC-007 and this spec's US4? → A: Full CI workflow runs on this feature's own pull request that start after main's warm caches exist, including pushes and re-runs of the whole workflow (`gh run rerun`); each counted run is recorded with its run ID and date (answered from 009 SC-005 and SC-007; skill's recommended option, since public-repository runners cost nothing per 009 research).
- Q: Is US4 (iOS flows back under 3 minutes) required to succeed before this feature merges? → A: No. US4 is required to investigate, try the options and measure; the merge needs the 10-run timings recorded either way. 001 FR-016's iOS ceiling returns to 3 minutes only if all attempts in those runs finish in under 3 minutes; otherwise it stays at 6 minutes with the reason recorded. The flows' own in-flow waits keep failing a stuck app within 3 minutes of launch in both cases (answered from 001 FR-016 as amended 2026-12-01 and this spec's US4 Independent Test).
- Q: When is SC-006 measured? → A: On or after 2026-12-08, one week after 009 merged (2026-12-01, merge commit 1dfa5e8). If this feature is otherwise finished earlier, 009 research records SC-006 as pending with that due date, and the merge does not wait for it (answered from this spec's Assumptions and 009 SC-006).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every pipeline reference carries a face census, and the census rules are on (Priority: P1)

The coding agent dispatches `record-references.yml` on main, records the x86_64, arm64 and iOS pipeline
sets again with a face count and the two largest face areas per output, and commits them. In the same
commit it switches on the census rules.

**Why this priority**: until it lands, 002 FR-041 (no near-tie fixtures) is not enforced by the gate.

**Independent Test**: the gate catches each census plant in 009 quickstart §5: a near-tie
`[1000, 970]` fixture, a model below its pipeline minimum, a missing `faceCount` and a missing approver.

**Acceptance Scenarios**:

1. **Given** the re-recorded references, **When** preflight runs with the census rules on, **Then** it
   passes on unchanged main (009 FR-014 to FR-016, FR-026).
2. **Given** an unflagged near-tie fixture is planted, **When** the gate runs, **Then** it fails naming
   the fixture, the reference set and both areas.
3. **Given** a recording run on an arm64 set, **When** no arm64 device is available to CI, **Then** that
   step is reported as blocked (009 A-10). The rules are not weakened to make it pass. The x86_64 and
   iOS re-recordings may still be committed with the rules off; the new fixtures and the switch-on wait.

### User Story 2 - GenderModel2, HairStyleModel4 and EyeColorModel3 have pipeline coverage (Priority: P1)

Delivers 009 US4 (FR-019 to FR-025) and SC-003. It also delivers the two-face still fixture from 009
FR-027 (`still/two-faces`, which uses the A-15 two-face photo) and the 001 FR-007 amendment note
(009 FR-044).

**Independent Test**: CI `golden-android` and `golden-ios` pass with at least 3 pipeline fixtures per
model, and every new fixture has a delegated-review entry and an approver.

### User Story 3 - The caches and the 16 KB lane are measured on main (Priority: P2)

This story covers four pieces of validation:

- **Cache cleanup**: delete the old feature-branch caches once (009 FR-035).
- **Cache numbers**: measure 009 SC-005 (warm Android restores) and SC-006 (caches at most 8 GB one week
  after 009 merged).
- **iOS cache**: validate the warm cache and measure SC-007. If SC-007 is met, change 001 SC-003 back
  (009 FR-041, FR-042).
- **Pending plants**: run the APK-level 16 KB plants (009 SC-001) and the parts of 009 quickstart that
  needed CI.

**Independent Test**: each measurement and planted outcome is recorded with its date in
`specs/009-foundation-amendments/research.md`, which keeps 009's records in one place.

### User Story 4 - iOS flows fit in 3 minutes again (Priority: P3)

001 FR-016 was amended on 2026-12-01 to give each iOS flow attempt up to 6 minutes. Each iOS flow
spent 2 to 3 minutes on overhead: Maestro's XCTest driver start-up, the `clearState` reinstall, and a
cold start of 36 to 48 seconds before the main screen.

The coding agent finds out where this time goes and cuts it, then measures the result. Options include
clearing app data without reinstalling, keeping one driver session across flows, and finding why the
cold start is slow.

**Independent Test**: over 10 PR runs (counted as in FR-006), every iOS flow attempt finishes in under 3 minutes. If it does,
001 FR-016's iOS ceiling goes back to 3 minutes. If not, the timings are recorded and the ceiling stays
at 6 minutes.

### Edge Cases

- **Recording changes existing values**: the re-recording moves an existing reference value by more than
  the 0.02 tolerance. The commit calls out every value that moved (Principle IV).
- **A new fixture is a near-tie or has no face**: it is re-selected with `--census`, never kept with the
  rule weakened.
- **SC-007 is not met after 10 warm runs**: apply 009 research R-9 plan B and record the numbers. 001
  SC-003 keeps 45 minutes for iOS. (Amended 2026-12-16: SC-007 is now "at least 80% of the counted iOS
  jobs that got a macOS runner finish within the 45-minute limit"; plan B and a second set of runs are
  dropped, and a miss is recorded with its cause. Research A-40.)

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: This feature MUST deliver 009 FR-014 to FR-016, FR-019 to FR-026, the `still/two-faces`
  part of FR-027, FR-035, FR-041 and FR-042, and the 001 FR-007 note required by FR-044, as written in
  009's spec.
- **FR-002**: The census rules MUST switch on in the same commit that adds the census-bearing references.
  At no point may main have the rules on without the references, or references that fail them.
- **FR-003**: The 009 tasks moved here are T040, T045, T046, T053, T054, T077, T079, T080, T081, the
  `still/two-faces` half of T089, and the CI-only sections of T094. This feature's tasks.md MUST cover
  each of them.
- **FR-004**: No fixture image, model file or credential is committed (Principle VI). Fixture approval
  is a delegated review recorded per photo (constitution, Delegated reviews).
- **FR-005**: If the arm64 set cannot be recorded, the x86_64 and iOS census re-recordings MAY be committed
  with `CENSUS_RULES_ENABLED` still false. The new pipeline fixtures (which need references in every set)
  and the switch-on MUST wait for the arm64 recording, and the blocked step MUST name the maintainer action
  from 009 A-10.
- **FR-006**: A "pull request run" for 009 SC-005, SC-007 and US4 is a full CI workflow run on this
  feature's pull request that starts after main's warm caches exist; pushes and whole-workflow re-runs both
  count. Each counted run MUST be recorded with its run ID and date in 009 research.
- **FR-007**: US4 MUST identify where the iOS per-flow overhead goes, try at least one of the listed
  reductions, and record per-attempt timings over 10 runs. 001 FR-016's iOS ceiling MUST return to 3
  minutes only if every attempt in those runs finishes in under 3 minutes; otherwise it stays at 6 minutes
  with the timings and reason recorded. Android's ceiling and the flows' in-flow 3-minute waits are
  unchanged.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: `CENSUS_RULES_ENABLED` is true on main, and the full gate is green.
- **SC-002**: 009 SC-003 and SC-004 hold: all 14 models have pipeline coverage on Android and iOS, with
  no near-tie fixture in use and at least one clear multi-face fixture.
- **SC-003**: Every planted census and 16 KB defect listed in 009 SC-001 is caught, with the outcomes
  recorded.
- **SC-004**: 009 SC-005, SC-006 and SC-007 are measured and recorded. 001 SC-003 is amended back to 30
  minutes if SC-007 is met, and otherwise left at 45 minutes with the reason recorded. (Amended
  2026-12-16: 001 SC-003 stays at 45 minutes for iOS either way; research A-40.)
- **SC-005**: Per-attempt iOS flow timings over 10 runs are recorded, and 001 FR-016 states the iOS
  ceiling the timings support (3 minutes if every attempt is under 3 minutes, otherwise 6).

## Assumptions

- 009 is merged, so `record-references.yml`, the census tooling, the still-fixture script and the cache
  changes are on main.
- Recording the arm64 set needs either the CI arm64 path in 009 research R-7 or the maintainer's Galaxy
  A54. If neither is available, that step is reported as blocked (009 A-10).
- SC-006 is measured on or after 2026-12-08, one week after 009 merged (2026-12-01). If this feature is
  otherwise finished before then, it records that SC-006 is still pending, with that due date, rather
  than waiting.
