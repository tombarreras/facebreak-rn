// The number dialog (007 contracts/settings-ui.md § Dialogs; tasks T027, T038).
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, BackHandler } from 'react-native';

import { NumberDialog } from './NumberDialog';
import { SettingsScreen } from './SettingsScreen';
import { settingsFixture } from './test-support/settings-fixture';

const noop = () => undefined;

async function renderScreen(separator = '.', stored: Record<string, string> = {}, announce?: (text: string) => void) {
  const fixture = settingsFixture(stored);
  await render(
    <SettingsScreen
      settings={fixture.settings}
      messages={EN}
      decimalSeparator={separator}
      onBack={noop}
      onOpenPrivacy={noop}
      onOpenLicenses={noop}
      onOpenAbout={noop}
      {...(announce ? { announce } : {})}
    />,
  );
  return fixture;
}

describe('NumberDialog: accept (US1, US2 AC2)', () => {
  it('starts with the current value in the locale format, decimal-pad for the width', async () => {
    await renderScreen(',', { 'settings.boxLineWidth': '7.5' });
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    const input = screen.getByTestId('settings-number-input');
    expect(input.props.value).toBe('7,5');
    expect(input.props.keyboardType).toBe('decimal-pad');
  });

  it('OK with "10" saves 10 and closes', async () => {
    const { settings, store } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), '10');
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(settings.values().boxLineWidth).toBe(10);
    expect(store.writes).toEqual([{ key: 'settings.boxLineWidth', value: '10' }]);
    expect(screen.getByTestId('settings-box-line-width-value')).toHaveTextContent('10');
  });

  it('"7,5" with a comma separator saves 7.5', async () => {
    const { settings } = await renderScreen(',');
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), '7,5');
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(settings.values().boxLineWidth).toBe(7.5);
    expect(screen.getByTestId('settings-box-line-width-value')).toHaveTextContent('7,5');
  });

  it('Cancel discards the text (A-27)', async () => {
    const { settings, store } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), '12');
    await fireEvent.press(screen.getByTestId('settings-number-cancel'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(settings.values().boxLineWidth).toBe(5);
    expect(store.writes).toEqual([]);
  });

  it('confirming the same number writes nothing (A-10)', async () => {
    const { store } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(store.writes).toEqual([]);
  });

  it('the system back cancels', async () => {
    const onCancel = jest.fn();
    const listeners: (() => boolean)[] = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      listeners.push(handler as () => boolean);
      return { remove: jest.fn() };
    });
    await render(<NumberDialog name="boxLineWidth" title="t" value={5} decimalSeparator="." messages={EN} onSave={jest.fn()} onCancel={onCancel} />);
    expect(listeners.at(-1)?.()).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

describe('NumberDialog: refusals (US2, FR-017; tasks T038)', () => {
  it.each(['abc', '', '0', '50', '7.55'])('box line width %j: error shown, announced once, dialog open, 5 kept', async (text) => {
    const announce = jest.fn();
    const { settings, store } = await renderScreen('.', {}, announce);
    await fireEvent.press(screen.getByTestId('settings-box-line-width'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), text);
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(screen.getByTestId('settings-dialog')).toBeTruthy();
    expect(screen.getByTestId('settings-number-error')).toHaveTextContent('Enter a number from 1 to 20, with at most one decimal place.');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Enter a number from 1 to 20, with at most one decimal place.');
    // The explicit announce() is the only announcement: the error text is not a live region, which would repeat it.
    expect(screen.getByTestId('settings-number-error').props.accessibilityLiveRegion).toBe('none');
    expect(settings.values().boxLineWidth).toBe(5);
    expect(store.writes).toEqual([]);
    // Back on the list, the row still says 5.
    await fireEvent.press(screen.getByTestId('settings-number-cancel'));
    expect(screen.getByTestId('settings-box-line-width-value')).toHaveTextContent('5');
  });

  it.each(['2.5', '31'])('analysis time %j: the analysis-time message; number-pad', async (text) => {
    const announce = jest.fn();
    const { settings } = await renderScreen('.', {}, announce);
    await fireEvent.press(screen.getByTestId('settings-analysis-time'));
    expect(screen.getByTestId('settings-number-input').props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), text);
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(screen.getByTestId('settings-number-error')).toHaveTextContent('Enter a whole number of seconds from 1 to 30.');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(settings.values().analysisTime).toBe(5);
  });

  it('a new entry after a refusal clears the error, and a valid one saves', async () => {
    const { settings } = await renderScreen('.', {}, jest.fn());
    await fireEvent.press(screen.getByTestId('settings-analysis-time'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), '2.5');
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), '10');
    expect(screen.queryByTestId('settings-number-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(settings.values().analysisTime).toBe(10);
    expect(screen.getByTestId('settings-analysis-time-value')).toHaveTextContent('10 seconds');
  });

  it("announces through 002's helper by default (polite, queued)", async () => {
    const spy = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    await render(<NumberDialog name="boxLineWidth" title="t" value={5} decimalSeparator="." messages={EN} onSave={jest.fn()} onCancel={jest.fn()} />);
    await fireEvent.changeText(screen.getByTestId('settings-number-input'), 'abc');
    await fireEvent.press(screen.getByTestId('settings-number-ok'));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith('Enter a number from 1 to 20, with at most one decimal place.', { queue: true });
    spy.mockRestore();
  });
});
