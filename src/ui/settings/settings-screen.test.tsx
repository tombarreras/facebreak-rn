// The Settings screen (007 contracts/settings-ui.md § Layout; tasks T025, T039, T050, T065, T078,
// T091, T104, T114, T115).
import type { Messages } from '@facebreak/core';
import { EN, messagesFor } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { SettingsScreen } from './SettingsScreen';
import { settingsFixture, statusSource } from './test-support/settings-fixture';

function callbacks() {
  return { onBack: jest.fn(), onOpenPrivacy: jest.fn(), onOpenLicenses: jest.fn(), onOpenAbout: jest.fn(), onOpenPremium: jest.fn() };
}

async function renderScreen(options: { stored?: Record<string, string>; messages?: Messages; premium?: ReturnType<typeof statusSource> | null } = {}) {
  const fixture = settingsFixture(options.stored ?? {});
  const cb = callbacks();
  const premium = options.premium === undefined ? statusSource('free') : options.premium;
  await render(
    <SettingsScreen
      settings={fixture.settings}
      messages={options.messages ?? EN}
      decimalSeparator="."
      {...cb}
      {...(premium ? { premiumStatus: premium } : {})}
    />,
  );
  return { ...fixture, cb, premium };
}

/** Headers and row IDs in render order. */
function layout(): string[] {
  const ids = screen.queryAllByTestId(/^settings-(group-|box|font|performance|analysis|premium|in-app|privacy|licenses|about)/).map((n) => n.props.testID as string);
  return [...new Set(ids.filter((id) => !id.endsWith('-value')))];
}

const LAYOUT = [
  'settings-group-display',
  'settings-box-line-width',
  'settings-box-color',
  'settings-font-color',
  'settings-font-size',
  'settings-group-detection',
  'settings-performance-mode',
  'settings-group-prediction',
  'settings-analysis-time',
  'settings-group-premium',
  'settings-premium-status',
  'settings-group-privacy',
  'settings-in-app-review',
  'settings-privacy',
  'settings-group-about',
  'settings-licenses',
  'settings-about',
];

describe('SettingsScreen: Display group (US1; T025)', () => {
  it('shows the four Display rows with the US1 AC1 defaults', async () => {
    await renderScreen();
    expect(screen.getByTestId('settings-box-line-width-value')).toHaveTextContent('5');
    expect(screen.getByTestId('settings-box-color-value')).toHaveTextContent('Green');
    expect(screen.getByTestId('settings-font-color-value')).toHaveTextContent('White');
    expect(screen.getByTestId('settings-font-size-value')).toHaveTextContent('Medium');
  });

  it('each row is a button with a label and its value announced (FR-018); headers are headers', async () => {
    await renderScreen();
    const row = screen.getByTestId('settings-box-color');
    expect(row.props.accessibilityRole).toBe('button');
    expect(row.props.accessibilityLabel).toBe('Box color');
    expect(row.props.accessibilityValue).toEqual({ text: 'Green' });
    expect(row.props.accessibilityHint).toBe('Color of the rectangle surrounding the face');
    expect(screen.getByTestId('settings-group-display').props.accessibilityRole).toBe('header');
    expect(screen.getByTestId('settings-group-display')).toHaveTextContent('Display');
  });

  it.each([['en'], ['es']] as const)('has no GDPR, consent, usage data or personalised ads entry in %s (FR-003, SC-007)', async (locale) => {
    await renderScreen({ messages: messagesFor(locale) });
    expect(screen.queryAllByText(/GDPR|consent|usage data|personali[sz]ed ads|Datos de Uso|anuncios/i)).toEqual([]);
    expect(screen.queryAllByLabelText(/GDPR|consent|usage data|personali[sz]ed ads|Datos de Uso|anuncios/i)).toEqual([]);
    expect(screen.queryByTestId('settings-gdpr')).toBeNull();
  });

  it('shows stored values and updates when the controller changes', async () => {
    const { settings } = await renderScreen({ stored: { 'settings.fontSize': 'veryLarge' } });
    expect(screen.getByTestId('settings-font-size-value')).toHaveTextContent('Very Large');
    await act(() => settings.set('fontSize', 'small'));
    expect(screen.getByTestId('settings-font-size-value')).toHaveTextContent('Small');
  });

  it('Back calls onBack (settings-back)', async () => {
    const { cb } = await renderScreen();
    const back = screen.getByTestId('settings-back');
    expect(back.props.accessibilityRole).toBe('button');
    expect(back.props.accessibilityLabel).toBe('Back');
    await fireEvent.press(back);
    expect(cb.onBack).toHaveBeenCalledTimes(1);
  });

  it('shows Spanish labels in es and keeps the stored value (US1 AC4, A-23)', async () => {
    await renderScreen({ stored: { 'settings.boxColor': 'red' }, messages: messagesFor('es') });
    expect(screen.getByTestId('settings-box-color-value')).toHaveTextContent('Rojo');
    expect(screen.getByTestId('settings-group-display')).toHaveTextContent('Pantalla');
  });
});

