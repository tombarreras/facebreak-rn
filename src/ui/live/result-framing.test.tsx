// The framing under the result (003 T090; contracts/test-launch.md § Live screen additions).
import { EN } from '@facebreak/core';
import { render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { FRAMING_COLOR, ResultFraming } from './ResultFraming';
import { ResultText } from './ResultText';

const items = [
  { key: 'framing.entertainment' as const, text: EN('framing.entertainment') },
  { key: 'framing.ancestry' as const, text: EN('framing.ancestry') },
];

describe('ResultFraming', () => {
  it('renders one accessible text per line, with its testID, at 75 % of the result size, 80 % white, with the result shadow', async () => {
    await render(<ResultFraming items={items} resultFontSize={20} />);
    const entertainment = screen.getByTestId('framing-entertainment');
    const ancestry = screen.getByTestId('framing-ancestry');
    expect(entertainment).toHaveTextContent('Just for fun! FaceBreak is astonishingly confident and not remotely scientific.');
    expect(ancestry).toHaveTextContent('A guess from a face, not a DNA test.');
    for (const el of [entertainment, ancestry]) {
      expect(el.props.accessible).toBe(true);
      expect(el.props.accessibilityRole).toBe('text');
      expect(StyleSheet.flatten(el.props.style as object)).toMatchObject({
        fontSize: 15,
        color: FRAMING_COLOR,
        textShadowColor: '#000000',
        textShadowOffset: { width: -2, height: 2 },
        textShadowRadius: 3,
      });
    }
    expect(FRAMING_COLOR).toBe('rgba(255, 255, 255, 0.8)');
  });

  it('renders nothing for no lines', async () => {
    await render(<ResultFraming items={[]} resultFontSize={20} />);
    expect(screen.queryByTestId('framing-entertainment')).toBeNull();
    expect(screen.toJSON()).toBeNull();
  });

  it('sits under live-result, outside it, sized from the result font', async () => {
    await render(<ResultText lines={['Apparent age: 8']} accessibleText="Age. Apparent age: 8" textColor="#FFFFFF" fontScale={1} availableHeight={800} framing={items.slice(0, 1)} />);
    const result = screen.getByTestId('live-result');
    const lineSize = (StyleSheet.flatten(screen.getByTestId('live-result-line-0').props.style as object) as { fontSize: number }).fontSize;
    const framingSize = (StyleSheet.flatten(screen.getByTestId('framing-entertainment').props.style as object) as { fontSize: number }).fontSize;
    expect(framingSize).toBeCloseTo(lineSize * 0.75);
    expect(result.props.accessibilityLabel).toBe('Age. Apparent age: 8');
    // Inside the result area, not inside live-result.
    expect(within(screen.getByTestId('live-result-area')).getByTestId('framing-entertainment')).toBeTruthy();
    expect(within(result).queryByTestId('framing-entertainment')).toBeNull();
  });

  it('shows no framing without result lines', async () => {
    await render(<ResultText lines={[]} accessibleText="" textColor="#FFFFFF" fontScale={1} availableHeight={800} framing={items} />);
    expect(screen.queryByTestId('framing-entertainment')).toBeNull();
  });
});
