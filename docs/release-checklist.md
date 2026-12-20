# Release checklist

Steps only the maintainer can do before a store submission. Each section names the feature and the
requirement it comes from.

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
- [ ] App Store Connect: App Privacy is "Data Not Collected".
- [ ] Play Console: Privacy policy is the same URL.
- [ ] Play Console Data safety: collects data = No; shares data = No; encryption in transit and
      deletion requests = not applicable (no data collected).
- [ ] The iOS build contains the privacy manifest from `app.config.ts` `ios.privacyManifests`
      (no tracking, no tracking domains, no collected data types; required-reason entries CA92.1,
      C617.1, 35F9.1, E174.1). Xcode's privacy report for the archive lists no collected data.
- [ ] **Release blocker (007 research A-41).** Google ML Kit (face detection, bundled model) sends
      API usage and performance metrics to Google (Google's ML Kit Android and iOS data disclosures).
      The app removes datatransport's upload backend on Android (`withoutDatatransportUploads` in
      `app.config.ts`), but ML Kit's Google Play services telemetry on Android and all of its iOS
      telemetry cannot be switched off from the app. Until the maintainer decides, the privacy notice
      ("no analytics", "the only network use is ..."), the "Data Not Collected" / "collects = No"
      answers above and the empty iOS NSPrivacyCollectedDataTypes are not accurate. Decide one of:
      (a) disclose ML Kit diagnostics in the notice, the store answers and the iOS privacy manifest,
      with a constitution amendment (Privacy) and legal sign-off; or (b) replace ML Kit with a
      detector that sends nothing. Do not release before this is resolved.
- [ ] FR-044 re-check rule: whenever a production dependency is added, re-check the notice and the
      store declarations above, then add it to `scripts/licenses/privacy-reviewed.json`
      (`tests/repo/privacy-review.test.ts` fails until it is listed).
