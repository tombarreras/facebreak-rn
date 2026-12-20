// The Settings gear (007 contracts/settings-ui.md § Entry points; tasks T028).
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SettingsButton } from './SettingsButton';

jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: ({ name }: { name: string }) => <MockText testID={`icon-${name}`}>{name}</MockText> };
});

describe('SettingsButton', () => {
  it('is a labelled gear button with a 44×44 target that calls onPress', async () => {
    const onPress = jest.fn();
    await render(<SettingsButton messages={EN} onPress={onPress} />);
    const button = screen.getByTestId('settings-button');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Settings');
    expect(screen.getByTestId('icon-settings')).toBeTruthy();
    const style = StyleSheet.flatten(button.props.style as object) as { minWidth: number; minHeight: number };
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
