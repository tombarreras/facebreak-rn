# Research: All Classifiers, Display Rules & Golden Parity

Started by the clarify stage on 2026-12-18. The plan stage extends this file.

## Assumptions

- **A-1 Gendered locales follow FR-037, not "Spanish only"** (FR-026, User Story 6). FR-026 and
  User Story 6 still said "Spanish" after the maintainer's 2026-11-25 cross-spec decision (FR-037,
  008 FR-021) widened the feminine form to every locale whose feminine strings differ. FR-037 is the
  later, explicit decision, so FR-026 and User Story 6 were reworded to defer to it.
- **A-2 Gender classifier reuses its own frame output for the wording form** (FR-026). Native
  (`GenderClassifier.kt`) lazily runs GenderModel2 a second time on the same `ModelInput`; the input
  is identical, so the unaveraged output is identical. Reusing it avoids a redundant inference with
  no visible change.
- **A-3 Premium marker announcement** (FR-003, 002 FR-028). The spoken "premium" label satisfies
  002's "announced as locked"; no extra "locked" word, to avoid a double announcement.
- **A-4 Saved-selection read or write failure** (FR-034). Unreadable means Age; a failed save is
  silent and the session keeps the choice. Native never persisted the selection, so there is no
  native error behaviour to match.

## Delegated reviews

None at the clarify stage. FR-037's core-generated feminine goldens and the fixture selections are
reviewed when they are produced (implement stage).
