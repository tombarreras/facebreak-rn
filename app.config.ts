import type { ConfigContext, ExpoConfig } from 'expo/config';
import type { AndroidConfig, ConfigPlugin } from 'expo/config-plugins';
import { withAndroidManifest, withInfoPlist } from 'expo/config-plugins';

import { iosLocaleStrings } from './packages/core/src/i18n/ios-locale-strings.ts';
import { SHIPPED_LOCALE_TAGS } from './packages/core/src/i18n/locale-data.ts';
import { withLicenseReport } from './plugins/with-license-report.ts';

// Build variants (research §3). The default is production so that a build without APP_VARIANT
// can never contain test-only code.
export type AppVariant = 'development' | 'test' | 'production';

export const BASE_APP_ID = 'com.thomasjbarrerasconsulting.faces';

/** Floor for Android versionCode: the native app shipped up to 55 (011 A-1), and Google Play refuses a repeat. */
export const ANDROID_VERSION_CODE = 56;
export const VERSION_CODE_ENV = 'FACEBREAK_VERSION_CODE';

/** 011 FR-006: the release workflow sets a production build's code; every other build uses the floor. */
export function androidVersionCode(variant: AppVariant, value: string | undefined): number {
  if (variant !== 'production' || value === undefined || value === '') return ANDROID_VERSION_CODE;
  const code = /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  // 2100000000 is the highest code Google Play accepts.
  if (!(code >= ANDROID_VERSION_CODE && code <= 2_100_000_000)) throw new Error(`${VERSION_CODE_ENV} must be a whole number from ${ANDROID_VERSION_CODE} to 2100000000 (got "${value}")`);
  return code;
}

const VARIANTS: Record<AppVariant, { name: string; idSuffix: string }> = {
  development: { name: 'FaceBreak (dev)', idSuffix: '.dev' },
  test: { name: 'FaceBreak (test)', idSuffix: '.test' },
  production: { name: 'FaceBreak', idSuffix: '' },
};

/**
 * R8 keep rules for release builds. ML Kit creates its component registrars (FaceRegistrar,
 * CommonComponentRegistrar, VisionCommonRegistrar) by reflection; without these rules R8 removes
 * their constructors and face detection fails at runtime ("Invalid component registrar").
 */
/**
 * Android minimum: 26 (Android 8.0), above Expo's default 24. VisionCamera passes RGB frames to JS as
 * HardwareBuffer-backed ArrayBuffers on Android 9+, and Nitro builds that path only for API 26 and up;
 * with 24 every real-camera frame threw (002 research A-47).
 */
export const ANDROID_MIN_SDK = 26;

export const ANDROID_PROGUARD_RULES = [
  '-keep class com.google.mlkit.** { *; }',
  '-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }',
].join('\n');

/** iOS camera usage text (002 contracts/live-screen.md § Strings, reviewed under Delegated reviews). */
export const CAMERA_USAGE_DESCRIPTION = 'FaceBreak uses the camera to analyse faces live on this device. Images never leave your phone.';

/**
 * Permissions no library may add (004 contracts/image-source.md § Config; FR-002, FR-003, SC-006):
 * the system photo picker and capture UI need no photo-library or storage permission, and the app
 * never records audio. expo-image-picker's manifest declares the storage pair; these are stripped.
 */
export const BLOCKED_ANDROID_PERMISSIONS = [
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
  'android.permission.ACCESS_MEDIA_LOCATION',
  'android.permission.RECORD_AUDIO',
] as const;

/** expo-image-picker plugin options: no photo-library or microphone permission (004 research §1). */
export const IMAGE_PICKER_PLUGIN_OPTIONS = { photosPermission: false, cameraPermission: CAMERA_USAGE_DESCRIPTION, microphonePermission: false } as const;

/**
 * 008 contracts/platform-and-ui.md § App config (FR-027 to FR-029, FR-032): the shipped locale list
 * for the iOS CFBundleLocalizations and Android locales_config.xml / resourceConfigurations, RTL
 * layout support, and per-app language changes on Android 13+ without a restart. Pseudo-locales
 * (`en-XA`, `ar-XB`) are JS-only and never listed.
 */
export const LOCALIZATION_PLUGIN_OPTIONS = {
  // `true` is the plugin default, so no ExpoLocalization_supportsRTL resource or plist key is written
  // and expo-localization applies allowRTL(true) once only; afterwards the app's own allowRTL/forceRTL
  // calls (src/adapters/locale/layout-direction.ts) persist (research A-48). No `forcesRTL`.
  supportsRTL: true,
  allowDynamicLocaleChangesAndroid: true,
  supportedLocales: { ios: [...SHIPPED_LOCALE_TAGS], android: [...SHIPPED_LOCALE_TAGS] },
};

