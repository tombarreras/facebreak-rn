# Research: Share Result

## Assumptions

Recorded during the unattended clarify stage (2026-12-18). Each is also in spec.md under
Clarifications.

- **Header placement**: top start corner, wrapped to the image width, "FaceBreak" italic at the end
  of the last line. Source: native `ShareUtils.drawClassifierAndLogo` (starts at x = 0.5 x text
  size, one line every 1.5 x text size from the top).
- **Output size and quality**: the pixel size of the shared on-screen area (native copies the
  preview view's bitmap at its width and height) and JPEG quality 100 (native
  `ImageUtils.saveImageToCache` default). This replaces the earlier assumption that left the size to
  the plan.
- **Header and disclaimer styling**: white text on a 50%-opacity black band. Native draws the header
  with the user's text paint; the spec already departs from that (FR-015, "Intentional
  differences"), and the band is the simplest style that stays legible on any photo and with a
  Transparent text colour. Header size follows the user's font size as native; the disclaimer is
  75% of that so the long 003 FR-029 line usually fits on one line.
- **Disclaimer overflow**: shrink to fit down to the minimum result-text size, then wrap, so FR-016
  (in bounds, no overlap) holds on narrow images. Result lines stack upward above it.
- **In-app review streak**: Share resets it, as native `startShareIntent` calls
  `Review.resetLaunchInAppReviewCount()`, and 007 FR-071 already lists Share among resetting
  interactions.

## Delegated reviews

None in this stage: clarify added no user-facing wording, translations or fixtures.
