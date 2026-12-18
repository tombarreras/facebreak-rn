# Research: Still-Image Analysis

This file is filled in by the plan (Phase 0). The clarify stage created it to record the
assumptions it made without a human, under the constitution's Autopilot rule.

## Assumptions

Recorded by the clarify stage on 2026-12-18. Each matches a bullet in spec.md, Clarifications,
Session 2026-12-18.

1. **One app-wide classifier selection.** The still screen and the live screen share one
   selection, saved and restored by 003 (FR-033 to FR-035). Native keeps the classifier in a
   single global (`FaceClassifierProcessor.classifier`), so a change on either screen shows on the
   other. Encoded in FR-018.
2. **Pinch zoom is anchored on the image centre and damped, as in native.** Native sets
   `scaleX`/`scaleY` on the image view, whose pivot is the view's own centre, so zoom scales about
   the displayed image centre and the pan offset is unchanged. Each scale event multiplies zoom by
   `1 + 0.1 × (s − 1)`, so zoom moves at about a tenth of the finger spread. Kept for parity, which
   the Autopilot rule prefers. Maestro scenarios that need a large zoom change should use the
   test-only viewport command that User Story 3's Independent Test already allows, not long pinch
   sequences. Encoded in FR-015.
3. **Pan is not limited.** Native moves the image view by the scroll distance with no bounds.
   Dragging the image fully out of view gives an all-dark-grey region and the no-face message.
   The user can drag back or pick another image. Encoded in FR-015 and Edge Cases.
4. **The box is hidden during a gesture; the result text stays.** Native leaves the old box in
   place, detached from the face, which User Story 3 scenario 5 forbids. Hiding is simpler and
   cheaper than moving the box with the image at 50 MP, and the new result arrives within SC-002's
   1 s. The result text is in 002's bottom start corner, not attached to the box, so it can stay
   until it is replaced. Encoded in User Story 3 scenario 5 and FR-015.
5. **Classification failure reuses 002's error state.** Native shows an alert dialog. The rewrite
   shows 002's localized "Analysis unavailable" message with a retry button that classifies the
   current viewport again, keeps the image, and shows no box. No new string is needed, because 002
   owns the message. Encoded in FR-027 and Edge Cases.

## Delegated reviews

None in the clarify stage. No fixture selections, translations or user-facing wording were
approved here; the no-face and unsupported-image English copy is still set by the plan (spec,
Assumptions).
