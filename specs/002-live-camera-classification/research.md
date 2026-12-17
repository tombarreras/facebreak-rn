# Research: Live Camera Classification

## Assumptions

Recorded under the constitution's Autopilot rule (no human available). Each was answered in
`spec.md` → Clarifications → Session 2026-12-17.

- **A-1 Minimum face size is a width ratio** (FR-012). Native passes `setMinFaceSize(0.1f)` to ML Kit
  (`FaceDetectorProcessor.kt`), whose option is the ratio of head width to image width. The rewrite
  keeps that meaning; an adapter for a detector without that option must filter by box width / frame
  width.
- **A-2 Face-selection ties are exact** (FR-013). Only exactly equal box areas tie; then nearest box
  centre to the frame centre; then detector order. No tolerance band live: near-ties matter only for
  golden comparability, which 001/009 already handle by excluding near-tie pipeline fixtures. Native
  takes the first face ML Kit returns, so there is no native rule to copy.
- **A-3 Classification error state** (Edge Cases). Triggered only when a face has been in view and
  every classification attempt over one full analysis window failed. It shows "Analysis unavailable"
  with a retry that restarts the camera pipeline, and clears by itself on the next success. A distinct
  message from "Camera unavailable" is used because the camera itself is working. Native logs and
  toasts each failure, which the spec already rejects.
- **A-4 Landscape layout equals portrait** (FR-035). From inventory §2 "Orientation" and the native
  `layout-land/activity_vision_live_preview.xml`, which differs from portrait only by
  `fitsSystemWindows`.
- **A-5 No-face announcements share the live 5-second limit** (FR-030). Announced once when the
  preview first starts with no face, then only on a face-to-no-face change and never more than once
  every 5 seconds counting result announcements, so flickering faces cannot flood a screen reader.
  Native has no announcements.
