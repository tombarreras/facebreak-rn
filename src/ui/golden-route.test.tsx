import { render, screen } from '@testing-library/react-native';

import { GoldenScreen } from '../../app/golden';
import { createDeviceGoldenDeps, runGolden } from '../testing/golden-runner';

jest.mock('../testing/golden-runner', () => ({
  createDeviceGoldenDeps: jest.fn(() => Promise.resolve({})),
  runGolden: jest.fn(
    (_options: unknown, deps: { onProgress?: (d: number, t: number) => void }) => {
      deps.onProgress?.(2, 2);
      return Promise.resolve({ error: null });
    },
  ),
}));
jest.mock('../adapters/launch-args', () => ({ readLaunchConfig: () => ({ mode: 'golden', frameSource: { kind: 'camera' }, golden: { level: 'model' } }) }));

const mockRun = jest.mocked(runGolden);
const mockDeps = jest.mocked(createDeviceGoldenDeps);

describe('app/golden.tsx', () => {
  beforeEach(() => {
    mockRun.mockClear();
    mockDeps.mockClear();
  });

  it.each(['test', 'development'] as const)('renders golden-runner and runs it in %s', async (variant) => {
    await render(<GoldenScreen variant={variant} />);
    expect(screen.getByTestId('golden-runner')).toBeTruthy();
    expect(await screen.findByTestId('golden-done')).toHaveTextContent('ok');
    expect(screen.getByTestId('golden-progress')).toHaveTextContent('2/2');
    expect(mockRun).toHaveBeenCalledWith(expect.objectContaining({ level: 'model', appVariant: variant }), expect.anything());
  });

  it('shows error: <message> when the run reports an error', async () => {
    mockRun.mockResolvedValueOnce({ error: 'model JawModel5 failed to load' } as never);
    await render(<GoldenScreen variant="test" />);
    expect(await screen.findByTestId('golden-done')).toHaveTextContent('error: model JawModel5 failed to load');
  });

  it('shows nothing runnable in production', async () => {
    await render(<GoldenScreen variant="production" />);
    expect(screen.queryByTestId('golden-runner')).toBeNull();
    expect(screen.queryByTestId('golden-done')).toBeNull();
    expect(mockRun).not.toHaveBeenCalled();
    expect(mockDeps).not.toHaveBeenCalled();
  });
});