/** Expo `locales` entries for iOS only (Expo merges a locale's `ios` object into InfoPlist.strings). */
export function iosOnlyLocales<T extends object>(strings: Record<string, T>): Record<string, { ios: T }> {
  return Object.fromEntries(Object.entries(strings).map(([tag, value]) => [tag, { ios: value }]));
}

export function resolveVariant(value: string | undefined): AppVariant {
  if (value === undefined || value === '') return 'production';
  if (value === 'development' || value === 'test' || value === 'production') return value;
  throw new Error(`APP_VARIANT must be development, test or production (got "${value}")`);
}

/**
 * Marks the test build's <application> android:debuggable="true" (research A-44). The verify
 * harness reads golden-results.json from the app's private files with `adb run-as`, which only
 * works on a debuggable package. The manifest attribute is used, not the Gradle buildType flag,
 * so BuildConfig.DEBUG stays false and the release build keeps its embedded bundle and no dev
 * support. Lint's HardcodedDebugMode is ignored for this attribute only. Never applied to
 * production or development.
 */
export function makeApplicationDebuggable(manifest: AndroidConfig.Manifest.AndroidManifest): AndroidConfig.Manifest.AndroidManifest {
  const root = manifest.manifest;
  const application = root.application?.[0];
  if (!application) throw new Error('AndroidManifest.xml has no <application> element');
  root.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
  application.$['android:debuggable'] = 'true';
  const ignored = (application.$['tools:ignore'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ignored.includes('HardcodedDebugMode')) ignored.push('HardcodedDebugMode');
  application.$['tools:ignore'] = ignored.join(',');
  return manifest;
}

export const withDebuggableTestBuild: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    c.modResults = makeApplicationDebuggable(c.modResults);
    return c;
  });

/** 006 research §8, A-12: the Play public key's manifest meta-data, read by modules/store-billing. */
export const PLAY_PUBLIC_KEY_META_DATA = 'com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY';
export const PLAY_PUBLIC_KEY_ENV = 'FACEBREAK_PLAY_PUBLIC_KEY';
export const PLAY_PUBLIC_KEY_REQUIRED = 'FACEBREAK_PLAY_PUBLIC_KEY is required for production builds (006 FR-019)';

/** A base64 X.509 public key as Play Console shows it: valid base64 that decodes to an ASN.1 SEQUENCE. */
export function isPlayPublicKey(value: string | undefined): value is string {
  if (value === undefined) return false;
  const compact = value.replace(/\s+/g, '');
  if (compact.length < 64 || compact.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) return false;
  const bytes = Buffer.from(compact, 'base64');
  // DER: SEQUENCE (0x30) with a long-form length covering the rest of the key.
  if (bytes[0] !== 0x30 || bytes.length < 32) return false;
  const lengthByte = bytes[1] ?? 0;
  if (lengthByte < 0x80) return lengthByte + 2 === bytes.length;
  const count = lengthByte & 0x7f;
  if (count < 1 || count > 4) return false;
  let length = 0;
  for (let i = 0; i < count; i += 1) length = length * 256 + (bytes[2 + i] ?? 0);
  return length + 2 + count === bytes.length;
}

/**
 * 006 FR-019, A-12: puts the Play public key into the manifest. Production without a valid key
 * throws, so every production prebuild (and therefore every release build) fails; the error never
 * contains the value. Test and development builds without it get no entry, and every real-store
 * Android purchase is then unverified (never premium).
 */
export function addPlayPublicKey(manifest: AndroidConfig.Manifest.AndroidManifest, variant: AppVariant, key: string | undefined): AndroidConfig.Manifest.AndroidManifest {
  const valid = isPlayPublicKey(key);
  if (!valid) {
    if (variant === 'production') throw new Error(PLAY_PUBLIC_KEY_REQUIRED);
    return manifest;
  }
  const application = manifest.manifest.application?.[0];
  if (!application) throw new Error('AndroidManifest.xml has no <application> element');
  const entries = (application['meta-data'] ?? []).filter((entry) => entry.$['android:name'] !== PLAY_PUBLIC_KEY_META_DATA);
  entries.push({ $: { 'android:name': PLAY_PUBLIC_KEY_META_DATA, 'android:value': key.replace(/\s+/g, '') } });
  application['meta-data'] = entries;
  return manifest;
}

