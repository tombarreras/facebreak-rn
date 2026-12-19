import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { FakeStoreControls as Controls } from './fake-store';
import { FAKE_STORE_CONTROLS_KIND, FakeStoreControls } from './fake-store-controls';

const text = (id: string) => screen.getByTestId(id).props.children as string;

function controls(): Controls & { fire: () => void } {
  const listeners = new Set<() => void>();
  let acks = 0;
  return {
    pendingCompletes: jest.fn(),
    pendingDeclined: jest.fn(),
    revoke: jest.fn(),
    online: jest.fn(),
    reset: jest.fn(),
    counters: () => ({ acks, queries: 3 }),
    cacheStatus: () => 'premium',
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    fire() {
      acks += 1;
      for (const listener of listeners) listener();
    },
  };
}

describe('FakeStoreControls (contracts/test-launch.md § Hidden controls, § Diagnostics text)', () => {
  it('renders the five hidden buttons, each firing its control', async () => {
    const c = controls();
    await render(<FakeStoreControls setup={{ kind: 'fake', controls: c }} />);
    await fireEvent.press(screen.getByTestId('fake-store-pending-completes'));
    await fireEvent.press(screen.getByTestId('fake-store-pending-declined'));
    await fireEvent.press(screen.getByTestId('fake-store-revoke'));
    await fireEvent.press(screen.getByTestId('fake-store-online'));
    await fireEvent.press(screen.getByTestId('fake-store-reset'));
    expect(c.pendingCompletes).toHaveBeenCalledTimes(1);
    expect(c.pendingDeclined).toHaveBeenCalledTimes(1);
    expect(c.revoke).toHaveBeenCalledTimes(1);
    expect(c.online).toHaveBeenCalledTimes(1);
    expect(c.reset).toHaveBeenCalledTimes(1);
  });

  it('shows store-kind, store-acks, store-queries and entitlement-cache, updating on change', async () => {
    const c = controls();
    await render(<FakeStoreControls setup={{ kind: 'fake', controls: c }} />);
    expect(text('store-kind')).toBe('fake');
    expect(text('store-acks')).toBe('0');
    expect(text('store-queries')).toBe('3');
    expect(text('entitlement-cache')).toBe('premium');
    await act(() => {
      c.fire();
    });
    expect(text('store-acks')).toBe('1');
  });

  it('shows real and no buttons for the real store', async () => {
    await render(<FakeStoreControls setup={{ kind: 'real', controls: null }} />);
    expect(text('store-kind')).toBe('real');
    expect(screen.queryByTestId('fake-store-reset')).toBeNull();
  });

  it('carries the release-guard marker', () => {
    expect(FAKE_STORE_CONTROLS_KIND).toBe('FACEBREAK_FAKE_STORE_CONTROLS');
    expect(readFileSync(join(__dirname, 'fake-store-controls.tsx'), 'utf8')).toContain("'FACEBREAK_FAKE_STORE_CONTROLS'");
  });
});
