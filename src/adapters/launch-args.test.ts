import { LaunchArgumentsError, parseLaunchArgs, readLaunchConfig } from './launch-args';

const mockValue = jest.fn((): Record<string, unknown> => ({}));
jest.mock('react-native-launch-arguments', () => ({ LaunchArguments: { value: () => mockValue() } }));
const mockedValue = mockValue;

describe('parseLaunchArgs', () => {
  it('uses the contract defaults: mode app, the camera, fps 5', () => {
    expect(parseLaunchArgs({}, 'test')).toEqual({ mode: 'app', frameSource: { kind: 'camera', fps: 5 } });
  });

  it('parses the fake source with its fixture, loop and fps', () => {
    expect(
      parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/sequence-3', loop: 'false', fps: '2' }, 'test'),
    ).toEqual({ mode: 'app', frameSource: { kind: 'fake', fixtureId: 'synthetic/sequence-3', loop: false, fps: 2 } });
  });

  it('accepts booleans and numbers as the native module may parse them', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/gradient', loop: true, fps: 10 }, 'development')).toEqual({
      mode: 'app',
      frameSource: { kind: 'fake', fixtureId: 'synthetic/gradient', loop: true, fps: 10 },
    });
  });

  it('defaults loop to true for the fake source', () => {
    expect(parseLaunchArgs({ frameSource: 'fake', fixture: 'synthetic/gradient' }, 'test').frameSource).toMatchObject({ loop: true });
  });

  it('parses golden mode with its level and model list', () => {
    expect(parseLaunchArgs({ mode: 'golden', goldenLevel: 'model', goldenModels: 'JawModel5, AgeModel5' }, 'test')).toEqual({
      mode: 'golden',
      frameSource: { kind: 'camera', fps: 5 },
      golden: { level: 'model', models: ['JawModel5', 'AgeModel5'] },
    });
    expect(parseLaunchArgs({ mode: 'golden' }, 'test').golden).toEqual({ level: 'all' });
  });

  it.each([
    [{ mode: 'debug' }, 'mode'],
    [{ frameSource: 'screen' }, 'frameSource'],
    [{ frameSource: 'fake' }, 'fixture'],
    [{ frameSource: 'fake', fixture: 'x', fps: '0' }, 'fps'],
    [{ frameSource: 'fake', fixture: 'x', loop: 'maybe' }, 'loop'],
    [{ mode: 'golden', goldenLevel: 'everything' }, 'goldenLevel'],
    [{ fixture: { nested: true } }, 'fixture'],
  ])('rejects %j with a typed error naming %s', (raw, argument) => {
    expect(() => parseLaunchArgs(raw, 'test')).toThrow(LaunchArgumentsError);
    try {
      parseLaunchArgs(raw, 'test');
    } catch (error) {
      expect((error as LaunchArgumentsError).argument).toBe(argument);
    }
  });

  it('ignores every argument in production', () => {
    expect(parseLaunchArgs({ mode: 'golden', frameSource: 'fake', fixture: 'synthetic/gradient' }, 'production')).toEqual({
      mode: 'app',
      frameSource: { kind: 'camera' },
    });
    expect(parseLaunchArgs({ mode: 'nonsense' }, 'production')).toEqual({ mode: 'app', frameSource: { kind: 'camera' } });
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
    expect(readLaunchConfig('production')).toEqual({ mode: 'app', frameSource: { kind: 'camera' } });
    expect(mockedValue).not.toHaveBeenCalled();
  });

  it('treats a missing native module as no arguments', () => {
    mockedValue.mockImplementation(() => {
      throw new Error('not linked');
    });
    expect(readLaunchConfig('test')).toEqual({ mode: 'app', frameSource: { kind: 'camera', fps: 5 } });
  });
});
