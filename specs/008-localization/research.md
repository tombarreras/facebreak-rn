# Research: Localization (008)

## Assumptions

Decisions taken unattended during `/speckit-clarify` (session 2026-12-19); each is also recorded in
spec.md § Clarifications.

- **A-1 Delegated reviews**: every review the spec assigns to the maintainer (FR-005 combined-fragment
  messages, FR-023 machine translations, FR-025 loanword confirmations, the Simplified Chinese pass) is
  performed by the coding agent under constitution v1.3.0 "Delegated reviews" and logged below.
  Translating the privacy notice (spec 007) is a machine-translation review, not legal sign-off: the English
  notice stays authoritative and each translation says so (spec Assumptions), so no maintainer-only step
  is needed for it.
- **A-2 SC-001 scope**: native-equality applies only to entries whose origin is still native import;
  re-translated (FR-025) or fixed entries are reported by origin instead.
- **A-3 Re-import conflicts**: edited entries are kept; the import lists conflicts and exits non-zero.
- **A-4 Percent and number formats**: a committed per-locale table generated from a pinned CLDR release,
  applied without `Intl` (extends 003 research §3 from en/es to every shipped locale).
- **A-5 Pseudo-locale tags**: `en-XA` (LTR) and `ar-XB` (RTL), Android's standard tags, used on both
  platforms in development and test builds only.

## Delegated reviews

None yet. Each review done during implementation is added here with what was reviewed, what was checked
and what was decided.
