# Research: Settings, Privacy Notice, Licenses, and In-App Review

## Assumptions

Recorded by the unattended clarify stage on 2026-12-19 (constitution v1.3.0, "Autopilot"). Each is
also encoded in `spec.md` under Clarifications, Session 2026-12-19.

- **A-1 Review streak saturates at 6.** Native `Review.kt` caps the count at 6 and re-checks the time
  rules on every later change, so a streak that reached 6 too early still triggers once the rules are met.
  Ported as-is (FR-070).
- **A-2 Backgrounding does not reset the streak.** Native resets only on taps of other controls, never
  in `onPause`/`onResume`. A cold start begins a new session (FR-071, FR-072).
- **A-3 Numeric settings use a text field.** Native uses `EditTextPreference` (`numberDecimal`); the
  spec's Maestro scenario types "abc", which a slider cannot express. The earlier "slider is acceptable"
  assumption was removed (FR-016a).
- **A-4 More than one decimal place is refused, not rounded** (FR-010). Native has no rule; refusal
  matches FR-017 and keeps validation predictable.
- **A-5 Privacy contact is one configured email** matching the store listings' developer contact
  (FR-040). The address itself is a release-time configuration value; it does not block planning or
  implementation, and the release checklist confirms it.
