import type { ConfigContext } from 'expo/config';

import type { AndroidConfig } from 'expo/config-plugins';

import appConfig, { ANDROID_VERSION_CODE, BASE_APP_ID, CAMERA_USAGE_DESCRIPTION, makeApplicationDebuggable, withDebuggableTestBuild } from '../../app.config';

const context = { config: {} } as unknown as ConfigContext;
const manifestMod = (config: unknown) => (config as { mods?: { android?: { manifest?: unknown } } }).mods?.android?.manifest;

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

  it('sets an integer android.versionCode greater than 54', () => {
    for (const variant of ['development', 'test', 'production']) {
      const versionCode = evaluate(variant).android?.versionCode;
      expect(Number.isInteger(versionCode)).toBe(true);
      expect(versionCode).toBeGreaterThan(54);
    }
    expect(ANDROID_VERSION_CODE).toBeGreaterThan(54);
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
  // (research A-44); production and development must never get the plugin.
  it('makes only the test build debuggable (an Android manifest mod on the test variant only)', () => {
    expect(typeof manifestMod(evaluate('test'))).toBe('function');
    for (const variant of ['production', 'development', undefined]) {
      expect(manifestMod(evaluate(variant))).toBeUndefined();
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