export function withPlayPublicKey(variant: AppVariant, readKey: () => string | undefined): ConfigPlugin {
  return (config) =>
    withAndroidManifest(config, (c) => {
      c.modResults = addPlayPublicKey(c.modResults, variant, readKey());
      return c;
    });
}

/**
 * 007 FR-040, FR-043 (research A-41): Google's datatransport ("Firelog") uploads ML Kit's usage and
 * performance metrics. It finds its upload backend through this service's meta-data, which
 * transport-backend-cct merges into the manifest. Removing the service leaves the registry empty
 * (MetadataBackendRegistry catches NameNotFoundException), so the Uploader deletes every queued
 * batch ("Unknown backend ... deleting event batch") without opening a connection. ML Kit's other
 * telemetry path (Google Play services TelemetryLogging) and the iOS SDK cannot be switched off
 * from the app; see research A-41.
 */
export const DATATRANSPORT_BACKEND_DISCOVERY = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';

export function removeDatatransportBackends(manifest: AndroidConfig.Manifest.AndroidManifest): AndroidConfig.Manifest.AndroidManifest {
  const root = manifest.manifest;
  const application = root.application?.[0];
  if (!application) throw new Error('AndroidManifest.xml has no <application> element');
  root.$['xmlns:tools'] ??= 'http://schemas.android.com/tools';
  const services = (application.service ?? []).filter((service) => service.$['android:name'] !== DATATRANSPORT_BACKEND_DISCOVERY);
  services.push({ $: { 'android:name': DATATRANSPORT_BACKEND_DISCOVERY, 'tools:node': 'remove' } });
  application.service = services;
  return manifest;
}

export const withoutDatatransportUploads: ConfigPlugin = (config) =>
  withAndroidManifest(config, (c) => {
    c.modResults = removeDatatransportBackends(c.modResults);
    return c;
  });

/** 007 contracts/privacy.md § Configuration (A-16, A-17): the hosted policy and the developer contact. */
export const PRIVACY_POLICY_URL = 'https://tombarreras.github.io/facebreak-rn/privacy/';
export const PRIVACY_EMAIL_ENV = 'FACEBREAK_PRIVACY_EMAIL';
export const PRIVACY_EMAIL_PLACEHOLDER = 'privacy@example.invalid';
export const PRIVACY_EMAIL_REQUIRED = 'FACEBREAK_PRIVACY_EMAIL must be a valid email address for production builds (007 FR-040, A-17)';