// 008 US1, FR-033: the group titles and labels come from the ja table.
describe('SettingsScreen in Japanese (008 T040)', () => {
  it('shows the ja group titles and color labels', async () => {
    const ja = messagesFor('ja');
    await renderScreen({ stored: { 'settings.boxColor': 'red' }, messages: ja });
    expect(screen.getByTestId('settings-group-display')).toHaveTextContent(ja('settings.group.display'));
    expect(ja('settings.group.display')).toBe('表示');
    expect(screen.getByTestId('settings-box-color-value')).toHaveTextContent(ja('settings.color.red'));
    expect(ja('settings.color.red')).not.toBe(EN('settings.color.red'));
  });
});

describe('SettingsScreen: Prediction group (US2; T039)', () => {
  it('shows "5 seconds" and opens the number dialog', async () => {
    await renderScreen();
    expect(screen.getByTestId('settings-analysis-time-value')).toHaveTextContent('5 seconds');
    await fireEvent.press(screen.getByTestId('settings-analysis-time'));
    expect(screen.getByTestId('settings-number-input').props.value).toBe('5');
  });
});

describe('SettingsScreen: Face Detection group (US4; T065)', () => {
  it('shows "Fast and accurate" and offers both modes', async () => {
    const { settings } = await renderScreen();
    expect(screen.getByTestId('settings-performance-mode-value')).toHaveTextContent('Fast and accurate');
    await fireEvent.press(screen.getByTestId('settings-performance-mode'));
    expect(screen.getByTestId('settings-option-fast')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-option-accurate'));
    expect(settings.values().performanceMode).toBe('accurate');
    expect(screen.getByTestId('settings-performance-mode-value')).toHaveTextContent('Slow and even more accurate');
  });
});

describe('SettingsScreen: Privacy and About groups (US3, US5, US6; T050, T078, T091)', () => {
  it('Privacy notice, Open source licenses and About FaceBreak open their routes', async () => {
    const { cb } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-privacy'));
    await fireEvent.press(screen.getByTestId('settings-licenses'));
    await fireEvent.press(screen.getByTestId('settings-about'));
    expect(cb.onOpenPrivacy).toHaveBeenCalledTimes(1);
    expect(cb.onOpenLicenses).toHaveBeenCalledTimes(1);
    expect(cb.onOpenAbout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('settings-licenses').props.accessibilityLabel).toBe('Open source licenses');
  });
});

describe('SettingsScreen: Premium Status (US6; T091)', () => {
  it.each([
    ['free', 'You are using the Free version'],
    ['pending', 'Your Premium purchase is pending'],
    ['premium', 'You are using the Premium version'],
  ] as const)('%s shows 006 wording', async (status, text) => {
    await renderScreen({ premium: statusSource(status) });
    expect(screen.getByTestId('settings-premium-status-value')).toHaveTextContent(text);
  });

  it('updates when the controller changes and opens Premium (FR-030)', async () => {
    const { premium, cb } = await renderScreen();
    await act(() => premium?.set('premium'));
    expect(screen.getByTestId('settings-premium-status-value')).toHaveTextContent('You are using the Premium version');
    await fireEvent.press(screen.getByTestId('settings-premium-status'));
    expect(cb.onOpenPremium).toHaveBeenCalledTimes(1);
  });
});

describe('SettingsScreen: In-App review switch (US7; T104)', () => {
  it('is a switch, on by default, and toggles inAppReview (FR-016)', async () => {
    const { settings, store } = await renderScreen();
    const toggle = screen.getByTestId('settings-in-app-review');
    expect(toggle.props.accessibilityRole).toBe('switch');
    expect(toggle.props.value).toBe(true);
    await fireEvent(toggle, 'valueChange', false);
    expect(settings.values().inAppReview).toBe(false);
    expect(store.writes).toEqual([{ key: 'settings.inAppReview', value: 'off' }]);
    expect(screen.getByTestId('settings-in-app-review').props.value).toBe(false);
  });
});

describe('SettingsScreen: the whole layout (FR-002, FR-003, SC-007, SC-008; T114)', () => {
  it.each([['en'], ['es']] as const)('renders exactly the groups and rows of the layout table, in order (%s)', async (locale) => {
    await renderScreen({ messages: messagesFor(locale) });
    expect(layout()).toEqual(LAYOUT);
  });

  it('every setting is one tap from this screen: each row opens its dialog or toggles in place (SC-008)', async () => {
    await renderScreen();
    for (const id of ['settings-box-line-width', 'settings-box-color', 'settings-font-color', 'settings-font-size', 'settings-performance-mode', 'settings-analysis-time']) {
      await fireEvent.press(screen.getByTestId(id));
      expect(screen.getByTestId('settings-dialog')).toBeTruthy();
      const cancel = screen.queryByTestId('settings-dialog-cancel') ?? screen.getByTestId('settings-number-cancel');
      await fireEvent.press(cancel);
    }
  });

  it('without a premium source there is no Premium Status group', async () => {
    await renderScreen({ premium: null });
    expect(layout()).toEqual(LAYOUT.filter((id) => !id.includes('premium')));
  });
});
