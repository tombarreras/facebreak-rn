import { DEFAULT_FAKE_STORE_SCRIPT, SHIPPED_LOCALE_TAGS } from '@facebreak/core';

import { LaunchArgumentsError, parseLaunchArgs, PRODUCTION_LIVE_OPTIONS, readLaunchConfig } from './launch-args';

// 002 contracts/test-launch.md defaults, plus 003's entitlement; 008: no locale → the device list.
const CAMERA_LIVE = { cameraPermission: 'real', permissionAnswer: 'grant', cameras: 'real', catalogue: 'default', entitlement: 'free' };
const FAKE_LIVE = { cameraPermission: 'granted', permissionAnswer: 'grant', cameras: { front: true, back: true }, catalogue: 'default', entitlement: 'free' };

const mockValue = jest.fn((): Record<string, unknown> => ({}));
jest.mock('react-native-launch-arguments', () => ({ LaunchArguments: { value: () => mockValue() } }));
const mockedValue = mockValue;

describe('parseLaunchArgs', () => {
  it('uses the contract defaults: mode app, the camera at 30 fps (002 A-13, A-41), the real permission and cameras', () => {
    expect(parseLaunchArgs({}, 'test')).toEqual({ mode: 'app', frameSource: { kind: 'camera', fps: 30 }, live: CAMERA_LIVE });
  });

  it('parses the fake source with its fixture, loop and fps', () => {
    expect(
      parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/sequence-3', loop: 'false', fps: '2' }, 'test'),
    ).toEqual({ mode: 'app', frameSource: { kind: 'fake', fixtureId: 'synthetic/sequence-3', loop: false, fps: 2 }, live: FAKE_LIVE });
  });

  it('accepts booleans and numbers as the native module may parse them', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/gradient', loop: true, fps: 10 }, 'development')).toEqual({
      mode: 'app',
      frameSource: { kind: 'fake', fixtureId: 'synthetic/gradient', loop: true, fps: 10 },
      live: FAKE_LIVE,
    });
  });

  it('defaults loop to true for the fake source', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/gradient' }, 'test').frameSource).toMatchObject({ loop: true });
  });

  it('parses golden mode with its level and model list', () => {
    expect(parseLaunchArgs({ mode: 'golden', goldenLevel: 'model', goldenModels: 'JawModel5, AgeModel5' }, 'test')).toEqual({
      mode: 'golden',
      frameSource: { kind: 'camera', fps: 30 },
      live: CAMERA_LIVE,
      golden: { level: 'model', models: ['JawModel5', 'AgeModel5'] },
    });
    expect(parseLaunchArgs({ mode: 'golden' }, 'test').golden).toEqual({ level: 'all' });
    // 004 SC-005 device part: the still-orientation step.
    expect(parseLaunchArgs({ mode: 'golden', goldenLevel: 'still' }, 'test').golden).toEqual({ level: 'still' });
  });

  it.each([
    [{ mode: 'debug' }, 'mode'],
    [{ frameSource: 'screen' }, 'frameSource'],
    [{ frameSource: 'fake' }, 'fixture'],
    [{ frameSource: 'fake', fixture: 'x', fps: '0' }, 'fps'],
    [{ frameSource: 'fake', fixture: 'x', loop: 'maybe' }, 'loop'],
    [{ mode: 'golden', goldenLevel: 'everything' }, 'goldenLevel'],
    [{ fixture: { nested: true } }, 'fixture'],
    [{ frameSource: 'fake', fixture: 'synthetic/gradient,,age/pipeline-03' }, 'fixture'],
    [{ frameSource: 'fake', fixture: 'x', cameraPermission: 'maybe' }, 'cameraPermission'],
    [{ frameSource: 'fake', fixture: 'x', permissionAnswer: 'later' }, 'permissionAnswer'],
    [{ frameSource: 'fake', fixture: 'x', cameras: 'side' }, 'cameras'],
    [{ frameSource: 'fake', fixture: 'x', catalogue: 'premium' }, 'catalogue'],
    [{ frameSource: 'fake', fixture: 'x', entitlement: 'gold' }, 'entitlement'],
    [{ frameSource: 'fake', fixture: 'x', locale: 'xx' }, 'locale'],
    [{ frameSource: 'fake', fixture: 'x', locale: 'klingon' }, 'locale'],
    [{ frameSource: 'fake', fixture: 'x', locale: 'ar-SA,xx' }, 'locale'],
    [{ frameSource: 'fake', fixture: 'x', locale: ',' }, 'locale'],
  ])('rejects %j with a typed error naming %s', (raw, argument) => {
    expect(() => parseLaunchArgs(raw, 'test')).toThrow(LaunchArgumentsError);
    try {
      parseLaunchArgs(raw, 'test');
    } catch (error) {
      expect((error as LaunchArgumentsError).argument).toBe(argument);
    }
  });

  // 002 A-16: a comma-separated fixture list is one sequence.
  it('accepts a comma-separated fixture list', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'age/pipeline-03,synthetic/gradient', loop: 'false' }, 'test').frameSource).toEqual({
      kind: 'fake',
      fixtureId: 'age/pipeline-03,synthetic/gradient',
      fps: 5,
      loop: false,
    });
  });

  it('parses the live arguments (002 contracts/test-launch.md)', () => {
    const live = (args: Record<string, string>) => parseLaunchArgs({ frameSource: 'fake', fixture: 'x', ...args }, 'test').live;
    expect(live({ cameraPermission: 'not-asked', permissionAnswer: 'deny-permanently', cameras: 'none', catalogue: 'test' })).toEqual({
      cameraPermission: 'not-asked',
      permissionAnswer: 'deny-permanently',
      cameras: { front: false, back: false },
      catalogue: 'test',
      entitlement: 'free',
    });
    expect(live({ cameras: 'front' }).cameras).toEqual({ front: true, back: false });
    expect(live({ cameras: 'back' }).cameras).toEqual({ front: false, back: true });
    expect(live({ cameras: 'front, back' }).cameras).toEqual({ front: true, back: true });
    expect(live({ cameraPermission: 'real' }).cameraPermission).toBe('real');
    for (const state of ['granted', 'denied', 'permanently-denied'] as const) expect(live({ cameraPermission: state }).cameraPermission).toBe(state);
    expect(live({ permissionAnswer: 'deny' }).permissionAnswer).toBe('deny');
    expect(parseLaunchArgs({ cameraPermission: 'denied' }, 'test').live.cameraPermission).toBe('denied');
  });

  it('parses entitlement and locale (003 contracts/test-launch.md)', () => {
    const live = (args: Record<string, string>) => parseLaunchArgs({ frameSource: 'fake', fixture: 'x', ...args }, 'test').live;
    for (const status of ['free', 'pending', 'premium'] as const) expect(live({ entitlement: status }).entitlement).toBe(status);
    for (const locale of SHIPPED_LOCALE_TAGS) expect(live({ locale }).locale).toEqual([locale]);
    // 008 contracts/test-launch.md: OS-style lists and tags that match a shipped locale.
    expect(live({ locale: 'ar-SA,en' }).locale).toEqual(['ar-SA', 'en']);
    expect(live({ locale: 'es-ES' }).locale).toEqual(['es-ES']);
    expect(live({ locale: 'zh_TW' }).locale).toEqual(['zh_TW']);
    expect(live({ locale: 'en-XA' }).locale).toEqual(['en-XA']);
    expect(live({ locale: 'ar-XB' }).locale).toEqual(['ar-XB']);
    expect(live({}).locale).toBeUndefined();
    expect(parseLaunchArgs({ entitlement: 'premium', locale: 'es' }, 'development').live).toMatchObject({ entitlement: 'premium', locale: ['es'] });
  });

  it('ignores every argument in production', () => {
    expect(PRODUCTION_LIVE_OPTIONS).toMatchObject({ entitlement: 'free' });
    expect(PRODUCTION_LIVE_OPTIONS.locale).toBeUndefined();
    expect(parseLaunchArgs({ entitlement: 'premium', locale: 'es' }, 'production').live).toBe(PRODUCTION_LIVE_OPTIONS);
    expect(parseLaunchArgs({ mode: 'golden', frameSource: 'fake', fixture: 'synthetic/gradient', cameraPermission: 'denied', catalogue: 'test' }, 'production')).toEqual({
      mode: 'app',
      frameSource: { kind: 'camera' },
      live: PRODUCTION_LIVE_OPTIONS,
    });
    expect(parseLaunchArgs({ mode: 'nonsense' }, 'production')).toEqual({ mode: 'app', frameSource: { kind: 'camera' }, live: PRODUCTION_LIVE_OPTIONS });
  });
});

