// The choice dialog (007 contracts/settings-ui.md § Dialogs; tasks T026).
import { EN, messagesFor } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

import { ChoiceDialog } from './ChoiceDialog';
import { SettingsScreen } from './SettingsScreen';
import { settingsFixture } from './test-support/settings-fixture';

const noop = () => undefined;

async function renderScreen(stored: Record<string, string> = {}, locale: 'en' | 'es' = 'en') {
  const fixture = settingsFixture(stored);
  await render(
    <SettingsScreen
      settings={fixture.settings}
      messages={locale === 'en' ? EN : messagesFor(locale)}
      decimalSeparator="."
      onBack={noop}
      onOpenPrivacy={noop}
      onOpenLicenses={noop}
      onOpenAbout={noop}
    />,
  );
  return fixture;
}

describe('ChoiceDialog (A-27)', () => {
  it('lists the colours in the data-model order with the current value selected', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-box-color'));
    expect(screen.getByTestId('settings-dialog')).toBeTruthy();
    const ids = screen.getAllByRole('radio').map((node) => node.props.testID as string);
    expect(ids).toEqual(['red', 'green', 'blue', 'yellow', 'black', 'white', 'darkGray', 'lightGray', 'cyan', 'magenta', 'transparent'].map((k) => `settings-option-${k}`));
    expect(screen.getByTestId('settings-option-green').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('settings-option-red').props.accessibilityState).toMatchObject({ selected: false });
  });

  it('tapping a row saves once and closes (FR-023)', async () => {
    const { store, settings } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-box-color'));
    await fireEvent.press(screen.getByTestId('settings-option-red'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(settings.values().boxColor).toBe('red');
    expect(store.writes).toEqual([{ key: 'settings.boxColor', value: 'red' }]);
    expect(screen.getByTestId('settings-box-color-value')).toHaveTextContent('Red');
  });

  it('tapping the current value writes nothing (A-10)', async () => {
    const { store } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-font-size'));
    await fireEvent.press(screen.getByTestId('settings-option-medium'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(store.writes).toEqual([]);
  });

  it('Cancel closes without a change', async () => {
    const { store, settings } = await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-font-color'));
    await fireEvent.press(screen.getByTestId('settings-dialog-cancel'));
    expect(screen.queryByTestId('settings-dialog')).toBeNull();
    expect(settings.values().fontColor).toBe('white');
    expect(store.writes).toEqual([]);
  });

  it('labels are translated while the stored values stay keys (FR-004)', async () => {
    const { store } = await renderScreen({}, 'es');
    await fireEvent.press(screen.getByTestId('settings-box-color'));
    expect(screen.getByTestId('settings-option-red').props.accessibilityLabel).toBe('Rojo');
    await fireEvent.press(screen.getByTestId('settings-option-red'));
    expect(store.writes).toEqual([{ key: 'settings.boxColor', value: 'red' }]);
  });

  it('lists the font sizes very large → very small and both performance modes', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByTestId('settings-font-size'));
    expect(screen.getAllByRole('radio').map((n) => n.props.testID as string)).toEqual(['veryLarge', 'large', 'medium', 'small', 'verySmall'].map((k) => `settings-option-${k}`));
    await fireEvent.press(screen.getByTestId('settings-dialog-cancel'));
    await fireEvent.press(screen.getByTestId('settings-performance-mode'));
    expect(screen.getAllByRole('radio').map((n) => n.props.accessibilityLabel as string)).toEqual(['Fast and accurate', 'Slow and even more accurate']);
  });

  it('the system back cancels', async () => {
    const onCancel = jest.fn();
    const listeners: (() => boolean)[] = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      listeners.push(handler as () => boolean);
      return { remove: jest.fn() };
    });
    await render(<ChoiceDialog title="t" options={[{ key: 'a', label: 'A' }]} selected="a" cancelLabel="Cancel" onSelect={jest.fn()} onCancel={onCancel} />);
    expect(listeners.at(-1)?.()).toBe(true);
    expect(onCancel).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
