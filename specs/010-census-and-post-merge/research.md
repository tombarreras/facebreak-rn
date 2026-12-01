# Research: Face census, new pipeline fixtures and post-merge validation

## Assumptions

Recorded by the unattended clarify stage on 2026-12-01 (constitution, Autopilot). Each is also encoded in
spec.md under Clarifications, Session 2026-12-01.

- **A-1 Partial recording when arm64 is blocked**: if the arm64 emulator cannot record the default set in
  CI and no phone is attached, the x86_64 and iOS census re-recordings may still be committed with
  `CENSUS_RULES_ENABLED = false`, because census fields are additive and preflight ignores them while the
  rules are off. The new fixtures need references in every set, so they and the switch-on wait for arm64.
  Source: 009 research A-10 and A-26, spec FR-002.
- **A-2 Which runs count as "10 consecutive pull request runs"**: full CI workflow runs on this feature's
  own pull request after main's warm caches exist, including whole-workflow re-runs, each recorded with
  run ID and date. A dedicated stream of separate pull requests is not needed, and runners cost nothing
  for this public repository (009 research).
- **A-3 US4 is measured, not mandated to succeed**: the merge needs the investigation and 10-run timings;
  001 FR-016's iOS ceiling returns to 3 minutes only if every attempt is under 3 minutes.
- **A-4 SC-006 due date**: 009 merged on 2026-12-01 (merge commit 1dfa5e8), so SC-006 is due on or after
  2026-12-08. Before then it is recorded as pending with that date.

## Delegated reviews

None in the clarify stage.