describe('004 still launch arguments (contracts/test-launch.md § New launch arguments)', () => {
  it('stillLibrary and stillCapture are validated scripts', () => {
    const config = parseLaunchArgs({ frameSource: 'fake', fixture: 'age/pipeline-03', stillLibrary: 'age/pipeline-01,cancel,still/exif-6', stillCapture: ' emotions/pipeline-01 , cancel ' }, 'test');
    expect(config.still).toEqual({ library: 'age/pipeline-01,cancel,still/exif-6', capture: 'emotions/pipeline-01 , cancel', viewports: [] });
  });

  it('stillViewports are ;-separated zoom,panX,panY presets', () => {
    expect(parseLaunchArgs({ stillViewports: '2,0,0;0.1,0,0;10,4000,-5.5' }, 'test').still?.viewports).toEqual([
      { zoom: 2, panX: 0, panY: 0 },
      { zoom: 0.1, panX: 0, panY: 0 },
      { zoom: 10, panX: 4000, panY: -5.5 },
    ]);
  });

  it.each([
    [{ stillLibrary: 'a,,b' }, 'stillLibrary'],
    [{ stillCapture: '' }, 'stillCapture'],
    [{ stillViewports: '2,0' }, 'stillViewports'],
    [{ stillViewports: '2,x,0' }, 'stillViewports'],
    [{ stillViewports: '0,0,0' }, 'stillViewports'],
    [{ stillViewports: '1,0,0;' }, 'stillViewports'],
  ])('%p is invalid and names %s', (raw, argument) => {
    let error: unknown;
    try {
      parseLaunchArgs(raw, 'test');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LaunchArgumentsError);
    expect((error as LaunchArgumentsError).argument).toBe(argument);
  });

  it('no still argument → no still options', () => {
    expect(parseLaunchArgs({}, 'test').still).toBeUndefined();
  });

  it('production ignores all three', () => {
    expect(parseLaunchArgs({ stillLibrary: 'age/pipeline-01', stillCapture: 'cancel', stillViewports: '2,0,0' }, 'production').still).toBeUndefined();
  });
});

