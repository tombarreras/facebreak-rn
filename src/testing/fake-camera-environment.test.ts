import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { LiveLaunchOptions } from '../adapters/launch-args';
import { createCameraEnvironment as createStubEnvironment, createFakePermission as stubPermission } from '../testing-stub/fake-camera-environment';
import type { CameraEnvironment } from './fake-camera-environment';
import { createCameraEnvironment, createFakePermission, FAKE_CAMERA_ENV_KIND } from './fake-camera-environment';

const realPermissions = { status: () => 'authorized' as const, request: () => Promise.resolve(true), openSettings: () => Promise.resolve() };
const real: CameraEnvironment = { kind: 'real', permissions: realPermissions, detectCameras: () => Promise.resolve({ front: false, back: true }) };
const options = (partial: Partial<LiveLaunchOptions>): LiveLaunchOptions => ({ cameraPermission: 'real', permissionAnswer: 'grant', cameras: 'real', catalogue: 'default', entitlement: 'free', locale: 'en', ...partial });

describe('createFakePermission (A-19)', () => {
  it.each([
    ['not-asked', 'not-determined', false],
    ['granted', 'authorized', false],
    ['denied', 'not-determined', true],
    ['permanently-denied', 'denied', false],
  ] as const)('%s starts as %s (previously refused: %s)', (state, status, refused) => {
    const p = createFakePermission(state, 'grant');
    expect(p.status()).toBe(status);
    expect(p.previouslyRefused).toBe(refused);
  });

  it.each([
    ['grant', true, 'authorized'],
    ['deny', false, 'not-determined'],
    ['deny-permanently', false, 'denied'],
  ] as const)('the prompt answers %s', async (answer, granted, after) => {
    const p = createFakePermission('not-asked', answer);
    await expect(p.request()).resolves.toBe(granted);
    expect(p.status()).toBe(after);
    await expect(p.openSettings()).resolves.toBeUndefined();
  });
});

describe('createCameraEnvironment', () => {
  it('returns the real environment when nothing is injected', () => {
    expect(createCameraEnvironment(options({}), real)).toBe(real);
  });

  it('injects the permission and the cameras', async () => {
    const env = createCameraEnvironment(options({ cameraPermission: 'denied', cameras: { front: true, back: false } }), real);
    expect(env.kind).toBe(FAKE_CAMERA_ENV_KIND);
    expect(env.permissions.status()).toBe('not-determined');
    await expect(env.detectCameras()).resolves.toEqual({ front: true, back: false });
  });

  it('can inject only the cameras', async () => {
    const env = createCameraEnvironment(options({ cameras: { front: false, back: false } }), real);
    expect(env.permissions).toBe(realPermissions);
    await expect(env.detectCameras()).resolves.toEqual({ front: false, back: false });
  });

  it('can inject only the permission', async () => {
    const env = createCameraEnvironment(options({ cameraPermission: 'granted' }), real);
    await expect(env.detectCameras()).resolves.toEqual({ front: false, back: true });
  });

  it('uses the marker as a runtime value', () => {
    expect(FAKE_CAMERA_ENV_KIND).toBe('FACEBREAK_FAKE_CAMERA_ENV');
  });
});

describe('src/testing-stub/fake-camera-environment.ts', () => {
  it('always returns the real adapters and has no fake permission', () => {
    expect(createStubEnvironment(options({ cameraPermission: 'denied', cameras: { front: false, back: false } }), real)).toBe(real);
    expect(() => stubPermission()).toThrow(/not available in production/);
  });

  it('does not contain the marker', () => {
    const text = readFileSync(join(__dirname, '..', 'testing-stub', 'fake-camera-environment.ts'), 'utf8');
    expect(text).not.toContain(['FACEBREAK', 'FAKE', 'CAMERA', 'ENV'].join('_'));
  });
});
