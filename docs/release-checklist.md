# Release checklist

Steps only the maintainer can do before a store submission. Each section names the feature and the
requirement it comes from.

Android builds are made with the `release-android` workflow; its keys and steps are in
[release-android.md](release-android.md). The store text and the App Review note are in
[store-listing.md](store-listing.md).

## Privacy (007 FR-040 to FR-044; contracts/privacy.md § Store declarations)

- [ ] The in-app privacy notice (Settings → Privacy notice) matches the hosted policy at
      `https://tombarreras.github.io/facebreak-rn/privacy/`. Both are rendered from
      `packages/core/src/privacy/notice.ts`, so check only that the hosted page was redeployed after
      the last notice change (workflow `privacy-policy`).
- [ ] GitHub Pages is enabled for this repository with the source "GitHub Actions" (Settings →
      Pages), and the repository variable `FACEBREAK_PRIVACY_EMAIL` is set. The workflow fails without
      the variable rather than publishing a placeholder.
- [ ] `FACEBREAK_PRIVACY_EMAIL` is set in the release build environment. A production prebuild fails
      without a valid address (A-17).
- [ ] The contact email is the same address as the developer contact email in both the Play Console
      and App Store Connect listings (A-28).
- [ ] App Store Connect: Privacy Policy URL is `https://tombarreras.github.io/facebreak-rn/privacy/`.
- [ ] **App Store Connect: App Privacy (update before the first release, 007 A-45).** Data is
      collected, by Google ML Kit only. Declare Identifiers > Device ID, Diagnostics > Performance
      Data, Diagnostics > Other Diagnostic Data and Usage Data > Product Interaction; for each: not
      linked to the user, not used for tracking, purpose Analytics. Nothing else is collected.
- [ ] Play Console: Privacy policy is the same URL.
- [ ] **Play Console Data safety (update before the first release, 007 A-45).** Collects data =
      Yes, shares data = No (ML Kit sends to Google as a service provider; Google says it does not
      transfer the data to third parties). Data types: Device or other IDs; App info and performance
      (crash logs, diagnostics, other app performance data); App activity (app interactions). For
      each: collected, not shared, processed not ephemerally, required, purpose Analytics. Encrypted
      in transit = Yes (HTTPS). Deletion requests: the app holds no account; uninstalling removes local data.
- [ ] The iOS build contains the privacy manifest from `app.config.ts` `ios.privacyManifests`
      (no tracking, no tracking domains; collected data types Device ID, Performance Data, Other
      Diagnostic Data and Product Interaction for ML Kit; required-reason entries CA92.1, C617.1,
      35F9.1, E174.1). Xcode's privacy report for the archive matches the App Privacy answers above.
- [ ] ML Kit diagnostics (007 research A-41, resolved by A-45): the notice, the hosted policy and the
      iOS privacy manifest disclose them; the two store forms above must say the same.
- [ ] FR-044 re-check rule: whenever a production dependency is added, re-check the notice and the
      store declarations above, then add it to `scripts/licenses/privacy-reviewed.json`
      (`tests/repo/privacy-review.test.ts` fails until it is listed).
