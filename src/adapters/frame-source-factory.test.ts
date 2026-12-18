import { FakeFrameSource } from '../testing/fake-frame-source';
import { CameraFrameSource } from './camera/camera-frame-source';
import { createFrameSource } from './frame-source-factory';

jest.mock('../testing/fake-frame-source', () => ({
  FakeFrameSource: jest.fn().mockImplementation((options: { fixtureId: string }) => ({ id: options.fixtureId, kind: 'fake' })),
}));
jest.mock('./camera/camera-frame-source', () => ({
  CameraFrameSource: jest.fn().mockImplementation(() => ({ id: 'camera', kind: 'camera' })),
}));

const FakeMock = FakeFrameSource as unknown as jest.Mock;
const CameraMock = CameraFrameSource as unknown as jest.Mock;

describe('createFrameSource', () => {
  beforeEach(() => {
    FakeMock.mockClear();
    CameraMock.mockClear();
  });

  it('throws for the fake source in production before any fake code runs (FR-006)', () => {
    expect(() => createFrameSource({ kind: 'fake', fixtureId: 'synthetic/gradient' }, 'production')).toThrow(/production/);
    expect(FakeMock).not.toHaveBeenCalled();
  });

  it.each(['test', 'development'] as const)('returns a FakeFrameSource for fake in %s', (variant) => {
    const source = createFrameSource({ kind: 'fake', fixtureId: 'synthetic/gradient', fps: 2, loop: false }, variant);
    expect(FakeMock).toHaveBeenCalledWith({ fixtureId: 'synthetic/gradient', fps: 2, loop: false });
    expect(source.id).toBe('synthetic/gradient');
  });

  it('passes the lens to the source (002 T079)', () => {
    createFrameSource({ kind: 'fake', fixtureId: 'synthetic/gradient' }, 'test', 'front');
    expect(FakeMock).toHaveBeenCalledWith({ fixtureId: 'synthetic/gradient', lens: 'front' });
    createFrameSource({ kind: 'camera', fps: 15 }, 'production', 'back');
    expect(CameraMock).toHaveBeenCalledWith({ fps: 15, lens: 'back' });
  });

  it.each(['test', 'production'] as const)('returns a CameraFrameSource for camera in %s', (variant) => {
    const source = createFrameSource({ kind: 'camera' }, variant);
    expect(CameraMock).toHaveBeenCalledTimes(1);
    expect(source.id).toBe('camera');
    expect(FakeMock).not.toHaveBeenCalled();
  });
});
