# Tasks: Release builds (Android)

- [X] T001 Version code from `FACEBREAK_VERSION_CODE` and version 1.56.0 in `app.config.ts`, with tests (FR-006)
- [X] T002 `scripts/release/inspect.ts` with tests (FR-005)
- [X] T003 `scripts/release/build-android.ts` (FR-004)
- [X] T004 `scripts/release/sign-bundle.sh` (A-2)
- [X] T005 `scripts/release/play-upload.ts` with tests (FR-003, FR-007)
- [X] T006 `.github/workflows/release-android.yml` with `tests/repo/release-workflow.test.ts` (FR-001 to FR-003, FR-008)
- [X] T007 Set-up guide in `docs/release-android.md`; link it from the release checklist (FR-009)
- [X] T008 A pull request run passes every check with throwaway keys (SC-001). Done 2026-12-31: run 53060333006 on 15cfbb9. The run before it failed as it should: the build had no models, because the bundled-models map was written before they were downloaded
- [ ] T009 BLOCKED: needs the maintainer's keys. The first real run reaches the internal testing track (SC-002)