/** A plain mailbox address: one @, no spaces, a dotted domain. */
export function isEmailAddress(value: string | undefined): value is string {
  return value !== undefined && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * The privacy contact shown in the notice. Production requires a valid address (the error never
 * echoes the value); test and development builds use the placeholder unless a valid one is set.
 */
export function privacyContactEmail(variant: AppVariant, value: string | undefined): string {
  if (isEmailAddress(value)) return value.trim();
  if (variant === 'production') throw new Error(PRIVACY_EMAIL_REQUIRED);
  return PRIVACY_EMAIL_PLACEHOLDER;
}

/**
 * 007 A-17: a production prebuild fails without a valid contact email, like 006's Play key. The
 * check runs in the native mods (prebuild) rather than when the config is read, so a production
 * `expo export` (the release guard's bundle check) still works; that export is never shipped.
 */
export function withPrivacyEmailRequired(variant: AppVariant, readEmail: () => string | undefined): ConfigPlugin {
  return (config) =>
    withInfoPlist(
      withAndroidManifest(config, (c) => {
        privacyContactEmail(variant, readEmail());
        return c;
      }),
      (c) => {
        privacyContactEmail(variant, readEmail());
        return c;
      },
    );
}

/** 007 FR-043, A-29: the iOS privacy manifest. No tracking, no collected data, required-reason APIs only. */
export const IOS_PRIVACY_MANIFESTS = {
  NSPrivacyTracking: false,
  NSPrivacyTrackingDomains: [] as string[],
  // Google ML Kit's diagnostics (its iOS data disclosure, all features), not linked and not used for
  // tracking (007 FR-043 amended 2026-12-22, research A-45). Nothing else is collected.
  NSPrivacyCollectedDataTypes: [
    'NSPrivacyCollectedDataTypeDeviceID',
    'NSPrivacyCollectedDataTypePerformanceData',
    'NSPrivacyCollectedDataTypeOtherDiagnosticData',
    'NSPrivacyCollectedDataTypeProductInteraction',
  ].map((type) => ({
    NSPrivacyCollectedDataType: type,
    NSPrivacyCollectedDataTypeLinked: false,
    NSPrivacyCollectedDataTypeTracking: false,
    NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAnalytics'],
  })),
  NSPrivacyAccessedAPITypes: [
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
    { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
  ],
};

export default function appConfig({ config, projectRoot }: ConfigContext): ExpoConfig {
  // Expo's and Node's ProcessEnv declarations conflict and make indexed access `any`, so read
  // the environment through an explicit record type.
  const env = process.env as Record<string, string | undefined>;
  const variant = resolveVariant(env.APP_VARIANT);
  const { name, idSuffix } = VARIANTS[variant];
  const appId = `${BASE_APP_ID}${idSuffix}`;
  // Inlined into the JS bundle by Expo as process.env.EXPO_PUBLIC_APP_VARIANT.
  env.EXPO_PUBLIC_APP_VARIANT = variant;

  // CI's iOS test build compiles C, C++ and Objective-C through ccache (009 FR-036, research R-9).
  // Only CI sets FACEBREAK_IOS_CCACHE, and never for production.
  // Production without a valid address fails at prebuild (withPrivacyEmailRequired below).
  const contactEmail = privacyContactEmail(variant === 'production' && !isEmailAddress(env[PRIVACY_EMAIL_ENV]) ? 'test' : variant, env[PRIVACY_EMAIL_ENV]);
  const iosCcache = variant === 'test' && env.FACEBREAK_IOS_CCACHE === '1';
  const plugins: NonNullable<ExpoConfig['plugins']> = [
    'expo-router',
    ['expo-build-properties', { android: { minSdkVersion: ANDROID_MIN_SDK, extraProguardRules: ANDROID_PROGUARD_RULES }, ios: iosCcache ? { ccacheEnabled: true } : {} }],
    'react-native-fast-tflite',
    // 004: the system photo picker and capture UI, with no photo-library permission (FR-002, FR-003).
    ['expo-image-picker', IMAGE_PICKER_PLUGIN_OPTIONS],
    // 008: the shipped locales and RTL support.
    ['expo-localization', LOCALIZATION_PLUGIN_OPTIONS],
  ];
  if (variant === 'development') plugins.push('expo-dev-client');

  const result: ExpoConfig = {
    ...config,
    name,
    slug: 'facebreak',
    scheme: 'facebreak',
    version: '1.56.0',
    // 002 A-21: the live screen follows the device in portrait and landscape, as the native app.
    orientation: 'default',
    userInterfaceStyle: 'automatic',
    android: {
      package: appId,
      versionCode: androidVersionCode(variant, env[VERSION_CODE_ENV]),
      permissions: ['android.permission.CAMERA'],
      blockedPermissions: [...BLOCKED_ANDROID_PERMISSIONS],
    },
    ios: {
      bundleIdentifier: appId,
      supportsTablet: false,
      infoPlist: {
        NSCameraUsageDescription: CAMERA_USAGE_DESCRIPTION,
        // 008: English is the development (fallback) language.
        CFBundleDevelopmentRegion: 'en',
      },
      privacyManifests: IOS_PRIVACY_MANIFESTS,
    },
    plugins,
    // 008 research A-16: <tag>.lproj/InfoPlist.strings (app name, localized camera usage text).
    // Nested under `ios` so Expo writes them for iOS only: at the top level Expo also writes them
    // to Android values-b+<tag>/strings.xml, where lint's ExtraTranslation fails the release build
    // (research A-51).
    locales: iosOnlyLocales(iosLocaleStrings(name)),
    extra: {
      ...config.extra,
      appVariant: variant,
      privacyPolicyUrl: PRIVACY_POLICY_URL,
      privacyContactEmail: contactEmail,
    },
  };
  // A function plugin is applied directly: ExpoConfig['plugins'] holds only named plugins.
  const withEmail = withPrivacyEmailRequired(variant, () => env[PRIVACY_EMAIL_ENV])(result);
  const withKey = withPlayPublicKey(variant, () => env[PLAY_PUBLIC_KEY_ENV])(withEmail);
  // 007 FR-050: the native licence-list hooks, for every variant.
  // 007 FR-040, A-41: no ML Kit datatransport uploads, for every variant.
  const withoutUploads = withoutDatatransportUploads(withKey);
  const withLicences = withLicenseReport(projectRoot ?? process.cwd())(withoutUploads);
  return variant === 'test' ? withDebuggableTestBuild(withLicences) : withLicences;
}
