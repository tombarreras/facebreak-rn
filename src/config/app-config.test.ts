import type { ConfigContext } from 'expo/config';

import type { AndroidConfig } from 'expo/config-plugins';

import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import appConfig, {
  addPlayPublicKey,
  ANDROID_VERSION_CODE,
  androidVersionCode,
  BASE_APP_ID,
  CAMERA_USAGE_DESCRIPTION,
  DATATRANSPORT_BACKEND_DISCOVERY,
  isPlayPublicKey,
  makeApplicationDebuggable,
  PLAY_PUBLIC_KEY_ENV,
  PLAY_PUBLIC_KEY_META_DATA,
  PRIVACY_EMAIL_ENV,
  PRIVACY_EMAIL_PLACEHOLDER,
  PRIVACY_POLICY_URL,
  privacyContactEmail,
  removeDatatransportBackends,
  withDebuggableTestBuild,
} from '../../app.config';

const context = { config: {} } as unknown as ConfigContext;
const manifestMod = (config: unknown) => (config as { mods?: { android?: { manifest?: unknown } } }).mods?.android?.manifest;

/** A synthetic RSA public key generated at test time (never a real key; FR-019). */
const SYNTHETIC_KEY = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'der' } }).publicKey.toString('base64');

function emptyManifest(): AndroidConfig.Manifest.AndroidManifest {
  return { manifest: { $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' }, queries: [], application: [{ $: { 'android:name': '.MainApplication' } }] } };
}

/** Runs the config's Android manifest mods on an empty manifest, with `env` set while they run. */
async function runManifestMods(config: unknown, env: Record<string, string | undefined> = {}): Promise<AndroidConfig.Manifest.AndroidManifest> {
  const mod = manifestMod(config) as ((c: unknown) => Promise<{ modResults: AndroidConfig.Manifest.AndroidManifest }>) | undefined;
  if (!mod) return emptyManifest();
  const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    return (await mod({ ...(config as object), modResults: emptyManifest(), modRequest: { platform: 'android', modName: 'manifest' } })).modResults;
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

function evaluate(variant: string | undefined) {
  const saved = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    return appConfig(context);
  } finally {
    if (saved === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = saved;
  }
}

describe('app.config.ts', () => {
  it.each([
    ['development', `${BASE_APP_ID}.dev`],
    ['test', `${BASE_APP_ID}.test`],
    ['production', BASE_APP_ID],
  ])('variant %s uses application ID %s on both platforms', (variant, id) => {
    const config = evaluate(variant);
    expect(config.android?.package).toBe(id);
    expect(config.ios?.bundleIdentifier).toBe(id);
    expect(config.extra?.appVariant).toBe(variant);
  });

  it('keeps the Play Store ID for production', () => {
    expect(BASE_APP_ID).toBe('com.thomasjbarrerasconsulting.faces');
  });

  it('defaults to the production variant', () => {
    const config = evaluate(undefined);
    expect(config.android?.package).toBe('com.thomasjbarrerasconsulting.faces');
    expect(config.extra?.appVariant).toBe('production');
  });

  it('rejects an unknown variant', () => {
    expect(() => evaluate('staging')).toThrow(/APP_VARIANT/);
  });

  it('sets an integer android.versionCode above the native app\'s last one, 55 (011 A-1)', () => {
    for (const variant of ['development', 'test', 'production']) {
      const versionCode = evaluate(variant).android?.versionCode;
      expect(Number.isInteger(versionCode)).toBe(true);
      expect(versionCode).toBeGreaterThan(55);
    }
    expect(ANDROID_VERSION_CODE).toBeGreaterThan(55);
  });

  it('takes a production build\'s version code from FACEBREAK_VERSION_CODE, and refuses a bad one (011 FR-006)', () => {
    expect(androidVersionCode('production', '101')).toBe(101);
    expect(androidVersionCode('production', undefined)).toBe(ANDROID_VERSION_CODE);
    expect(androidVersionCode('test', '101')).toBe(ANDROID_VERSION_CODE);
    for (const bad of ['55', '-1', '1.5', 'abc', '2100000001']) expect(() => androidVersionCode('production', bad)).toThrow(/FACEBREAK_VERSION_CODE/);
  });

  it.each(['development', 'test', 'production'])('%s: the iOS camera usage text is the reviewed wording (002 FR-001)', (variant) => {
    expect(evaluate(variant).ios?.infoPlist?.NSCameraUsageDescription).toBe(
      'FaceBreak uses the camera to analyse faces live on this device. Images never leave your phone.',
    );
  });

  it.each(['development', 'test', 'production'])('%s: the camera is the only permission declared (002 FR-001)', (variant) => {
    const config = evaluate(variant);
    expect(config.android?.permissions).toEqual(['android.permission.CAMERA']);
    const usageKeys = Object.keys(config.ios?.infoPlist ?? {}).filter((key) => /UsageDescription$/.test(key));
    expect(usageKeys).toEqual(['NSCameraUsageDescription']);
  });

  it.each(['development', 'test', 'production'])('%s: follows the device orientation (002 A-21)', (variant) => {
    expect(evaluate(variant).orientation).toBe('default');
  });

  it('adds expo-dev-client only to the development variant', () => {
    const names = (variant: string) =>
      (evaluate(variant).plugins ?? []).map((p) => (Array.isArray(p) ? (p[0] as string) : p));
    expect(names('development')).toContain('expo-dev-client');
    expect(names('test')).not.toContain('expo-dev-client');
    expect(names('production')).not.toContain('expo-dev-client');
  });

  it('exposes the variant as EXPO_PUBLIC_APP_VARIANT', () => {
    evaluate('test');
    expect(process.env.EXPO_PUBLIC_APP_VARIANT).toBe('test');
  });

  // golden-android reads golden-results.json with `adb run-as`, which needs a debuggable package
  // (research A-44); production and development must never get the plugin. Since 006 every variant
  // has an Android manifest mod (the Play key, FR-019), so the mods are run and their result checked
  // instead of checking that production has no mod at all (a spec change, not a weaker check).
  it('makes only the test build debuggable (the manifest mods set android:debuggable on the test variant only)', async () => {
    expect((await runManifestMods(evaluate('test'))).manifest.application?.[0]?.$['android:debuggable']).toBe('true');
    for (const variant of ['production', 'development', undefined]) {
      // 007 A-17: production prebuilds also need the privacy contact email.
      const manifest = await runManifestMods(evaluate(variant), { [PLAY_PUBLIC_KEY_ENV]: SYNTHETIC_KEY, [PRIVACY_EMAIL_ENV]: 'someone@example.com' });
      expect(manifest.manifest.application?.[0]?.$).not.toHaveProperty('android:debuggable');
    }
  });

  it('withDebuggableTestBuild registers an Android manifest mod', () => {
    const config = withDebuggableTestBuild({ name: 'x', slug: 'x' });
    expect(typeof manifestMod(config)).toBe('function');
  });

  describe('makeApplicationDebuggable', () => {
    const manifest = (applicationAttrs: Record<string, string>): AndroidConfig.Manifest.AndroidManifest => ({
      manifest: {
        $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
        queries: [],
        application: [{ $: { 'android:name': '.MainApplication', ...applicationAttrs } }],
      },
    });

    it('sets android:debuggable and ignores lint HardcodedDebugMode, declaring the tools namespace', () => {
      const result = makeApplicationDebuggable(manifest({}));
      expect(result.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
      expect(result.manifest.application?.[0]?.$).toMatchObject({ 'android:debuggable': 'true', 'tools:ignore': 'HardcodedDebugMode' });
    });

    it('keeps existing tools:ignore entries and does not duplicate HardcodedDebugMode', () => {
      const once = makeApplicationDebuggable(manifest({ 'tools:ignore': 'GoogleAppIndexingWarning' }));
      const twice = makeApplicationDebuggable(once);
      expect(twice.manifest.application?.[0]?.$['tools:ignore']).toBe('GoogleAppIndexingWarning,HardcodedDebugMode');
    });

    it('throws when the manifest has no <application>', () => {
      expect(() => makeApplicationDebuggable({ manifest: { $: { 'xmlns:android': 'x' }, queries: [] } })).toThrow(/<application>/);
    });
  });

  // 004 contracts/image-source.md § Config (FR-002, FR-003, SC-006).
  it.each(['development', 'test', 'production'])('%s: expo-image-picker has no photo-library or microphone permission', (variant) => {
    const plugins = evaluate(variant).plugins ?? [];
    const picker = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-image-picker');
    expect(picker).toEqual(['expo-image-picker', { photosPermission: false, microphonePermission: false, cameraPermission: CAMERA_USAGE_DESCRIPTION }]);
    expect(CAMERA_USAGE_DESCRIPTION).toBe('FaceBreak uses the camera to analyse faces live on this device. Images never leave your phone.');
  });

  it.each(['development', 'test', 'production'])('%s: blocks every photo-library, storage and audio permission on Android', (variant) => {
    expect(evaluate(variant).android?.blockedPermissions).toEqual([
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.ACCESS_MEDIA_LOCATION',
      'android.permission.RECORD_AUDIO',
    ]);
    expect(evaluate(variant).android?.permissions).not.toEqual(expect.arrayContaining(['android.permission.READ_MEDIA_IMAGES']));
  });

  it.each(['development', 'test', 'production'])('%s: iOS declares no photo-library usage', (variant) => {
    const infoPlist = evaluate(variant).ios?.infoPlist ?? {};
    expect(infoPlist).not.toHaveProperty('NSPhotoLibraryUsageDescription');
    expect(infoPlist).not.toHaveProperty('NSPhotoLibraryAddUsageDescription');
  });
});

// 005 research §1, FR-025 (tasks T013): expo-sharing needs no config plugin (its plugin only
// configures the "share into the app" extension FaceBreak does not offer) and adds no permission.
describe('app.config.ts with expo-sharing (005)', () => {
  it.each(['development', 'test', 'production'])('%s: has no expo-sharing plugin entry', (variant) => {
    const names = (evaluate(variant).plugins ?? []).map((p) => (Array.isArray(p) ? (p[0] as unknown) : p));
    expect(names.filter((n) => typeof n === 'string' && n.startsWith('expo-sharing'))).toEqual([]);
  });

  it.each(['development', 'test', 'production'])('%s: declares no new permission and no photo-library usage text', (variant) => {
    const config = evaluate(variant);
    expect(config.android?.permissions).toEqual(['android.permission.CAMERA']);
    const keys = Object.keys(config.ios?.infoPlist ?? {});
    expect(keys).not.toContain('NSPhotoLibraryAddUsageDescription');
    expect(keys).not.toContain('NSPhotoLibraryUsageDescription');
  });

  it('expo-sharing is pinned exactly to 58.0.24', () => {
    const pkg = jest.requireActual<{ dependencies: Record<string, string> }>('../../package.json');
    expect(pkg.dependencies['expo-sharing']).toBe('58.0.24');
  });
});

// 006 research §8, A-12; FR-019 (tasks T022, T087): the Play public key reaches the manifest at
// prebuild from FACEBREAK_PLAY_PUBLIC_KEY; production cannot be prebuilt without it.
describe('app.config.ts withPlayPublicKey (006)', () => {
  const keyEntries = (manifest: AndroidConfig.Manifest.AndroidManifest) =>
    (manifest.manifest.application?.[0]?.['meta-data'] ?? []).filter((entry) => entry.$['android:name'] === PLAY_PUBLIC_KEY_META_DATA);

  it('accepts a base64 DER public key and rejects anything else', () => {
    expect(isPlayPublicKey(SYNTHETIC_KEY)).toBe(true);
    expect(isPlayPublicKey(undefined)).toBe(false);
    expect(isPlayPublicKey('')).toBe(false);
    expect(isPlayPublicKey('not base64 at all!')).toBe(false);
    expect(isPlayPublicKey(Buffer.from('x'.repeat(300)).toString('base64'))).toBe(false);
    expect(isPlayPublicKey(SYNTHETIC_KEY.slice(0, -8))).toBe(false);
  });

  it.each([
    ['missing', undefined],
    ['not base64', 'this is not a key'],
    ['not ASN.1', Buffer.from('y'.repeat(294)).toString('base64')],
  ])('production with the key %s: the manifest mod throws without echoing the value', async (_name, key) => {
    let error: unknown;
    try {
      await runManifestMods(evaluate('production'), { [PLAY_PUBLIC_KEY_ENV]: key });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('FACEBREAK_PLAY_PUBLIC_KEY is required for production builds (006 FR-019)');
    if (key) expect((error as Error).message).not.toContain(key);
  });

  it('production with a valid key: exactly one meta-data entry', async () => {
    // Since 007 (A-17) a production prebuild also needs the privacy contact email.
    const manifest = await runManifestMods(evaluate('production'), { [PLAY_PUBLIC_KEY_ENV]: SYNTHETIC_KEY, [PRIVACY_EMAIL_ENV]: 'someone@example.com' });
    expect(keyEntries(manifest)).toEqual([{ $: { 'android:name': 'com.thomasjbarrerasconsulting.faces.PLAY_PUBLIC_KEY', 'android:value': SYNTHETIC_KEY } }]);
    expect(keyEntries(addPlayPublicKey(manifest, 'production', SYNTHETIC_KEY))).toHaveLength(1);
  });

  it.each(['test', 'development'])('%s without the key: no entry and no throw', async (variant) => {
    const manifest = await runManifestMods(evaluate(variant), { [PLAY_PUBLIC_KEY_ENV]: undefined });
    expect(keyEntries(manifest)).toEqual([]);
  });

  it('evaluating the production config (as expo export does) never needs the key (A-12)', () => {
    const env = process.env as Record<string, string | undefined>;
    const saved = env[PLAY_PUBLIC_KEY_ENV];
    delete env[PLAY_PUBLIC_KEY_ENV];
    try {
      expect(() => evaluate('production')).not.toThrow();
    } finally {
      if (saved !== undefined) process.env[PLAY_PUBLIC_KEY_ENV] = saved;
    }
  });
});

// 007 contracts/privacy.md § Configuration and § iOS privacy manifest (T048; FR-040, FR-043, A-16, A-17, A-29).
describe('app.config.ts privacy (007)', () => {
  function withEnv<T>(env: Record<string, string | undefined>, run: () => T): T {
    const saved = Object.fromEntries(Object.keys(env).map((name) => [name, process.env[name]]));
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    try {
      return run();
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  }

  it('the policy URL is https and ends in /privacy/', () => {
    expect(PRIVACY_POLICY_URL).toMatch(/^https:\/\/.+\/privacy\/$/);
  });

  it.each([
    ['missing', undefined],
    ['invalid', 'not-an-address'],
    ['with spaces', 'some one@example.com'],
  ])('production with the email %s: throws without echoing the value', (_name, value) => {
    let error: unknown;
    try {
      privacyContactEmail('production', value);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/FACEBREAK_PRIVACY_EMAIL/);
    if (value) expect((error as Error).message).not.toContain(value);
  });

  it('production with a valid email returns it', () => {
    expect(privacyContactEmail('production', 'someone@example.com')).toBe('someone@example.com');
  });

  it.each(['test', 'development'] as const)('%s without an email uses the placeholder', (variant) => {
    expect(privacyContactEmail(variant, undefined)).toBe(PRIVACY_EMAIL_PLACEHOLDER);
    expect(PRIVACY_EMAIL_PLACEHOLDER).toBe('privacy@example.invalid');
  });

  it.each(['development', 'test', 'production'])('%s: extra carries the policy URL and the contact email', (variant) => {
    const config = withEnv({ [PRIVACY_EMAIL_ENV]: 'someone@example.com' }, () => evaluate(variant));
    expect(config.extra?.privacyPolicyUrl).toBe(PRIVACY_POLICY_URL);
    expect(config.extra?.privacyContactEmail).toBe('someone@example.com');
  });

  it('test without the variable: extra carries the placeholder', () => {
    const config = withEnv({ [PRIVACY_EMAIL_ENV]: undefined }, () => evaluate('test'));
    expect(config.extra?.privacyContactEmail).toBe(PRIVACY_EMAIL_PLACEHOLDER);
  });

  it('a production prebuild without the email fails (Android manifest mod), with the Play key present', async () => {
    const config = withEnv({ [PRIVACY_EMAIL_ENV]: undefined }, () => evaluate('production'));
    await expect(runManifestMods(config, { [PLAY_PUBLIC_KEY_ENV]: SYNTHETIC_KEY, [PRIVACY_EMAIL_ENV]: undefined })).rejects.toThrow(/FACEBREAK_PRIVACY_EMAIL/);
  });

  it('a production prebuild without the email fails (iOS Info.plist mod)', async () => {
    const config = withEnv({ [PRIVACY_EMAIL_ENV]: undefined }, () => evaluate('production')) as unknown as { mods?: { ios?: { infoPlist?: (c: unknown) => Promise<unknown> } } };
    const mod = config.mods?.ios?.infoPlist;
    expect(mod).toBeDefined();
    await expect(withEnv({ [PRIVACY_EMAIL_ENV]: undefined }, () => mod!({ ...config, modResults: {}, modRequest: { platform: 'ios', modName: 'infoPlist' } }))).rejects.toThrow(/FACEBREAK_PRIVACY_EMAIL/);
  });

  it('evaluating the production config (as expo export does) does not need the email', () => {
    expect(() => withEnv({ [PRIVACY_EMAIL_ENV]: undefined }, () => evaluate('production'))).not.toThrow();
  });

  it.each(['development', 'test', 'production'])('%s: the iOS privacy manifest declares no tracking and only ML Kit\'s diagnostics (FR-043 amended, A-45)', (variant) => {
    const manifests = evaluate(variant).ios?.privacyManifests;
    expect(manifests?.NSPrivacyTracking).toBe(false);
    expect(manifests?.NSPrivacyTrackingDomains).toEqual([]);
    expect(manifests?.NSPrivacyCollectedDataTypes).toEqual(
      ['DeviceID', 'PerformanceData', 'OtherDiagnosticData', 'ProductInteraction'].map((type) => ({
        NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
        NSPrivacyCollectedDataTypeLinked: false,
        NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAnalytics'],
      })),
    );
    const reasons = Object.fromEntries((manifests?.NSPrivacyAccessedAPITypes ?? []).map((entry) => [entry.NSPrivacyAccessedAPIType, entry.NSPrivacyAccessedAPITypeReasons]));
    expect(reasons).toEqual({
      NSPrivacyAccessedAPICategoryUserDefaults: ['CA92.1'],
      NSPrivacyAccessedAPICategoryFileTimestamp: ['C617.1'],
      NSPrivacyAccessedAPICategorySystemBootTime: ['35F9.1'],
      NSPrivacyAccessedAPICategoryDiskSpace: ['E174.1'],
    });
  });
});

// 007 FR-040, research A-41: ML Kit's datatransport (Firelog) metrics are never uploaded.
describe('app.config.ts datatransport uploads (007)', () => {
  const discovery = (manifest: AndroidConfig.Manifest.AndroidManifest) =>
    (manifest.manifest.application?.[0]?.service ?? []).filter((service) => service.$['android:name'] === DATATRANSPORT_BACKEND_DISCOVERY);

  it('names the service transport-runtime and transport-backend-cct declare', () => {
    expect(DATATRANSPORT_BACKEND_DISCOVERY).toBe('com.google.android.datatransport.runtime.backends.TransportBackendDiscovery');
  });

  it.each(['development', 'test', 'production'])('%s: the manifest mods remove the backend discovery service', async (variant) => {
    const manifest = await runManifestMods(evaluate(variant), { [PLAY_PUBLIC_KEY_ENV]: SYNTHETIC_KEY, [PRIVACY_EMAIL_ENV]: 'someone@example.com' });
    expect(discovery(manifest)).toEqual([{ $: { 'android:name': DATATRANSPORT_BACKEND_DISCOVERY, 'tools:node': 'remove' } }]);
    expect(manifest.manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  });

  it('replaces an existing declaration, keeps other services and is idempotent', () => {
    const manifest = emptyManifest();
    manifest.manifest.application![0]!.service = [
      { $: { 'android:name': DATATRANSPORT_BACKEND_DISCOVERY, 'android:exported': 'false' } },
      { $: { 'android:name': 'com.example.Other' } },
    ];
    const twice = removeDatatransportBackends(removeDatatransportBackends(manifest));
    expect(discovery(twice)).toEqual([{ $: { 'android:name': DATATRANSPORT_BACKEND_DISCOVERY, 'tools:node': 'remove' } }]);
    expect(twice.manifest.application?.[0]?.service?.map((service) => service.$['android:name'])).toContain('com.example.Other');
  });

  it('throws without an <application> element', () => {
    expect(() => removeDatatransportBackends({ manifest: { $: { 'xmlns:android': 'x' }, queries: [] } })).toThrow(/<application>/);
  });
});

// 007 contracts/licenses-build.md § Native hooks (T077): plugins/with-license-report.ts.
describe('plugins/with-license-report (007)', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const plugin = require('../../plugins/with-license-report.ts') as typeof import('../../plugins/with-license-report');
  const { addGradleApply, addIosBuildPhase, GRADLE_APPLY_LINE, IOS_BUNDLE_PHASE_NAME, IOS_PHASE_NAME, IOS_PHASE_SCRIPT } = plugin;

  it.each(['development', 'test', 'production'])('%s: registers the Gradle and Xcode mods', (variant) => {
    const env = process.env as Record<string, string | undefined>;
    const saved = env.FACEBREAK_PRIVACY_EMAIL;
    env.FACEBREAK_PRIVACY_EMAIL = 'someone@example.com';
    try {
      const config = evaluate(variant) as unknown as { mods?: { android?: Record<string, unknown>; ios?: Record<string, unknown> } };
      expect(typeof config.mods?.android?.appBuildGradle).toBe('function');
      expect(typeof config.mods?.android?.dangerous).toBe('function');
      expect(typeof config.mods?.ios?.xcodeproj).toBe('function');
    } finally {
      if (saved === undefined) delete env.FACEBREAK_PRIVACY_EMAIL;
      else env.FACEBREAK_PRIVACY_EMAIL = saved;
    }
  });

  it('appends the apply line to android/app/build.gradle once', () => {
    const once = addGradleApply('apply plugin: "com.android.application"\n');
    expect(once).toBe(`apply plugin: "com.android.application"\n\n${GRADLE_APPLY_LINE}\n`);
    expect(addGradleApply(once)).toBe(once);
  });

  it('the Gradle script makes preBuild and every createBundle*JsAndAssets task depend on facebreakLicenseReport', () => {
    const gradle = readFileSync(join(__dirname, '..', '..', 'scripts', 'licenses', 'android-licenses.gradle'), 'utf8');
    expect(gradle).toMatch(/tasks\.register\("facebreakLicenseReport"\)/);
    expect(gradle).toMatch(/configurations\.getByName\("releaseRuntimeClasspath"\)/);
    expect(gradle).toMatch(/MavenModule, MavenPomArtifact/);
    expect(gradle).toMatch(/tasks\.named\("preBuild"\)\.configure \{ dependsOn\(facebreakLicenseReport\) \}/);
    expect(gradle).toMatch(/it\.name\.startsWith\("createBundle"\) && it\.name\.endsWith\("JsAndAssets"\)/);
    expect(gradle).toMatch(/"--platform", "android", "--maven-report"/);
  });

  function fakeXcodeProject(phases: { value: string; comment: string }[]) {
    const target = { buildPhases: phases };
    const added: { type: string; comment: string; options: Record<string, unknown> }[] = [];
    return {
      phases,
      added,
      project: {
        getFirstTarget: () => ({ uuid: 'APP', firstTarget: target }),
        pbxNativeTargetSection: () => ({ APP: target, APP_comment: 'FaceBreak' }),
        addBuildPhase(_files: string[], type: string, comment: string, _target: string, options: Record<string, unknown>) {
          added.push({ type, comment, options });
          target.buildPhases.push({ value: 'NEW', comment });
          return { uuid: 'NEW' };
        },
      },
    };
  }

  it('adds the "Generate licence list" phase immediately before the React Native bundle phase, once', () => {
    const fake = fakeXcodeProject([
      { value: 'A', comment: '[CP] Check Pods Manifest.lock' },
      { value: 'B', comment: 'Sources' },
      { value: 'C', comment: IOS_BUNDLE_PHASE_NAME },
      { value: 'D', comment: 'Resources' },
    ]);
    addIosBuildPhase(fake.project);
    addIosBuildPhase(fake.project);
    expect(fake.phases.map((p) => p.comment)).toEqual(['[CP] Check Pods Manifest.lock', 'Sources', IOS_PHASE_NAME, IOS_BUNDLE_PHASE_NAME, 'Resources']);
    expect(fake.added).toEqual([{ type: 'PBXShellScriptBuildPhase', comment: IOS_PHASE_NAME, options: { shellPath: '/bin/sh', shellScript: IOS_PHASE_SCRIPT } }]);
    expect(IOS_PHASE_SCRIPT).toContain('scripts/licenses/generate.ts" --platform ios');
    expect(IOS_PHASE_SCRIPT).toContain('Pods-$TARGET_NAME-acknowledgements.plist');
    expect(IOS_PHASE_SCRIPT).toContain('Podfile.lock');
  });
});
