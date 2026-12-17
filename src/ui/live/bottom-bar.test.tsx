// The bottom bar (002 task T075; FR-033, FR-034; inventory §2).
import type { BottomBarEntry } from '@facebreak/core';
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { StyleSheet } from 'react-native';

import { BOTTOM_BAR_HEIGHT, BottomBar } from './BottomBar';

const entries = (visible: Partial<Record<BottomBarEntry['id'], boolean>>): BottomBarEntry[] =>
  (['gallery', 'classifier-picker', 'take-picture', 'switch-lens', 'share'] as const).map((id) => ({ id, visible: visible[id] ?? false }));

describe('BottomBar', () => {
  it('is 60 dp high and black', async () => {
    await render(<BottomBar entries={entries({})} picker={null} lens="front" messages={EN} onSwitchLens={() => undefined} />);
    expect(StyleSheet.flatten(screen.getByTestId('bottom-bar').props.style as object)).toMatchObject({ height: BOTTOM_BAR_HEIGHT, backgroundColor: '#000000' });
    expect(BOTTOM_BAR_HEIGHT).toBe(60);
  });

  it('renders only the visible entries, in the fixed order', async () => {
    await render(
      <BottomBar entries={entries({ 'classifier-picker': true, 'switch-lens': true })} picker={<Text testID="picker-slot">picker</Text>} lens="front" messages={EN} onSwitchLens={() => undefined} />,
    );
    expect(screen.getByTestId('picker-slot')).toBeTruthy();
    expect(screen.getByTestId('switch-lens')).toBeTruthy();
    for (const id of ['bar-gallery', 'bar-take-picture', 'bar-share']) expect(screen.queryByTestId(id)).toBeNull();
  });

  it('labels the lens switch with the active camera and calls back on press', async () => {
    const onSwitchLens = jest.fn();
    await render(<BottomBar entries={entries({ 'switch-lens': true })} picker={null} lens="back" messages={EN} onSwitchLens={onSwitchLens} />);
    const button = screen.getByTestId('switch-lens');
    expect(button.props.accessibilityLabel).toBe('Switch camera');
    expect(button.props.accessibilityValue).toEqual({ text: 'Back camera' });
    await fireEvent.press(button);
    expect(onSwitchLens).toHaveBeenCalledTimes(1);
  });

  it('shows the later features\' entries once they are visible', async () => {
    const gallery = jest.fn();
    await render(
      <BottomBar entries={entries({ gallery: true, 'take-picture': true, share: true })} picker={null} lens={null} messages={EN} onSwitchLens={() => undefined} actions={{ gallery }} />,
    );
    await fireEvent.press(screen.getByTestId('bar-gallery'));
    expect(gallery).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('bar-take-picture')).toBeTruthy();
    expect(screen.getByTestId('bar-share')).toBeTruthy();
  });
});
