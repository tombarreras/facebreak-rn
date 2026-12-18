// The root layout (004 tasks T080, T083; FR-022, US5 AC3): the cold-start sweep runs once, before
// any route renders, and a failing sweep never stops the app.
import { render } from '@testing-library/react-native';

import RootLayout from '../../app/_layout';
import { sweepStillCache } from '../adapters/still/still-files';
import { resetColdStartSweep, sweepOnColdStart } from './cold-start';

const order: string[] = [];

jest.mock('../adapters/still/still-files', () => ({ sweepStillCache: jest.fn(() => order.push('sweep')) }));
jest.mock('expo-router', () => ({
  Stack: () => {
    order.push('stack');
    return null;
  },
}));

const sweep = jest.mocked(sweepStillCache);

beforeEach(() => {
  resetColdStartSweep();
  order.length = 0;
  sweep.mockClear();
});

describe('cold-start sweep', () => {
  it('sweeps once per process', () => {
    const fn = jest.fn();
    sweepOnColdStart(fn);
    sweepOnColdStart(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('a throwing sweep is ignored', () => {
    expect(() =>
      sweepOnColdStart(() => {
        throw new Error('disk');
      }),
    ).not.toThrow();
  });
});

describe('app/_layout.tsx', () => {
  it('sweeps the still and picker caches once, before the routes render', async () => {
    const view = await render(<RootLayout />);
    await view.rerender(<RootLayout />);
    expect(sweep).toHaveBeenCalledTimes(1);
    expect(order[0]).toBe('sweep');
    expect(order).toContain('stack');
  });

  it('renders even when the sweep throws', async () => {
    sweep.mockImplementationOnce(() => {
      throw new Error('disk');
    });
    await render(<RootLayout />);
    expect(order).toContain('stack');
  });
});
