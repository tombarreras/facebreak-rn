# Quickstart: validating Settings, Privacy Notice, Licenses, and In-App Review

How to prove the feature works. Contracts: [settings-core](contracts/settings-core.md),
[review](contracts/review.md), [settings-ui](contracts/settings-ui.md),
[privacy](contracts/privacy.md), [licenses-build](contracts/licenses-build.md),
[test-launch](contracts/test-launch.md). Types: [data-model.md](data-model.md).

## 1. Prerequisites

- Node 24 and `npm ci` (adds `expo-store-review` 58.0.3 and `expo-application` 58.1.2, pinned).
  `npm ci` runs `prepare`, which now also writes the js-only `src/licenses/licenses.generated.json`.
- Private assets (`npm run assets:fetch`) only for device runs, as for 002–006.
- No store account, contact email or Pages setup is needed for §2–§4; test builds use
  `privacy@example.invalid`.
- Windows dev machine: Android and iOS builds, emulators and simulators run in CI.

## 2. Fast local checks (Windows)

```sh
npm run typecheck
npm run lint
npx jest packages/core/src/settings packages/core/src/review packages/core/src/licenses packages/core/src/privacy
npx jest packages/core/src/share packages/core/src/live          # boxWidthPt rename (A-6)
npx jest src/adapters/storage src/adapters/review src/ui/settings src/ui/review src/app-config.test.ts
npx jest scripts/licenses scripts/privacy tests/repo
npm run licenses:generate                                         # js-only list, exits 0
npm run verify:fast -- --only licenses,release-guard
```

Expected:
- every SC-003 rule passes (width/time validation classes, defaults, per-key fallback, review
  boundaries 59/60 min and 4/5 min, clock moved back);
- the licence generator test with the deliberately unlicensed fixture fails with its name (SC-006);
- removing an entry from `assets/attributions.json` makes `licenses` fail naming the icon files;
- `release-guard` shows `fake-review` in test bundles only (FR-075);
- `privacy-review` repo test passes; adding a dependency to `package.json` without listing it in
  `scripts/licenses/privacy-reviewed.json` makes it fail (FR-044);
- `app-config` tests: production prebuild config without `FACEBREAK_PRIVACY_EMAIL` throws; the
  privacy manifest declares no tracking and no collected data.

Optional by hand: `node scripts/privacy/build-page.ts` writes
`artifacts/privacy-site/privacy/index.html`; open it and compare with the in-app sections.

## 3. Full gate (CI)

Push the branch; `gate` runs `npm run verify` on both platforms:
- `build-android` / `build-ios` run the licence hook (Gradle task / Xcode phase) and
  `assert-bundled` confirms the APK/app embeds a platform list with native entries;
- `e2e-android` / `e2e-ios` run the seven `settings-*` flows, the extended `still-reclassify`, and
  all existing flows;
- share goldens: re-recorded once with the `record-references` workflow because the box width is now
  in points (A-6); the pull request names the change. Model and pipeline goldens unchanged.

Expected: green on both platforms.

## 4. Scenario walk-through (test build, emulator or simulator)

| Check | How | Expected |
|---|---|---|
| US1 defaults | fresh install → gear | width 5, Green, White, Medium, Fast and accurate, 5 seconds, review on |
| US1 persist | set Red → back → force-stop → relaunch | box red; `overlay-style` says `color=red` |
| US1 locale | relaunch with `locale: es` | Settings shows "Rojo"; box still red |
| US2 refuse | width "abc", "", "0", "50", "7.55" | range message, announced once by TalkBack/VoiceOver; 5 kept |
| US2 accept | "7,5" on a comma locale device | 7.5 saved |
| US3 offline | airplane mode → Privacy notice | full text; "View online" opens the browser (fails gracefully offline) |
| US4 | Slow and even more accurate → back | `detector-mode` accurate, results continue |
| US5 | Open source licenses | Credits (Face id, Crown, models) then components; entry shows full text |
| US6 | Premium Status row; About | 006 wording; version "Version x.y.z (n)" equals the build; both disclaimer lines |
| US7 | `reviewFirstLaunchAgoMin=120 reviewAppStartAgoMin=10`, 6 changes | `review-requests` 1; after turning review off and advancing an hour, still 1 |
| Retired entries | scan Settings and About | no GDPR, consent, Usage data or Personalized ads (SC-007) |

## 5. Maintainer touchpoints before the first store release (not CI, not blockers here)

- Set `FACEBREAK_PRIVACY_EMAIL` in the release build environment and as a repository variable; it
  must equal the developer contact on both listings.
- Make sure GitHub Pages uses the "GitHub Actions" source (A-16), run `privacy-policy.yml`, and open
  `https://tombarreras.github.io/facebreak-rn/privacy/`.
- Enter the policy URL and the privacy answers in App Store Connect and Play Console
  (contracts/privacy.md § Store declarations); walk `docs/release-checklist.md` § Privacy.
- On a real device, confirm one review prompt appears (Play internal test track / TestFlight do not
  always show it; FR-074 says the app does not depend on it).