describe('readLaunchConfig', () => {
  it('reads the native launch arguments outside production', () => {
    mockedValue.mockReturnValue({ frameSource: 'fake', fixture: 'synthetic/gradient' });
    expect(readLaunchConfig('test').frameSource).toMatchObject({ kind: 'fake', fixtureId: 'synthetic/gradient' });
  });

  it('does not read them in production', () => {
    mockedValue.mockClear();
    mockedValue.mockReturnValue({ frameSource: 'fake', fixture: 'synthetic/gradient' });
    expect(readLaunchConfig('production')).toEqual({ mode: 'app', frameSource: { kind: 'camera' }, live: PRODUCTION_LIVE_OPTIONS });
    expect(mockedValue).not.toHaveBeenCalled();
  });

  it('treats a missing native module as no arguments', () => {
    mockedValue.mockImplementation(() => {
      throw new Error('not linked');
    });
    expect(readLaunchConfig('test')).toEqual({ mode: 'app', frameSource: { kind: 'camera', fps: 30 }, live: CAMERA_LIVE });
  });
});

describe('005 shareScript (contracts/test-launch.md § New launch argument; A-24; tasks T019)', () => {
  it('parses comma-separated steps, trimming whitespace', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'age/pipeline-03', shareScript: ' complete, cancel ,fail,compose-fail ' }, 'test').shareScript).toEqual([
      'complete',
      'cancel',
      'fail',
      'compose-fail',
    ]);
  });

  it('is absent when unset or empty', () => {
    expect(parseLaunchArgs({}, 'test')).not.toHaveProperty('shareScript');
    expect(parseLaunchArgs({ shareScript: '' }, 'test')).not.toHaveProperty('shareScript');
  });

  it.each(['complete,,cancel', 'complete,explode', 'Complete'])('rejects %p naming shareScript', (shareScript) => {
    expect(() => parseLaunchArgs({ shareScript }, 'test')).toThrow(LaunchArgumentsError);
    try {
      parseLaunchArgs({ shareScript }, 'test');
    } catch (error) {
      expect((error as LaunchArgumentsError).argument).toBe('shareScript');
      expect((error as Error).message).toMatch(/shareScript/);
    }
  });

  it('production ignores it', () => {
    expect(parseLaunchArgs({ shareScript: 'fail' }, 'production')).not.toHaveProperty('shareScript');
  });
});

// 005 research §12 (tasks T073): the share reference step.
describe('005 goldenLevel share', () => {
  it('is accepted, and the error lists it', () => {
    expect(parseLaunchArgs({ mode: 'golden', goldenLevel: 'share' }, 'test').golden).toEqual({ level: 'share' });
    expect(() => parseLaunchArgs({ mode: 'golden', goldenLevel: 'everything' }, 'test')).toThrow(/model, pipeline, all, still or share/);
  });
});

