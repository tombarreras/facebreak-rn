// Test support for the still screen's Jest tests: a scripted image source driven by the test, a fake
// detector and model, an injectable permission, the still-image module mock and a fake file system
// (Principle III). Not imported by the app. The test file mocks `expo-file-system` with
// fakeExpoFileSystem() (src/adapters/still/fake-file-system.ts).
import type { AppLocale, BuiltFeature, CameraSet, Frame, ImageRequest, ImageSourceResult, Messages, PlatformPermission, PremiumController, Rect, Scores, SettingsSource } from '@facebreak/core';
import { CATALOGUE, CONSTANT_FREE, CONSTANT_SETTINGS, EN, MemoryPreferenceStore, premiumEntitlements } from '@facebreak/core';
import { act } from '@testing-library/react-native';
import { encode } from 'fast-png';
import { View } from 'react-native';

import * as stillImage from '../../../../modules/still-image';
import { FAKE_CACHE_ROOT, fakeFs } from '../../../adapters/still/fake-file-system';
import { createAppServices } from '../../app-services';
import type { ShareEnvironment } from '../../share/share-environment';
import { ageScores } from '../../live/test-support/live-env';
import { StillController } from '../use-still-session';
import type { StillControlsProps, StillEnvironment } from '../use-still-session';

export const mock = stillImage as unknown as typeof import('../../../../modules/still-image/mock');

/** The image area every test lays out (pt) at pixel ratio 1: frames are 300 x 400. */
export const VIEW = { width: 300, height: 400 } as const;
/** A face in frame pixels, centred in the view. */
export const FACE: Rect = { left: 110, top: 160, right: 190, bottom: 240 };

/** A picked image in the fake picker cache: a PNG the module mock decodes. */
export function pickedImage(n: number, width = 600, height = 800): string {
  const uri = `${FAKE_CACHE_ROOT}ImagePicker/picked-${n}.png`;
  const data = new Uint8Array(width * height * 4).fill(200);
  const bytes = encode({ width, height, data, channels: 4, depth: 8 });
  mock.fakeFiles.set(uri, bytes);
  fakeFs.files.set(uri, bytes);
  return uri;
}

export interface FakeCameraPermission {
  status: PlatformPermission;
  answer: 'grant' | 'deny';
  requests: number;
}

export interface StillHarness {
  readonly env: StillEnvironment;
  readonly controller: StillController;
  readonly acquire: jest.Mock<Promise<ImageSourceResult>, [ImageRequest]>;
  readonly detect: jest.Mock<Promise<Rect[]>, [Frame]>;
  readonly run: jest.Mock<Promise<Scores>, [Uint8Array]>;
  readonly loadModel: jest.Mock;
  readonly openPremium: jest.Mock;
  readonly permission: FakeCameraPermission;
  readonly controls: jest.Mock<null, [StillControlsProps]>;
  /** Resolves the next pending acquire with `result`. */
  respond(result: ImageSourceResult): Promise<void>;
}

export function stillHarness(
  overrides: {
    cameras?: CameraSet;
    permission?: Partial<FakeCameraPermission>;
    previouslyRefused?: boolean;
    now?: () => number;
    settings?: SettingsSource;
    share?: ShareEnvironment;
    /** 006: the premium controller behind the entitlements (and the notice banner). */
    premium?: PremiumController;
    /** 007: the compiled entry points (the Settings gear needs `settings`). */
    built?: ReadonlySet<BuiltFeature>;
    /** 008: the app language's messages and format locale (default English). */
    messages?: Messages;
    locale?: AppLocale;
  } = {},
): StillHarness {
  const pending: ((result: ImageSourceResult) => void)[] = [];
  const acquire = jest.fn<Promise<ImageSourceResult>, [ImageRequest]>(
    () =>
      new Promise((resolve) => {
        pending.push(resolve);
      }),
  );
  const detect = jest.fn<Promise<Rect[]>, [Frame]>(() => Promise.resolve([FACE]));
  const run = jest.fn<Promise<Scores>, [Uint8Array]>(() => Promise.resolve(ageScores('35')));
  const loadModel = jest.fn(() => Promise.resolve({ run }));
  const openPremium = jest.fn();
  const permission: FakeCameraPermission = { status: 'authorized', answer: 'grant', requests: 0, ...overrides.permission };
  const services = createAppServices({
    catalogue: CATALOGUE,
    entitlements: premiumEntitlements(overrides.premium ?? CONSTANT_FREE, CATALOGUE),
    openPremium,
    ...(overrides.premium ? { premium: overrides.premium } : {}),
    preferences: new MemoryPreferenceStore(),
    loadModel,
    createDetector: () => detect,
  });
  const controls = jest.fn<null, [StillControlsProps]>(() => null);
  const env: StillEnvironment = {
    services,
    imageSource: { acquire },
    permissions: {
      ...(overrides.previouslyRefused ? { previouslyRefused: true } : {}),
      status: () => permission.status,
      request: () => {
        permission.requests += 1;
        permission.status = permission.answer === 'grant' ? 'authorized' : 'not-determined';
        return Promise.resolve(permission.answer === 'grant');
      },
      openSettings: () => Promise.resolve(),
    },
    detectCameras: () => Promise.resolve(overrides.cameras ?? { front: true, back: true }),
    settings: overrides.settings ?? CONSTANT_SETTINGS,
    messages: overrides.messages ?? EN,
    locale: overrides.locale ?? 'en',
    // 005: Share is built only when a test passes the share environment (earlier tests see no Share).
    built: overrides.built ?? new Set(overrides.share ? ['gallery', 'take-picture', 'share'] : ['gallery', 'take-picture']),
    ...(overrides.share ? { share: overrides.share } : {}),
    presets: [],
    ...(overrides.now ? { now: overrides.now } : {}),
    renderControls: (props) => {
      controls(props);
      return <View testID="test-still-controls" />;
    },
  };
  // The module mock keeps working copies in memory; mirror each into the fake file system so
  // deletions and cache counts can be checked.
  const prepare = mock.prepareImage.getMockImplementation();
  mock.prepareImage.mockImplementation(async (sourceUri, destPath, options) => {
    if (!prepare) throw new Error('the module mock has no prepareImage');
    const prepared = await prepare(sourceUri, destPath, options);
    fakeFs.files.set(destPath, new Uint8Array([1]));
    return prepared;
  });
  const controller = new StillController(env);
  return {
    env,
    controller,
    acquire,
    detect,
    run,
    loadModel,
    openPremium,
    permission,
    controls,
    respond: async (result) => {
      const resolve = pending.shift();
      if (!resolve) throw new Error('no acquire is pending');
      await act(async () => {
        resolve(result);
        await flush();
      });
    },
  };
}

/** Lets the effect chains (prepare, open, render, classify) settle. */
export async function flush(times = 30): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

export async function settle(times = 30): Promise<void> {
  await act(async () => {
    await flush(times);
  });
}
