import { detectCameraSet } from './camera-devices';

jest.mock('react-native-vision-camera', () => ({
  VisionCamera: { createDeviceFactory: jest.fn(() => Promise.resolve({ cameraDevices: [{ position: 'front' }, { position: 'back' }] })) },
}));

const factory = (...positions: string[]) => () => Promise.resolve({ cameraDevices: positions.map((position) => ({ position })) });

describe('detectCameraSet', () => {
  it('maps device positions to a camera set', async () => {
    await expect(detectCameraSet(factory('front', 'back'))).resolves.toEqual({ front: true, back: true });
    await expect(detectCameraSet(factory('back'))).resolves.toEqual({ front: false, back: true });
    await expect(detectCameraSet(factory())).resolves.toEqual({ front: false, back: false });
  });

  it('counts an external camera as back (A-15)', async () => {
    await expect(detectCameraSet(factory('front', 'external'))).resolves.toEqual({ front: true, back: true });
  });

  it('uses VisionCamera by default', async () => {
    await expect(detectCameraSet()).resolves.toEqual({ front: true, back: true });
  });
});
