// The bottom bar (002 task T075; FR-033, FR-034; inventory §2).
import type { BottomBarEntry } from '@facebreak/core';
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { StyleSheet } from 'react-native';

import { BOTTOM_BAR_HEIGHT, BottomBar } from './BottomBar';

// Icons render as a Text tagged with their name, so a test can see which icon an entry uses.
jest.mock('@expo/vector-icons/MaterialIcons', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
  return { __esModule: true, default: ({ name }: { name: string }) => <MockText testID={`icon-${name}`}>{name}</MockText> };
});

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

  it("004: the still screen's live entry is a videocam button with a label", async () => {
    const live = jest.fn();
    await render(<BottomBar entries={[{ id: 'live', visible: true }]} picker={null} lens={null} messages={EN} onSwitchLens={() => undefined} actions={{ live }} />);
    const button = screen.getByTestId('bar-live');
    expect(button.props.accessibilityLabel).toBe('Live camera');
    expect(screen.getByTestId('icon-videocam')).toBeTruthy();
    await fireEvent.press(button);
    expect(live).toHaveBeenCalledTimes(1);
  });

  it('004: Gallery and Take Picture carry their labels (bar.gallery, bar.takePicture)', async () => {
    const takePicture = jest.fn();
    await render(
      <BottomBar entries={entries({ gallery: true, 'take-picture': true })} picker={null} lens={null} messages={EN} onSwitchLens={() => undefined} actions={{ 'take-picture': takePicture }} />,
    );
    expect(screen.getByTestId('bar-gallery').props.accessibilityLabel).toBe('Choose a photo');
    expect(screen.getByTestId('bar-take-picture').props.accessibilityLabel).toBe('Take a picture');
    await fireEvent.press(screen.getByTestId('bar-take-picture'));
    expect(takePicture).toHaveBeenCalledTimes(1);
  });
});
