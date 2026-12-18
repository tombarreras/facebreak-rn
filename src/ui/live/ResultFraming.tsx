// The entertainment framing under the result (003 FR-029 to FR-031, contracts/test-launch.md § Live
// screen additions): one accessible text element per line, outside live-result so it is never part of
// the result's accessible text or of announcements (FR-040). 75 % of the result font size, 80 %
// opacity white, the result's shadow.
import type { FramingKey } from '@facebreak/core';
import { StyleSheet, Text, View } from 'react-native';

export const FRAMING_TEST_IDS: Readonly<Record<FramingKey, string>> = {
  'framing.entertainment': 'framing-entertainment',
  'framing.ancestry': 'framing-ancestry',
};

/** Framing size relative to the result font size. */
export const FRAMING_SCALE = 0.75;
export const FRAMING_COLOR = 'rgba(255, 255, 255, 0.8)';

export interface ResultFramingProps {
  /** The framing lines with their localized text, in order (framingLines). */
  readonly items: readonly { readonly key: FramingKey; readonly text: string }[];
  /** The result font size, in dp. */
  readonly resultFontSize: number;
}

export function ResultFraming({ items, resultFontSize }: ResultFramingProps) {
  if (items.length === 0) return null;
  const fontSize = resultFontSize * FRAMING_SCALE;
  return (
    <View style={styles.stack} pointerEvents="none">
      {items.map(({ key, text }) => (
        <Text key={key} testID={FRAMING_TEST_IDS[key]} accessible accessibilityRole="text" style={[styles.line, { fontSize, lineHeight: Math.round(fontSize * 1.25) }]}>
          {text}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { alignItems: 'flex-start', marginTop: 4 },
  // Same shadow as the result lines (ResultText, 002 A-10).
  line: { color: FRAMING_COLOR, textShadowColor: '#000000', textShadowOffset: { width: -2, height: 2 }, textShadowRadius: 3 },
});
