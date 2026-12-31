# Decision log

Decisions that belong to the maintainer. Smaller choices the agent made alone are the "Assumptions"
(A-n) in each feature's `research.md`. When a decision is made, move its row from Open to Decided in
a pull request. The status dashboard reads the Open table, so keep its columns.

## Open

| ID | Question | Raised | Default until decided |
|----|----------|--------|-----------------------|
| D-8 | The strings the native app did not have were machine-translated and reviewed by the agent. Should native speakers check the privacy notice before the first release, mainly in Hausa, Somali, Javanese, Maltese and Nigerian Pidgin? | 2026-12-30 | Ship the agent-reviewed translations. |

## Decided

| ID | Decision | Date | Recorded in |
|----|----------|------|-------------|
| D-1 | Ancestry ships on both platforms as-is, with an App Review note. | 2026-11-25 | [003 spec](../specs/003-all-classifiers/spec.md), Risks for the Maintainer |
| D-2 | The iOS job keeps its 45-minute limit, and 009 SC-007 is loosened to 80% of counted runs. | 2026-12-16 | [010 research](../specs/010-census-and-post-merge/research.md) A-40 |
| D-3 | iOS runner problems only warn; real iOS failures still block the gate. | 2026-12-17 | [010 research](../specs/010-census-and-post-merge/research.md) A-48 |
| D-4 | Keep ML Kit and disclose its diagnostics. | 2026-12-22 | [007 research](../specs/007-settings-privacy-licenses/research.md) A-45 |
| D-5 | iOS runs three Maestro flows; Android runs them all. | 2026-12-30 | [010 research](../specs/010-census-and-post-merge/research.md) A-52, constitution 1.5.0 |
| D-6 | The four leftover CI validation tasks are closed as not needed, without being carried out: 001 T120 (planted failures on throwaway pull requests), T122 (full quickstart walk) and T124 (20 runs on one commit), and 002 T093 (all flows on both platforms). | 2026-12-31 | [001 tasks](../specs/001-test-ci-foundation/tasks.md), [002 tasks](../specs/002-live-camera-classification/tasks.md) |
| D-7 | Release builds are made and signed in GitHub Actions: started by hand from `main`, with the signing keys in a protected environment that waits for the maintainer's approval. Builds go to Play's internal testing track and TestFlight only; the maintainer releases to the public in the store consoles. Android first, then iOS. Signed builds are not saved as downloadable artifacts. | 2026-12-31 | this log |
