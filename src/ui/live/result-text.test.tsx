// The result text (002 task T026; FR-022 to FR-024, FR-030).
import { localizationFor, resultFontSize } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { LocalizationContext } from '../localization/use-localization';
import { ResultText } from './ResultText';

describe('ResultText', () => {
  it('renders nothing without lines', async () => {
    await render(<ResultText lines={[]} accessibleText="" textColor="#FFFFFF" fontScale={1} availableHeight={500} />);
    expect(screen.queryByTestId('live-result')).toBeNull();
  });

  it('shows each line, readable as one accessible text, in the colour and computed size', async () => {
    await render(<ResultText lines={['Apparent age: 30', 'Second']} accessibleText="Age. Apparent age: 30" textColor="#00FF00" fontScale={1.3} availableHeight={500} />);
    const result = screen.getByTestId('live-result');
    expect(result.props.accessible).toBe(true);
    expect(result.props.accessibilityRole).toBe('text');
    expect(result.props.accessibilityLabel).toBe('Age. Apparent age: 30');
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 30');
    expect(screen.getByTestId('live-result-line-1')).toHaveTextContent('Second');
    const style = StyleSheet.flatten(screen.getByTestId('live-result-line-0').props.style as object);
    expect(style).toMatchObject({ color: '#00FF00', fontSize: resultFontSize(2, 500, 1.3), textShadowColor: '#000000' });
  });

  it('indents the wrapped part of a long line (FR-024)', async () => {
    const text = 'Apparent age: 30 to 40 years';
    await render(<ResultText lines={[text]} accessibleText={text} textColor="#FFFFFF" fontScale={1} availableHeight={500} />);
    await fireEvent(screen.getByTestId('live-result-line-0'), 'textLayout', {
      nativeEvent: { lines: [{ text: 'Apparent age: 30 to ' }, { text: '40 years' }] },
    });
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 30 to40 years');
    const rest = StyleSheet.flatten(screen.getByTestId('live-result-line-0-rest').props.style as object) as { marginStart: number };
    expect(rest.marginStart).toBe(resultFontSize(1, 500, 1));
  });

  it('keeps a line that fits on one visual line as one text', async () => {
    await render(<ResultText lines={['Short']} accessibleText="Short" textColor="#FFFFFF" fontScale={1} availableHeight={500} />);
    await fireEvent(screen.getByTestId('live-result-line-0'), 'textLayout', { nativeEvent: { lines: [{ text: 'Short' }] } });
    expect(screen.queryByTestId('live-result-line-0-rest')).toBeNull();
  });

  it('re-measures the wrapping when the available width changes (FR-024, FR-035, US6 AC1)', async () => {
    const text = 'Apparent age: 30 to 40 years';
    const props = { lines: [text], accessibleText: text, textColor: '#FFFFFF', fontScale: 1, availableHeight: 500 };
    const view = await render(<ResultText {...props} availableWidth={300} />);
    await fireEvent(screen.getByTestId('live-result-line-0'), 'textLayout', {
      nativeEvent: { lines: [{ text: 'Apparent age: 30 to ' }, { text: '40 years' }] },
    });
    expect(screen.getByTestId('live-result-line-0-rest')).toHaveTextContent('40 years');

    // Rotated to a wider layout: the same text is measured again and now fits on one visual line.
    await view.rerender(<ResultText {...props} availableWidth={700} />);
    expect(screen.queryByTestId('live-result-line-0-rest')).toBeNull();
    await fireEvent(screen.getByTestId('live-result-line-0'), 'textLayout', { nativeEvent: { lines: [{ text }] } });
    expect(screen.queryByTestId('live-result-line-0-rest')).toBeNull();
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent(text);

    // Back to a narrower layout: it splits again, indented after the first visual line.
    await view.rerender(<ResultText {...props} availableWidth={200} />);
    await fireEvent(screen.getByTestId('live-result-line-0'), 'textLayout', {
      nativeEvent: { lines: [{ text: 'Apparent age: ' }, { text: '30 to 40 ' }, { text: 'years' }] },
    });
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age:30 to 40 years');
    const rest = StyleSheet.flatten(screen.getByTestId('live-result-line-0-rest').props.style as object) as { marginStart: number };
    expect(rest.marginStart).toBe(resultFontSize(1, 500, 1));
  });
});

// 008 FR-017: in a right-to-left language the lines align right and read right-to-left.
describe('ResultText direction (008)', () => {
  const lineStyle = () => StyleSheet.flatten(screen.getByTestId('live-result-line-0').props.style) as { textAlign?: string; writingDirection?: string };

  it('aligns left in a left-to-right language', async () => {
    await render(<ResultText lines={['Apparent age: 30']} accessibleText="Age. Apparent age: 30" textColor="#FFFFFF" fontScale={1} availableHeight={500} />);
    expect(lineStyle()).toMatchObject({ textAlign: 'left', writingDirection: 'ltr' });
  });

  it('aligns right with writingDirection rtl in ar', async () => {
    await render(
      <LocalizationContext.Provider value={localizationFor('ar')}>
        <ResultText lines={['العمر الظاهري: 30']} accessibleText="x" textColor="#FFFFFF" fontScale={1} availableHeight={500} />
      </LocalizationContext.Provider>,
    );
    expect(lineStyle()).toMatchObject({ textAlign: 'right', writingDirection: 'rtl' });
  });
});
