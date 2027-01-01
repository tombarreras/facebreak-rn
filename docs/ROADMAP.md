# Roadmap

What is built, and what is left before the first store release. Update the Status cell in the pull
request that changes it. Status starts with `Done`, `In progress`, `Ready` or `Blocked:`; the status
dashboard reads this table, so keep its five columns.

## Queue

| ID | Milestone | Spec | Depends on | Status |
|----|-----------|------|------------|--------|
| 001 | [Test and CI foundation](../specs/001-test-ci-foundation/spec.md) | 001 | — | Done 2026-11-29 (#1); three validation tasks closed as not needed, see D-6 |
| 009 | [Foundation amendments](../specs/009-foundation-amendments/spec.md) | 009 | 001 | Done 2026-12-01 (#6) |
| 010 | [Face census, new pipeline fixtures, post-merge validation](../specs/010-census-and-post-merge/spec.md) | 010 | 009 | Done 2026-12-17 (#7) |
| 002 | [Live camera classification](../specs/002-live-camera-classification/spec.md) | 002 | 010 | Done 2026-12-18 (#8) |
| 003 | [All classifiers, display rules and golden parity](../specs/003-all-classifiers/spec.md) | 003 | 002 | Done 2026-12-18 (#9) |
| 004 | [Still-image analysis](../specs/004-still-image-analysis/spec.md) | 004 | 003 | Done 2026-12-19 (#10) |
| 005 | [Share result](../specs/005-share-result/spec.md) | 005 | 004 | Done 2026-12-19 (#11) |
| 006 | [Premium purchase and restore](../specs/006-premium-purchase-restore/spec.md) | 006 | 003 | Done 2026-12-19 (#12) |
| 007 | [Settings, privacy notice, licenses and in-app review](../specs/007-settings-privacy-licenses/spec.md) | 007 | 006 | Done 2026-12-20 (#13) |
| 008 | [Localization](../specs/008-localization/spec.md) | 008 | 007 | Done 2026-12-20 (#14) |
| C1 | iOS CI made reliable: simulator restart, three-flow subset, 2 fps ([010 research](../specs/010-census-and-post-merge/research.md) A-51 to A-53) | 010 | 008 | Done 2026-12-30 (#20, after #15, #18 and #19) |
| C2 | ML Kit diagnostics disclosed in the notice, policy and iOS manifest ([007 research](../specs/007-settings-privacy-licenses/research.md) A-45) | 007 | 007 | Done 2026-12-30 (#16) |
| R1 | Publish the privacy policy page | REL | C2 | Blocked: needs the privacy contact email variable and GitHub Pages turned on (maintainer) |
| R2 | App Store and Play privacy forms | REL | R1 | Blocked: store accounts (maintainer), and R1 for the policy URL |
| R3 | Premium store set-up: iOS `premium` product with Family Sharing, and the Play licensing key | PREM | 006 | Blocked: store accounts (maintainer) |
| R4 | [Signed release builds](../specs/011-release-builds/spec.md) for Google Play and the App Store | 011 | R1, R3 | In progress: the Android workflow is merged (#23) and waits for the maintainer's keys; iOS follows |
| R5 | Store listing text and screenshots, and an App Review note for Ancestry (003, Risks for the Maintainer) | — | R4 for the screenshots | In progress: the [text and the note](store-listing.md) are drafted; screenshots need R4's builds |
| R6 | Checks on real devices and real stores: purchase, restore, refund, upgrade from native 1.54, and the 002 measurements not yet taken (SC-003, SC-004, SC-007) | PREM | R4 | Blocked: needs R4's builds |
| R7 | First release: staged rollout on Google Play, and App Store submission | REL | R2, R5, R6 | Blocked: needs R2, R5 and R6 |
