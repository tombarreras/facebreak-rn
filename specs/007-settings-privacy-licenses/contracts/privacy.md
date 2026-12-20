# Contract: privacy notice, hosted policy, store declarations

## Configuration (A-16, A-17)

`app.config.ts`:

```ts
export const PRIVACY_POLICY_URL = 'https://tombarreras.github.io/facebreak-rn/privacy/';
export const PRIVACY_EMAIL_ENV = 'FACEBREAK_PRIVACY_EMAIL';
export const PRIVACY_EMAIL_PLACEHOLDER = 'privacy@example.invalid';
export function privacyContactEmail(variant: AppVariant, value: string | undefined): string; // production: valid address required, else throws
// extra: { privacyPolicyUrl, privacyContactEmail }
```

`src/config/privacy-config.ts` reads them from `expo-constants` (`Constants.expoConfig.extra`).
`app-config` Jest tests: production without/with an invalid email throws (message never echoes the
value); test/development use the placeholder; the URL is https and ends in `/privacy/`.

## Notice structure (core `packages/core/src/privacy/notice.ts`, A-18)

Sections in order, each a heading key and body keys; `{email}` and `{url}` are substituted.

| Section | Heading (English) | Body (English) |
|---|---|---|
| `onDevice` | Your photos stay on your device | FaceBreak analyses faces on your device. Photos, camera frames and results never leave your device, unless you choose to share a result. When you share, you pick the app that receives the image. |
| `noTracking` | No ads, analytics or tracking | FaceBreak contains no advertising, no analytics and no tracking. It does not collect or sell any data about you. |
| `network` | Network use | The only network use is your app store's purchase and restore service (Google Play or the App Store), handled by the store under its own privacy policy. Review requests are shown by the store or the system. |
| `stored` | What is stored on your device | Your settings, the last classifier you chose, when the app last asked for a review, your Premium status, and temporary images that are deleted automatically. Uninstalling FaceBreak removes all of it. |
| `permissions` | Permissions | The camera is used only to classify faces on your device. Photos are chosen with the system photo picker, which gives FaceBreak only the photo you choose; FaceBreak does not ask for access to your photo library. |
| `contact` | Contact | Questions about privacy: {email} |

Keys: `privacy.title`, `privacy.<section>.heading`, `privacy.<section>.body`, `privacy.viewOnline`
("View online"), `privacy.updated` ("Last updated {date}"; the date is a constant in `notice.ts`,
changed with the text).

## In-app screen (`app/settings/privacy.tsx`, FR-040, SC-004)

Scroll view, `privacy-notice` root, `privacy-section-<id>` blocks, the contact email as text (and a
`mailto:` link), `privacy-view-online` → `Linking.openURL(PRIVACY_POLICY_URL)` (US3 AC2); no fetch,
no web view, so it is complete offline. Failure to open (no browser) is ignored (Edge Cases).

## Hosted page (FR-041, A-16)

- `scripts/privacy/build-page.ts` renders `PRIVACY_NOTICE` with the English messages into
  `artifacts/privacy-site/privacy/index.html` (static, no script, no external resource, no cookies)
  plus `artifacts/privacy-site/index.html` redirecting to `privacy/`.
- `.github/workflows/privacy-policy.yml`: on push to `main` that touches
  `packages/core/src/privacy/**`, `packages/core/src/i18n/en.ts` or `scripts/privacy/**`, and on
  `workflow_dispatch`; permissions `pages: write`, `id-token: write`; builds with
  `FACEBREAK_PRIVACY_EMAIL` from `vars`, uploads only `artifacts/privacy-site` with
  `actions/upload-pages-artifact`, deploys with `actions/deploy-pages`. Actions pinned to commit SHAs
  like `ci.yml`. If the variable is unset the job fails with a clear message rather than publishing
  the placeholder.
- Jest: the page contains every section's heading and body text, the URL and the email; it has no
  `<script>` and no `http` resource other than links; a repo test checks the workflow uploads only
  `artifacts/privacy-site`.

## iOS privacy manifest (FR-043, A-29)

`app.config.ts` `ios.privacyManifests`: `NSPrivacyTracking: false`, `NSPrivacyTrackingDomains: []`,
`NSPrivacyCollectedDataTypes: []`, `NSPrivacyAccessedAPITypes` with the required-reason entries the
build needs (UserDefaults `CA92.1`, file timestamp `C617.1`, system boot time `35F9.1`, disk space
`E174.1`). An `app-config` test asserts tracking false and no collected data.

## Store declarations (FR-042, FR-043; maintainer, A-30)

| Store | Field | Answer |
|---|---|---|
| App Store Connect | Privacy Policy URL | `https://tombarreras.github.io/facebreak-rn/privacy/` |
| App Store Connect | App Privacy | "Data Not Collected" |
| Play Console | Privacy policy | same URL |
| Play Console | Data safety: collects data? | No |
| Play Console | Data safety: shares data? | No |
| Play Console | Data encrypted in transit / deletion request | Not applicable (no data collected) |
| Both | Developer contact email | the `FACEBREAK_PRIVACY_EMAIL` value |

`docs/release-checklist.md` § Privacy lists these, the re-check rule of FR-044, and the check that
the email matches both listings (A-28).

## Dependency re-check guard (FR-044, A-28)

`scripts/licenses/privacy-reviewed.json` lists every production dependency name with the date it was
privacy-reviewed. `tests/repo/privacy-review.test.ts` fails when `package.json` `dependencies` has a
name not in the list (message: re-check FR-040 to FR-043 and the release checklist, then add it).
The existing `premium-privacy`, `share-privacy` and `still-privacy` repo tests stay.
