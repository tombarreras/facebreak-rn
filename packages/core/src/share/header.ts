// The share image header (FR-013; data-model.md ShareSnapshotBase.headerTemplate; research §7.2,
// A-15): one translatable template with `{classifier}` and `{logo}` placeholders, so translators can
// reorder it. The logo is always the untranslated, italic "FaceBreak".

/** The logo in the header: never translated (FR-013). */
export const SHARE_LOGO = 'FaceBreak';

/** 003's premium marker, which a display name in the header must never carry (003 FR-003). */
const PREMIUM_MARKER = '* ';

/** One word of the header; `attached` words follow the previous one with no space. */
export interface HeaderWord {
  readonly text: string;
  readonly italic: boolean;
  readonly attached: boolean;
}

function checkName(classifierName: string): void {
  if (classifierName.startsWith(PREMIUM_MARKER)) throw new Error('The header classifier name carries the premium marker');
}

/** The header as plain text: `{classifier}` and `{logo}` replaced. */
export function headerText(template: string, classifierName: string): string {
  checkName(classifierName);
  return template.replace(/\{classifier\}/g, classifierName).replace(/\{logo\}/g, SHARE_LOGO);
}

/**
 * The header's words in logical order, the logo as its own italic word wherever the template puts
 * it. Text glued to a placeholder in the template ("{logo}.") becomes an attached word.
 */
export function headerWords(template: string, classifierName: string): HeaderWord[] {
  checkName(classifierName);
  const words: HeaderWord[] = [];
  for (const token of template.split(/\s+/).filter((t) => t !== '')) {
    let first = true;
    for (const part of token.split(/(\{classifier\}|\{logo\})/).filter((p) => p !== '')) {
      if (part === '{logo}') {
        words.push({ text: SHARE_LOGO, italic: true, attached: !first });
      } else if (part === '{classifier}') {
        classifierName
          .split(/\s+/)
          .filter((w) => w !== '')
          .forEach((w, i) => words.push({ text: w, italic: false, attached: i === 0 && !first }));
      } else {
        words.push({ text: part, italic: false, attached: !first });
      }
      first = false;
    }
  }
  return words;
}
