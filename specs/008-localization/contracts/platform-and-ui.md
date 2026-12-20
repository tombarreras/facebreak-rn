# Contract: Platform declarations, locale adapters and RTL UI

## App config (`app.config.ts`)

```ts
import { SHIPPED_LOCALE_TAGS } from './packages/core/src/i18n/locale-data.ts';
import { iosLocaleStrings } from './packages/core/src/i18n/ios-locale-strings.ts'; // tag → { NSCameraUsageDescription, CFBundleDisplayName }

plugins: [
  …,
  ['expo-localization', {
    supportsRTL: true,
    allowDynamicLocaleChangesAndroid: true,
    supportedLocales: { ios: [...SHIPPED_LOCALE_TAGS], android: [...SHIPPED_LOCALE_TAGS] },
  }],
],
locales: iosLocaleStrings(),        // Expo writes <tag>.lproj/InfoPlist.strings
```

- Never includes `en-XA`/`ar-XB`, in any variant (FR-032; pseudo-locales are JS-only).
- `ios.infoPlist.CFBundleDevelopmentRegion = 'en'`.
- Android: the plugin writes `res/xml/locales_config.xml`, `android:localeConfig` and
  `resourceConfigurations` from the same list; `android:supportsRtl="true"`.
- Repo test `tests/repo/locale-config.test.ts`: the evaluated config's iOS list, Android list and
  `locales` keys all equal `SHIPPED_LOCALE_TAGS` (FR-029); `app-config` tests cover production and test
  variants.
- Build steps (`build-android`, `build-ios` verify checks) assert the prebuilt
  `locales_config.xml` and `Info.plist` `CFBundleLocalizations` match the list (drift after prebuild).

## Adapters (`src/adapters/locale/`)

| File | Responsibility |
|---|---|
| `device-locales.ts` (new) | `preferredLocaleTags(): string[]` from `getLocales()`; `useDeviceLocaleTags()` hook (expo-localization `useLocales`, plus re-read on `AppState` `active`); `platformName()` |
| `layout-direction.ts` (new) | `ensureLayoutDirection(direction, guardStore): 'ok' \| 'reloading' \| 'mismatch'` — `I18nManager.allowRTL/forceRTL` + `reloadAppAsync()` once (research §7, A-12) |
| `decimal-separator.ts` | removed; `decimalSymbol` from the core |

## UI wiring (`src/ui/`)

- `src/ui/localization/LocalizationProvider.tsx` (new): resolves with
  `resolveLocale(testOverride ?? preferredLocaleTags(), platform)` (override from
  `src/testing/test-locale.ts`, production stub returns none), builds `localizationFor(...)`, calls
  `ensureLayoutDirection`, renders children only when direction is settled, and exposes
  `useLocalization()`. Mounted in `app/_layout.tsx` above every route.
- `live-environment`, `still-environment`, `premium-environment`, `settings-environment`: stop calling
  `messagesFor(locale)` at creation; take `messages`, `locale`, `direction` from `useLocalization()`;
  the live/still sessions call `pipeline.setLocalization()` when it changes.
- `src/ui/common/DirectionalIcon.tsx` (new): flips horizontally in RTL; used for back arrows and
  chevrons only. Camera, gallery, crown, share, status and settings-gear icons never flip.
- Live and still screens: preview/image + `FaceBoxOverlay` in a `direction: 'ltr'` container;
  `ResultText` anchored `bottom`/`end` with `textAlign` from direction and `writingDirection` on iOS.
- Settings, Premium, Privacy, About, Licenses: start/end only (already 002/007 rule); Settings
  switches and values mirror by layout.
- `PermissionScreens.tsx`: `permission.denied.bodyWithGallery` instead of string concatenation.
- Privacy screen: shows `privacy.translationNote` above the sections when `tag` is not `en*`.
- No user-visible error renders `error.message`; errors map to catalogue keys, details to the local log.

## Test launch override (`src/testing/test-locale.ts`)

```ts
export const TEST_LOCALE_KIND = 'FACEBREAK_TEST_LOCALE';
export function testLocaleOverride(requested: string | undefined): { kind: string; tags?: string[]; pseudo?: PseudoLocaleDefinition };
```

`src/testing/pseudo-locales.ts` (marker `FACEBREAK_PSEUDO_LOCALE`) builds the pseudo tables by
applying `pseudoLocalize` to `EN_MESSAGES`. Stubs: `src/testing-stub/test-locale.ts` returns
`{ kind: 'test-locale-stub' }` (no tags, no pseudo); `src/testing-stub/pseudo-locales.ts` exports
nothing usable. Release-guard surface:

```json
{ "name": "pseudo-locales", "spec": "008-localization", "requirement": "FR-032", "kind": "code",
  "markers": ["FACEBREAK_PSEUDO_LOCALE", "en-XA", "ar-XB"], "modules": ["pseudo-locales.ts"] }
```
