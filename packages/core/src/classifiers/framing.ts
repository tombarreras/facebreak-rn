// The entertainment framing under every result (FR-029 to FR-031; data-model.md § Framing). This
// spec owns the text of both lines (FR-032); other screens place them through these keys.
export type FramingKey = 'framing.entertainment' | 'framing.ancestry';

/** The framing lines for a result: none without result lines, the Ancestry line for Ancestry only. */
export function framingLines(classifierId: string, resultLineCount: number): FramingKey[] {
  if (resultLineCount <= 0) return [];
  return classifierId === 'ancestry' ? ['framing.entertainment', 'framing.ancestry'] : ['framing.entertainment'];
}
