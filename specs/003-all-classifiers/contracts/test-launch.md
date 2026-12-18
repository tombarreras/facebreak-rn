# Contract: Live Screen Additions, Test Launch Arguments, Surfaces and Flows

Extends 002's [live-screen.md](../../002-live-camera-classification/contracts/live-screen.md) and
[test-launch.md](../../002-live-camera-classification/contracts/test-launch.md).

## Live screen additions

| testID | Element | Rule |
|---|---|---|
| `classifier-option-<id>` | picker entry, for each of the 11 IDs | 002 pattern; IDs from data-model.md |
| `classifier-option-<id>-premium` | crown icon inside a marked entry | present iff `entry.premium`; hidden from screen readers |
| `framing-entertainment` | text under `live-result` | shown iff result lines are shown (FR-029, FR-031) |
| `framing-ancestry` | text under `framing-entertainment` | shown iff Ancestry lines are shown (FR-030) |

The framing texts are separate accessible elements (`accessibilityRole="text"`), not part of
`live-result`'s label or of announcements (FR-040). Style: 75 % of the result font size, 80 % opacity
white, same shadow as results; they never cover the face box more than the result text does (002
placement rules).

## New launch arguments (test and development variants only)

| Argument | Values | Default | Effect |
|---|---|---|---|
| `entitlement` | `free` \| `pending` \| `premium` | `free` | Status behind `premiumEntitlements` for the default catalogue; the test premium double counts requests (`premium-requests`) |
| `locale` | `en` \| `es` | `en` | Messages, percent pattern and gendered-locale flag |

`catalogue=default` now means the 11-entry `CATALOGUE`. Invalid values show `frame-source-error` with
the argument name (001 behaviour). Production ignores both (constant `free`, `en`; research A-5, A-7).

## Release-guard surfaces (`scripts/verify/release-guard/surfaces.json`)

| name | requirement | marker | modules (under `src/testing/`) |
|---|---|---|---|
| `test-entitlement` | 003 FR-003, FR-005 | `FACEBREAK_TEST_ENTITLEMENT` | `test-entitlement.ts` |
| `test-locale` | 003 FR-026 | `FACEBREAK_TEST_LOCALE` | `test-locale.ts` |

Stubs in `src/testing-stub/` return `CONSTANT_FREE` and `'en'`. `test-catalogue.ts` keeps its marker;
its stub now returns `CATALOGUE`.

## Maestro flows (`e2e/flows/`)

All use `frameSource: fake`, `fps: "15"`, the `.test` app. Expected first lines marked *(computed)*
come from `npm run golden:e2e-lines` and are checked by `tests/repo/e2e-flows.test.ts`.

### `classifiers-free.yaml` (US1, US4, SC-004, SC-005)
`clearState`, one e2e-stable fixture → `live-result` matches `Apparent age: \d+( years \(\d+ to \d+\))?`
and `framing-entertainment` visible → for each free classifier (Character, Emotions, Eye Color, Face
Shape, Gender, Hair Color, Hair Style, Physical Features): open picker, tap
`classifier-option-<id>`, within 2 s `live-result` matches that classifier's pattern and no longer
contains `Apparent age`, `framing-entertainment` visible, `framing-ancestry` not visible.
Split into `classifiers-free.yaml` (Character to Face Shape) and `classifiers-free-2.yaml` (Gender to
Physical Features), each with its own `clearState` launch and Age check, to stay inside the 3-minute
Android budget (research A-30).

### `classifiers-parity.yaml` (US2)
Per classifier with a stable fixture (research A-13): `launchApp` `clearState` with that fixture → pick
the classifier → `live-result` contains the *(computed)* first line. Character Flaws and Physical
Features use patterns. Split into two files if a run exceeds the 3-minute Android budget.

### `classifiers-premium.yaml` (US3, US4, SC-004, SC-005, SC-007)
1. `entitlement: free` → picker shows 11 options in FR-002 order; `classifier-option-ancestry-premium`
   and `classifier-option-character-flaws-premium` visible, no other `-premium` → tap Ancestry →
   `premium-requests` = `1`, picker label still contains "Age", `live-result` matches the Age pattern.
2. `entitlement: pending` → markers still visible; tapping Character Flaws increments
   `premium-requests`.
3. `entitlement: premium` → no `-premium` element → choose Ancestry → `live-result` matches
   `.+ \(\d+%\)`, `framing-entertainment` and `framing-ancestry` visible → choose Gender →
   `framing-ancestry` not visible, `framing-entertainment` visible → choose Character Flaws →
   `live-result` matches `Character Flaws\. .+ \(\d+%\)`, `premium-requests` = `0`. The Ancestry
   and Character Flaws results are each waited for with a 2000 ms timeout (SC-004, research A-29).

### `classifier-persistence.yaml` (US5, SC-006)
`clearState` → Age pattern → choose Emotions → `launchApp` without `clearState` → picker label contains
"Emotions" and two lines matching `.+ \(\d+%\)` → `launchApp` `clearState` → Age pattern. Then
`entitlement: premium`, choose Ancestry, relaunch with `entitlement: free` (no clearState) → Age shown,
`premium-requests` = `0` (US5 AC2).

### `classifiers-spanish.yaml` (US6)
`locale: es`, a fixture whose GenderModel2 top label is Female *(computed)* → choose Gender →
`live-result` contains `Femenina (` → relaunch (clearState) with a Male fixture → `Masculino (`. Then
Character on the female fixture → first line equals the *(computed)* feminine es line. Both fixtures
have a GenderModel2 margin above 0.5 in every reference set; when no fixture with Character references
qualifies, the next gendered classifier with a stable line (Emotions) is used instead (research A-31).

Existing flows: `live-controls.yaml` keeps using `catalogue: test`; flows that expect Age at launch use
`clearState` on their first launch (already true for 002's flows; checked by the repo test).
