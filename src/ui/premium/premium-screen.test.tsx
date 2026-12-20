// The Premium screen, driven through the fake store and the real controller (006 contracts/premium-ui.md
// § Premium screen; tasks T054, T064, T069, T075).
import type { EntitlementCachePort, EntitlementRecord, Messages } from '@facebreak/core';
import { EN, messagesFor, parseFakeStoreScript, PremiumController } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';

import { createStoreSetup } from '../../testing/fake-store';
import { FakeStoreControls } from '../../testing/fake-store-controls';
import type { PremiumRouteEnvironment } from './PremiumRoute';
import { PremiumRoute } from './PremiumRoute';
import { toneStyle } from './PremiumScreen';

class MemoryCache implements EntitlementCachePort {
  value: EntitlementRecord | null = null;
  read(): EntitlementRecord | null {
    return this.value;
  }
  write(record: EntitlementRecord | null): Promise<void> {
    this.value = record;
    return Promise.resolve();
  }
}

const text = (id: string) => {
  const children = screen.getByTestId(id).props.children as unknown;
  return Array.isArray(children) ? children.join('') : String(children);
};
const disabled = (id: string) => (screen.getByTestId(id).props.accessibilityState as { disabled?: boolean } | undefined)?.disabled === true;

async function settle(ms = 60) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function open(args: Record<string, string> = {}, options: { from?: string; start?: boolean; beforeRender?: (store: object) => void; messages?: Messages } = {}) {
  const setup = createStoreSetup({ store: { script: parseFakeStoreScript(args) }, variant: 'test' }, () => {
    throw new Error('no real store in tests');
  }, new MemoryCache());
  if (!setup.controls) throw new Error('expected the fake store');
  const premium = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock: { now: () => Date.now(), setTimer: () => () => undefined },
    sessionId: 's1',
    expected: { productId: 'premium', packageName: setup.packageName },
  });
  if (options.start !== false) premium.start();
  await settle();
  options.beforeRender?.(setup.store);
  const selection = { premiumGranted: jest.fn((id: string) => id) };
  const onBack = jest.fn();
  const env: PremiumRouteEnvironment = { premium, selection, messages: options.messages ?? EN, renderTestControls: () => <FakeStoreControls setup={setup} /> };
  const view = await render(<PremiumRoute env={env} {...(options.from ? { from: options.from } : {})} focused onBack={onBack} />);
  await settle();
  return { premium, controls: setup.controls, selection, onBack, env, view, store: setup.store };
}

/** Holds a store call until release(), then answers it as the fake store would. */
function hold<T>(target: object, method: string): { calls: () => number; release: () => void } {
  const store = target as Record<string, () => Promise<T>>;
  const original = store[method]?.bind(target);
  if (!original) throw new Error(`no ${method}`);
  const waiting: (() => void)[] = [];
  let calls = 0;
  store[method] = () => {
    calls += 1;
    return new Promise<T>((resolve) => waiting.push(() => resolve(original())));
  };
  return { calls: () => calls, release: () => waiting.splice(0).forEach((go) => go()) };
}

async function press(id: string) {
  await fireEvent.press(screen.getByTestId(id));
}

// 008 US1, FR-033: the screen renders the app language's table (English where ja has no value yet).
describe('Premium screen in Japanese (008 T040)', () => {
  it('shows the ja status and purchase label, and the table chain for the rest', async () => {
    const ja = messagesFor('ja');
    await open({}, { messages: ja });
    expect(screen.getByRole('header')).toHaveTextContent(ja('premium.title'));
    expect(screen.getByTestId('premium-entertainment')).toHaveTextContent(ja('framing.entertainment'));
    expect(screen.getByTestId('premium-purchase').props.accessibilityLabel).toBe(ja('premium.purchase'));
    expect(ja('premium.purchase')).toBe('プレミアム購入！');
    expect(screen.getByTestId('premium-status')).toHaveTextContent(ja('premium.status.free'));
  });
});

