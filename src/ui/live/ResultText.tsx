// The result lines, bottom start, above the bottom bar (FR-022 to FR-024, FR-030; research §8,
// A-9, A-10). The container's accessibility label is the accessible text ("Age. Apparent age: …");
// announcements come from the AnnouncementGate, so there is no live region.
import { resultFontSize } from '@facebreak/core';
import { useState } from 'react';
import type { TextLayoutEvent } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

export interface ResultTextProps {
  readonly lines: readonly string[];
  readonly accessibleText: string;
  readonly textColor: string;
  readonly fontScale: number;
  /** Width available for the result, in dp; a change re-measures the wrapping (FR-024, FR-035). */
  readonly availableWidth?: number;
  /** Height available for the result, in dp (A-9). */
  readonly availableHeight: number;
}

/** One result line; when it wraps, the visual lines after the first are indented (FR-024). */
function ResultLine({ text, index, style, indent }: { text: string; index: number; style: object; indent: number }) {
  const [split, setSplit] = useState<{ first: string; rest: string } | null>(null);
  const onTextLayout = (event: TextLayoutEvent) => {
    const first = event.nativeEvent.lines[0]?.text;
    if (event.nativeEvent.lines.length > 1 && first !== undefined && first.length < text.length) {
      setSplit({ first: first.trimEnd(), rest: text.slice(first.length).trimStart() });
    }
  };
  if (split) {
    return (
      <View testID={`live-result-line-${index}`}>
        <Text style={style}>{split.first}</Text>
        <Text testID={`live-result-line-${index}-rest`} style={[style, { marginStart: indent }]}>
          {split.rest}
        </Text>
      </View>
    );
  }
  return (
    <Text testID={`live-result-line-${index}`} style={style} onTextLayout={onTextLayout}>
      {text}
    </Text>
  );
}

export function ResultText({ lines, accessibleText, textColor, fontScale, availableWidth = 0, availableHeight }: ResultTextProps) {
  if (lines.length === 0) return null;
  const fontSize = resultFontSize(lines.length, availableHeight, fontScale);
  const style = [styles.line, { color: textColor, fontSize, lineHeight: Math.round(fontSize * 1.25) }];
  return (
    <View testID="live-result" accessible accessibilityRole="text" accessibilityLabel={accessibleText} style={styles.stack} pointerEvents="none">
      {lines.map((line, index) => (
        // Keyed by text, width and size, so a new result or a new layout (rotation) re-measures its wrapping.
        <ResultLine key={`${availableWidth}:${fontSize}:${index}:${line}`} text={line} index={index} style={style} indent={fontSize} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { position: 'absolute', start: 12, end: 12, bottom: 12, alignItems: 'flex-start' },
  // A-10: native setShadowLayer(5, -5, 5, BLACK) in px, about (-2, 2) dp with radius 3 dp.
  line: { textShadowColor: '#000000', textShadowOffset: { width: -2, height: 2 }, textShadowRadius: 3, fontWeight: '600' },
});
