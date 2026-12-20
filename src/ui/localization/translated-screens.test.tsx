// 008 US3 AC2-AC3 (tasks T071): the Privacy, About, Licenses and Premium screens (with Restore
// Purchases) render the active locale's catalogue text, never the English value of a key that locale
// translates; a key marked `fallback` renders English, never the key or an empty string.
import type { EntitlementCachePort, EntitlementRecord, LicenceList, MessageKey, Messages } from '@facebreak/core';
import { EN, MESSAGE_KEYS, messagesFor, parseFakeStoreScript, PremiumController } from '@facebreak/core';
import { act, render } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';

import { createStoreSetup } from '../../testing/fake-store';
import { PremiumRoute } from '../premium/PremiumRoute';
import { AboutScreen } from '../settings/AboutScreen';
import { LicensesScreen } from '../settings/LicensesScreen';
import { PrivacyScreen } from '../settings/PrivacyScreen';

const CONFIG = { policyUrl: 'https://example.org/privacy/', contactEmail: 'someone@example.com' };
const LIST: LicenceList = {
  version: 1,
  platform: 'js-only',
  generatedFrom: ['package-lock.json'],
  entries: [{ id: 'npm:react-native@0.88.1', source: 'npm', name: 'react-native', version: '0.88.1', licence: 'MIT', text: 'MIT License', url: 'https://reactnative.dev' }],
};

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

/** Every string rendered as text or as an accessibility label. */
function renderedStrings(json: ReactTestRendererJSON | ReactTestRendererJSON[] | null): string[] {
  const out: string[] = [];
  const walk = (node: ReactTestRendererJSON | string | null): void => {
    if (node === null) return;
    if (typeof node === 'string') {
      out.push(node);
      return;
    }
    for (const prop of ['accessibilityLabel', 'accessibilityHint']) {
      const value = (node.props as Record<string, unknown>)[prop];
      if (typeof value === 'string') out.push(value);
    }
    const textChildren = (node.children ?? []).filter((c): c is string => typeof c === 'string');
    if (node.type === 'Text' && textChildren.length > 1) out.push(textChildren.join(''));
    for (const child of node.children ?? []) walk(child);
  };
  for (const node of Array.isArray(json) ? json : [json]) walk(node);
  return out;
}

async function settle(ms = 60) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

async function renderScreens(messages: Messages, tag: string): Promise<string[]> {
  const strings: string[] = [];
  const noop = jest.fn();
  let view = await render(<PrivacyScreen messages={messages} config={CONFIG} tag={tag} onBack={noop} openUrl={jest.fn(() => Promise.resolve(true))} />);
  strings.push(...renderedStrings(view.toJSON()));
  await view.unmount();
  view = await render(<AboutScreen messages={messages} version="1.0.0" build="55" onBack={noop} onOpenPrivacy={noop} onOpenLicenses={noop} />);
  strings.push(...renderedStrings(view.toJSON()));
  await view.unmount();
  view = await render(<LicensesScreen list={LIST} messages={messages} onBack={noop} onOpen={noop} />);
  strings.push(...renderedStrings(view.toJSON()));
  await view.unmount();
  // Premium with Restore Purchases: the fake store's default free state shows Purchase and Restore.
  const setup = createStoreSetup({ store: { script: parseFakeStoreScript({}) }, variant: 'test' }, () => {
    throw new Error('no real store in tests');
  }, new MemoryCache());
  const premium = new PremiumController({
    store: setup.store,
    cache: setup.cache,
    clock: { now: () => Date.now(), setTimer: () => () => undefined },
    sessionId: 's1',
    expected: { productId: 'premium', packageName: setup.packageName },
  });
  premium.start();
  await settle();
  view = await render(<PremiumRoute env={{ premium, selection: { premiumGranted: jest.fn((id: string) => id) }, messages }} focused onBack={noop} />);
  await settle();
  expect(view.getByTestId('premium-restore')).toBeTruthy();
  strings.push(...renderedStrings(view.toJSON()));
  await view.unmount();
  return strings;
}

/** Keys whose English value has words and no placeholders (so the rendered text equals it exactly). */
const PLAIN_KEYS = MESSAGE_KEYS.filter((k) => /\p{L}{3,}/u.test(EN(k)) && !EN(k).includes('{'));

describe('translated screens (008 US3 AC2)', () => {
  it('under de, no rendered string is the English value of a key that de translates', async () => {
    const de = messagesFor('de');
    const strings = await renderScreens(de, 'de');
    const translated = PLAIN_KEYS.filter((k) => de(k) !== EN(k));
    // A whole string, or a sentence-length English value inside a longer string.
    const leaked = translated.filter((k) => strings.some((s) => s.trim() === EN(k).trim() || (EN(k).length >= 16 && EN(k).includes(' ') && s.includes(EN(k)))));
    expect(leaked).toEqual([]);
    // The screens' own keys are translated in de (the catalogue is complete, SC-002).
    const screenKeys: MessageKey[] = [
      'privacy.title',
      'privacy.onDevice.heading',
      'privacy.translationNote',
      'privacy.viewOnline',
      'settings.about.title',
      'settings.licenses.title',
      'licenses.credits',
      'licenses.components',
      'premium.title',
      'premium.restore',
      'premium.purchase',
      'premium.description.free',
      'common.back',
    ];
    const untranslated = screenKeys.filter((k) => de(k) === EN(k) && k !== 'premium.title');
    expect(untranslated).toEqual([]);
    expect(screenKeys.filter((k) => !strings.some((s) => s.includes(de(k))))).toEqual([]);
  });
});

describe('fallback-marked keys (008 US3 AC3)', () => {
  it('under sw with privacy.title marked fallback, English renders, never the key or an empty string', async () => {
    const sw = messagesFor('sw');
    const table = Object.fromEntries(MESSAGE_KEYS.filter((k) => k !== 'privacy.title').map((k) => [k, sw(k)]));
    const messages = messagesFor('sw', { table });
    expect(messages('privacy.title')).toBe(EN('privacy.title'));
    const view = await render(<PrivacyScreen messages={messages} config={CONFIG} onBack={jest.fn()} openUrl={jest.fn(() => Promise.resolve(true))} />);
    const strings = renderedStrings(view.toJSON());
    expect(strings).toContain(EN('privacy.title'));
    expect(strings).not.toContain('privacy.title');
    expect(strings.every((s) => s.trim().length > 0)).toBe(true);
  });
});