describe('Premium screen: layout and purchase (006 US2; T054)', () => {
  it('shows the elements in order with the free status, the price and Restore (US2 AC1)', async () => {
    await open();
    const order = ['premium-status', 'premium-description', 'premium-entertainment', 'premium-product', 'premium-price', 'premium-purchase', 'premium-restore', 'premium-back'];
    for (const id of order) expect(screen.getByTestId(id)).toBeTruthy();
    const json = JSON.stringify(screen.toJSON());
    const positions = order.map((id) => json.indexOf(`"testID":"${id}"`));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
    expect(text('premium-status-free')).toBe('You are using the Free version');
    expect(text('premium-description')).toBe(EN('premium.description.free'));
    expect(text('premium-entertainment')).toBe(EN('framing.entertainment'));
    expect(text('premium-price')).toBe('$1.99 (USD)');
    expect(disabled('premium-purchase')).toBe(false);
    expect(screen.queryByTestId('premium-purchase-reason')).toBeNull();
    expect(screen.queryByTestId('premium-message')).toBeNull();
  });

  it('opening the screen queries the store and loads the product (FR-011)', async () => {
    // The spies go in after premium.start() has settled and before the screen renders, so they
    // count only the calls the screen opening makes.
    let query: jest.SpyInstance | undefined;
    let load: jest.SpyInstance | undefined;
    await open({}, {
      beforeRender: (store) => {
        query = jest.spyOn(store as { queryOwned: () => Promise<unknown> }, 'queryOwned');
        load = jest.spyOn(store as { loadProduct: () => Promise<unknown> }, 'loadProduct');
      },
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledTimes(1);
    expect(text('store-queries')).toBe('2');
  });

  it('Purchase: one store call, busy until the answer, then premium with the success message (US2 AC2, AC3)', async () => {
    const { store } = await open({ storeQuery: 'ok', storePurchase: 'success' });
    const purchase = hold(store, 'purchase');
    await press('premium-purchase');
    expect(purchase.calls()).toBe(1);
    expect(disabled('premium-purchase')).toBe(true);
    expect(text('premium-purchase-reason')).toBe(EN('premium.disabled.busy'));
    await press('premium-purchase');
    expect(purchase.calls()).toBe(1);
    purchase.release();
    await settle();
    expect(screen.getByTestId('premium-status-premium')).toBeTruthy();
    expect(screen.getByTestId('premium-message-success')).toBeTruthy();
    expect(text('premium-message-success')).toBe(EN('premium.outcome.success'));
    expect(StyleSheet.flatten(screen.getByTestId('premium-message').props.style as object)).toMatchObject({ backgroundColor: '#DFF3E2' });
    expect(disabled('premium-purchase')).toBe(true);
    expect(text('premium-purchase-reason')).toBe(EN('premium.disabled.premium'));
    expect(screen.queryByTestId('premium-restore')).toBeNull();
    expect(text('store-acks')).toBe('1');
  });

  it('product unavailable: "Unavailable", Purchase disabled with the reason, Restore visible (US2 AC4)', async () => {
    await open({ storeProduct: 'unavailable' });
    expect(text('premium-price')).toBe('Unavailable');
    expect(disabled('premium-purchase')).toBe(true);
    expect(text('premium-purchase-reason')).toBe(EN('premium.disabled.unavailable'));
    expect(screen.getByTestId('premium-restore')).toBeTruthy();
  });

  it('a very long price wraps without truncation', async () => {
    await open({ storePrice: '1.234.567.890.123,45 كرونة,SEK' });
    expect(text('premium-price')).toBe('1.234.567.890.123,45 كرونة (SEK)');
    const price = screen.getByTestId('premium-price');
    expect(price.props.numberOfLines).toBeUndefined();
    expect(price.props.ellipsizeMode).toBeUndefined();
  });

  it('the message is a polite live region on Android and announced once on iOS (FR-035)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const os = Platform.OS;
    try {
      Platform.OS = 'ios';
      await open({ storePurchase: 'canceled' });
      await press('premium-purchase');
      await settle();
      expect(screen.getByTestId('premium-message').props.accessibilityLiveRegion).toBe('polite');
      const canceled = () => announce.mock.calls.filter(([said]) => said === EN('premium.outcome.canceled'));
      expect(canceled()).toHaveLength(1);
      await settle();
      expect(canceled()).toHaveLength(1);
    } finally {
      Platform.OS = os;
      announce.mockRestore();
    }
  });

  it('Back calls onBack', async () => {
    const { onBack } = await open();
    await press('premium-back');
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('shows "checking" with no cache and no answer yet', async () => {
    await open({ storeQuery: 'delay:5000,ok' });
    expect(screen.getByTestId('premium-status-checking')).toBeTruthy();
  });
});

describe('Premium route: visit (006 FR-028; T055)', () => {
  it('focus opens the screen with the requested classifier; closing after a purchase selects it', async () => {
    const { premium, selection, view } = await open({ storePurchase: 'success' }, { from: 'character-flaws' });
    expect(premium.state.screenOpen).toBe(true);
    await press('premium-purchase');
    await settle();
    await view.unmount();
    expect(premium.state.screenOpen).toBe(false);
    expect(selection.premiumGranted).toHaveBeenCalledWith('character-flaws');
  });

  it('closing without premium selects nothing', async () => {
    const { premium, selection, view } = await open({}, { from: 'ancestry' });
    await view.unmount();
    expect(premium.state.screenOpen).toBe(false);
    expect(selection.premiumGranted).not.toHaveBeenCalled();
  });

  it('a blur closes the screen; focus opens it again', async () => {
    const { premium, env, view } = await open();
    await view.rerender(<PremiumRoute env={env} focused={false} onBack={jest.fn()} />);
    expect(premium.state.screenOpen).toBe(false);
    await view.rerender(<PremiumRoute env={env} focused onBack={jest.fn()} />);
    expect(premium.state.screenOpen).toBe(true);
  });
});

describe('Premium screen: outcomes (006 US4; T064)', () => {
  it.each([
    ['canceled', 'premium.outcome.canceled', '#ECECEC'],
    ['declined', 'premium.outcome.declined', '#FBE0E0'],
    ['error', 'premium.outcome.error', '#FBE0E0'],
    ['unavailable', 'premium.outcome.unavailable', '#FBE0E0'],
  ] as const)('%s: its message and style, status free, Purchase enabled again', async (outcome, key, color) => {
    await open({ storePurchase: outcome });
    await press('premium-purchase');
    await settle();
    expect(screen.getByTestId(`premium-message-${outcome}`)).toBeTruthy();
    expect(text(`premium-message-${outcome}`)).toBe(EN(key));
    expect(StyleSheet.flatten(screen.getByTestId('premium-message').props.style as object)).toMatchObject({ backgroundColor: color });
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
    expect(disabled('premium-purchase')).toBe(false);
  });

  it('already-owned: premium and the already-owned message (AC4, A-20)', async () => {
    await open({ storePurchase: 'already-owned' });
    await press('premium-purchase');
    await settle(150);
    expect(screen.getByTestId('premium-status-premium')).toBeTruthy();
    expect(screen.getByTestId('premium-message-already-owned')).toBeTruthy();
  });

  it('unverified: free, the unverified message and no acknowledgement (AC5, FR-017)', async () => {
    await open({ storePurchase: 'unverified' });
    await press('premium-purchase');
    await settle();
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
    expect(screen.getByTestId('premium-message-unverified')).toBeTruthy();
    expect(text('store-acks')).toBe('0');
  });

  it('no rendered text is a digit-only code; each message replaces the previous one and clears on the next action', async () => {
    const { store } = await open({ storePurchase: 'declined,error,canceled' });
    await press('premium-purchase');
    await settle();
    expect(screen.getByTestId('premium-message-declined')).toBeTruthy();
    const purchase = hold(store, 'purchase');
    await press('premium-purchase');
    expect(screen.queryByTestId('premium-message')).toBeNull();
    purchase.release();
    await settle();
    expect(screen.queryByTestId('premium-message-declined')).toBeNull();
    expect(screen.getByTestId('premium-message-error')).toBeTruthy();
    // Every text outside the test-only diagnostics: no bare numeric code (FR-016).
    const texts: string[] = [];
    const walk = (node: unknown, diagnostics: boolean) => {
      if (typeof node === 'string') {
        if (!diagnostics) texts.push(node);
        return;
      }
      if (!node || typeof node !== 'object') return;
      const n = node as { props?: { testID?: string }; children?: unknown[] | null };
      const id = n.props?.testID ?? '';
      const inDiagnostics = diagnostics || id.startsWith('store-') || id === 'entitlement-cache';
      for (const child of n.children ?? []) walk(child, inDiagnostics);
    };
    walk(screen.toJSON(), false);
    expect(texts.length).toBeGreaterThan(5);
    for (const t of texts) expect(t).not.toMatch(/^\s*-?\d+\s*$/);
  });

  it('the message clears on close', async () => {
    const { premium, view } = await open({ storePurchase: 'canceled' });
    await press('premium-purchase');
    await settle();
    expect(premium.state.message).not.toBeNull();
    await view.unmount();
    expect(premium.state.message).toBeNull();
  });

  it('tones map to success, neutral and error styling', () => {
    expect(toneStyle('celebratory')).toBe('success');
    expect(toneStyle('success')).toBe('success');
    expect(toneStyle('neutral')).toBe('neutral');
    expect(toneStyle('info')).toBe('neutral');
    expect(toneStyle('error')).toBe('error');
  });
});

describe('Premium screen: pending (006 US5; T069)', () => {
  it('pending: status, message, Purchase disabled with the pending reason, premium still locked (AC1, FR-005)', async () => {
    const { premium } = await open({ storePurchase: 'pending' });
    await press('premium-purchase');
    await settle();
    expect(screen.getByTestId('premium-status-pending')).toBeTruthy();
    expect(screen.getByTestId('premium-message-pending')).toBeTruthy();
    expect(disabled('premium-purchase')).toBe(true);
    expect(text('premium-purchase-reason')).toBe(EN('premium.disabled.pending'));
    expect(premium.get()).toBe('pending');
  });

  it('fake-store-pending-completes → premium with one acknowledgement (AC2)', async () => {
    await open({ storePurchase: 'pending' });
    await press('premium-purchase');
    await settle();
    await press('fake-store-pending-completes');
    await settle();
    expect(screen.getByTestId('premium-status-premium')).toBeTruthy();
    expect(text('store-acks')).toBe('1');
  });

  it('fake-store-pending-declined with the screen open → the pending-failed message and free (AC4)', async () => {
    await open({ storePurchase: 'pending' });
    await press('premium-purchase');
    await settle();
    await press('fake-store-pending-declined');
    await settle();
    expect(screen.getByTestId('premium-message-pending-failed')).toBeTruthy();
    expect(text('premium-message-pending-failed')).toBe(EN('premium.pending.failed'));
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
  });
});

describe('Premium screen: Restore Purchases (006 US6; T075)', () => {
  it('found → the restored message and premium (AC1)', async () => {
    await open({ storeOwned: 'owned', storeQuery: 'fail', storeRestore: 'found' });
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
    await press('premium-restore');
    await settle();
    expect(screen.getByTestId('premium-message-restore-found')).toBeTruthy();
    expect(screen.getByTestId('premium-status-premium')).toBeTruthy();
    expect(screen.queryByTestId('premium-restore')).toBeNull();
  });

  it('none → the none message, status unchanged (AC2)', async () => {
    await open({ storeRestore: 'none' });
    await press('premium-restore');
    await settle();
    expect(screen.getByTestId('premium-message-restore-none')).toBeTruthy();
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
  });

  it('error → the unreachable message, status unchanged (AC3)', async () => {
    await open({ storeRestore: 'error' });
    await press('premium-restore');
    await settle();
    expect(screen.getByTestId('premium-message-restore-unreachable')).toBeTruthy();
    expect(screen.getByTestId('premium-status-free')).toBeTruthy();
  });

  it('a second tap while restoring starts nothing; Restore and Purchase are disabled (AC4)', async () => {
    const { store } = await open({ storeRestore: 'found', storeOwned: 'owned', storeQuery: 'fail' });
    const restore = hold(store, 'restore');
    await press('premium-restore');
    expect(disabled('premium-restore')).toBe(true);
    expect(disabled('premium-purchase')).toBe(true);
    await press('premium-restore');
    expect(restore.calls()).toBe(1);
    restore.release();
    await settle();
    expect(screen.getByTestId('premium-message-restore-found')).toBeTruthy();
  });
});