describe('006 store launch arguments (contracts/test-launch.md § New launch arguments; tasks T018)', () => {
  it('is absent when no store argument is set (the variant default store, A-14)', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'age/pipeline-03' }, 'test')).not.toHaveProperty('store');
  });

  it('parses store and every store* argument', () => {
    const config = parseLaunchArgs(
      {
        store: 'fake',
        storeOwned: 'family',
        storeProduct: 'available',
        storePrice: '€2,29,EUR',
        storeQuery: 'fail,delay:500,ok',
        storePurchase: 'declined,error,already-owned',
        storeRestore: 'found',
        storeAck: 'fail',
        storeRetrySeconds: 2,
      },
      'test',
    );
    expect(config.store).toEqual({
      kind: 'fake',
      script: {
        ownership: 'family',
        product: { price: '€2,29', currency: 'EUR' },
        queries: [
          { result: 'fail', delayMs: 0 },
          { result: 'ok', delayMs: 500 },
        ],
        purchases: ['declined', 'error', 'already-owned'],
        restore: 'found',
        acks: 'fail',
        retryMs: 2000,
        cacheSeed: null,
      },
    });
    expect(parseLaunchArgs({ store: 'real' }, 'development').store).toEqual({ kind: 'real', script: DEFAULT_FAKE_STORE_SCRIPT });
  });

  it('the entitlement shorthand scripts the fake store and seeds the cache (A-15)', () => {
    expect(parseLaunchArgs({ entitlement: 'premium' }, 'test').store).toEqual({ script: { ...DEFAULT_FAKE_STORE_SCRIPT, ownership: 'owned', cacheSeed: 'premium' } });
    expect(parseLaunchArgs({ entitlement: 'pending', storeOwned: 'none' }, 'test').store?.script).toMatchObject({ ownership: 'none', cacheSeed: 'pending' });
  });

  it.each([
    ['store', 'paypal'],
    ['storeOwned', 'maybe'],
    ['storeProduct', 'soon'],
    ['storePrice', 'free'],
    ['storeQuery', 'ok,never'],
    ['storePurchase', 'refund'],
    ['storeRestore', 'later'],
    ['storeAck', 'maybe'],
    ['storeRetrySeconds', '0'],
  ])('an invalid %s raises LaunchArgumentsError naming it', (argument, value) => {
    let error: unknown;
    try {
      parseLaunchArgs({ [argument]: value }, 'test');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LaunchArgumentsError);
    expect((error as LaunchArgumentsError).argument).toBe(argument);
    expect((error as Error).message).toContain(argument);
  });

  it('production ignores all of them', () => {
    expect(parseLaunchArgs({ store: 'fake', storeOwned: 'owned', entitlement: 'premium' }, 'production')).not.toHaveProperty('store');
  });
});

describe('007 review launch arguments (contracts/test-launch.md § New launch arguments; T102)', () => {
  it('absent: no review options (the variant default applies)', () => {
    expect(parseLaunchArgs({}, 'test')).not.toHaveProperty('review');
  });

  it('parses review, reviewFirstLaunchAgoMin and reviewAppStartAgoMin', () => {
    expect(parseLaunchArgs({ review: 'fake', reviewFirstLaunchAgoMin: '120', reviewAppStartAgoMin: 10 }, 'test').review).toEqual({ kind: 'fake', firstLaunchAgoMin: 120, appStartAgoMin: 10 });
    expect(parseLaunchArgs({ review: 'real' }, 'development').review).toEqual({ kind: 'real' });
    expect(parseLaunchArgs({ reviewFirstLaunchAgoMin: '0' }, 'test').review).toEqual({ firstLaunchAgoMin: 0 });
    expect(parseLaunchArgs({ reviewFirstLaunchAgoMin: '100000', reviewAppStartAgoMin: '1440' }, 'test').review).toEqual({ firstLaunchAgoMin: 100000, appStartAgoMin: 1440 });
  });

  it.each([
    ['review', 'maybe'],
    ['reviewFirstLaunchAgoMin', '100001'],
    ['reviewFirstLaunchAgoMin', '-1'],
    ['reviewFirstLaunchAgoMin', '1.5'],
    ['reviewAppStartAgoMin', '1441'],
    ['reviewAppStartAgoMin', 'ten'],
  ])('%s=%s raises LaunchArgumentsError', (name, value) => {
    let error: unknown;
    try {
      parseLaunchArgs({ [name]: value }, 'test');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(LaunchArgumentsError);
    expect((error as LaunchArgumentsError).argument).toBe(name);
  });

  it('production ignores them', () => {
    expect(parseLaunchArgs({ review: 'fake', reviewFirstLaunchAgoMin: '120', reviewAppStartAgoMin: '10' }, 'production')).not.toHaveProperty('review');
  });
});
