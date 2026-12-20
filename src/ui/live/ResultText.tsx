// The result lines, bottom start, above the bottom bar (FR-022 to FR-024, FR-030; research §8,
// A-9, A-10). The container's accessibility label is the accessible text ("Age. Apparent age: …");
// announcements come from the AnnouncementGate, so there is no live region. The 003 framing lines sit
// under live-result, outside it (FR-029 to FR-031, FR-040).
import type { FramingKey } from '@facebreak/core';
import { resultFontSize } from '@facebreak/core';
import { useState } from 'react';
import type { TextLayoutEvent } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { useLocalization } from '../localization/use-localization';

import { ResultFraming } from './ResultFraming';

export interface ResultTextProps {
  readonly lines: readonly string[];
  readonly accessibleText: string;
  readonly textColor: string;
  readonly fontScale: number;
  /** Width available for the result, in dp; a change re-measures the wrapping (FR-024, FR-035). */
  readonly availableWidth?: number;
  /** Height available for the result, in dp (A-9). */
  readonly availableHeight: number;
  /** 003: the framing under the result, shown only with result lines. */
  readonly framing?: readonly { readonly key: FramingKey; readonly text: string }[];
  /** 004: the still screen's ID (`still-result`); default `live-result`. Lines are `<testID>-line-<n>`. */
  readonly testID?: string;
}

/** One result line; when it wraps, the visual lines after the first are indented (FR-024). */
function ResultLine({ text, index, style, indent, idPrefix }: { text: string; index: number; style: object; indent: number; idPrefix: string }) {
  const [split, setSplit] = useState<{ first: string; rest: string } | null>(null);
  const onTextLayout = (event: TextLayoutEvent) => {
    const first = event.nativeEvent.lines[0]?.text;
    if (event.nativeEvent.lines.length > 1 && first !== undefined && first.length < text.length) {
      setSplit({ first: first.trimEnd(), rest: text.slice(first.length).trimStart() });
    }
  };
  if (split) {
    return (
      <View testID={`${idPrefix}-line-${index}`}>
        <Text style={style}>{split.first}</Text>
        <Text testID={`${idPrefix}-line-${index}-rest`} style={[style, { marginStart: indent }]}>
          {split.rest}
        </Text>
      </View>
    );
  }
  return (
    <Text testID={`${idPrefix}-line-${index}`} style={style} onTextLayout={onTextLayout}>
      {text}
    </Text>
  );
}

export function ResultText({ lines, accessibleText, textColor, fontScale, availableWidth = 0, availableHeight, framing = [], testID = 'live-result' }: ResultTextProps) {
  // 008 FR-017: the lines read and align in the language's direction (anchored bottom/end).
  const { direction } = useLocalization();
  if (lines.length === 0) return null;
  const fontSize = resultFontSize(lines.length, availableHeight, fontScale);
  const style = [styles.line, direction === 'rtl' ? styles.rtl : styles.ltr, { color: textColor, fontSize, lineHeight: Math.round(fontSize * 1.25) }];
  return (
    <View testID={`${testID}-area`} style={styles.area} pointerEvents="none">
      <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={accessibleText} style={styles.stack}>
        {lines.map((line, index) => (
          // Keyed by text, width and size, so a new result or a new layout (rotation) re-measures its wrapping.
          <ResultLine key={`${availableWidth}:${fontSize}:${index}:${line}`} text={line} index={index} style={style} indent={fontSize} idPrefix={testID} />
        ))}
      </View>
      <ResultFraming items={framing} resultFontSize={fontSize} />
    </View>
  );
}

const styles = StyleSheet.create({
  area: { position: 'absolute', start: 12, end: 12, bottom: 12, alignItems: 'flex-start' },
  stack: { alignItems: 'flex-start' },
  // A-10: native setShadowLayer(5, -5, 5, BLACK) in px, about (-2, 2) dp with radius 3 dp.
  ltr: { textAlign: 'left', writingDirection: 'ltr' },
  rtl: { textAlign: 'right', writingDirection: 'rtl' },
  line: { textShadowColor: '#000000', textShadowOffset: { width: -2, height: 2 }, textShadowRadius: 3, fontWeight: '600' },
});
