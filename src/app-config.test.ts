// app.config.ts: the release-build R8 rules reach expo-build-properties in every variant.
import appConfig, { ANDROID_MIN_SDK, ANDROID_PROGUARD_RULES } from '../app.config';

describe('app.config.ts', () => {
  const saved = process.env.APP_VARIANT;
  afterEach(() => {
    if (saved === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = saved;
  });

  it('keeps the ML Kit registrars that R8 would otherwise strip', () => {
    expect(ANDROID_PROGUARD_RULES).toContain('-keep class com.google.mlkit.** { *; }');
    expect(ANDROID_PROGUARD_RULES).toContain('com.google.firebase.components.ComponentRegistrar');
  });

  // VisionCamera hands RGB frames to JS as HardwareBuffer-backed ArrayBuffers on Android 9 and later;
  // Nitro only compiles that path for API 26 and up, so with minSdk 24 every real-camera frame threw
  // (002 research A-47, found on the Galaxy A54).
  it.each(['production', 'test', 'development'])('sets Android minSdkVersion 26 in %s', (variant) => {
    process.env.APP_VARIANT = variant;
    const config = appConfig({ config: {} } as never);
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { android: { minSdkVersion?: number } }] | undefined;
    expect(entry?.[1].android.minSdkVersion).toBe(ANDROID_MIN_SDK);
    expect(ANDROID_MIN_SDK).toBe(26);
  });

  it.each(['production', 'test', 'development'])('passes the rules to expo-build-properties in %s', (variant) => {
    process.env.APP_VARIANT = variant;
    const config = appConfig({ config: {} } as never);
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { android: { extraProguardRules?: string } }] | undefined;
    expect(entry?.[1].android.extraProguardRules).toBe(ANDROID_PROGUARD_RULES);
  });
});

// 009 FR-036, research R-9: CI's iOS test build compiles through ccache.
describe('app.config.ts iOS ccache', () => {
  const saved = { variant: process.env.APP_VARIANT, ccache: process.env.FACEBREAK_IOS_CCACHE };
  afterEach(() => {
    for (const [name, value] of [['APP_VARIANT', saved.variant], ['FACEBREAK_IOS_CCACHE', saved.ccache]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });

  function iosProperties(variant: string, ccache: string | undefined) {
    process.env.APP_VARIANT = variant;
    if (ccache === undefined) delete process.env.FACEBREAK_IOS_CCACHE;
    else process.env.FACEBREAK_IOS_CCACHE = ccache;
    const config = appConfig({ config: {} } as never);
    const entry = config.plugins?.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { ios: Record<string, unknown> }] | undefined;
    return entry?.[1].ios;
  }

  it('sets ios.ccacheEnabled for the test variant when FACEBREAK_IOS_CCACHE=1', () => {
    expect(iosProperties('test', '1')).toEqual({ ccacheEnabled: true });
  });

  it.each([
    ['test', undefined],
    ['test', '0'],
    ['production', '1'],
    ['development', '1'],
  ])('leaves it unset for %s with FACEBREAK_IOS_CCACHE=%s', (variant, ccache) => {
    expect(iosProperties(variant, ccache)).toEqual({});
  });
});
