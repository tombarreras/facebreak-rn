// Bidirectional isolation for placeholder values (008 FR-018; research §7 "Bidi";
// contracts/localization-core.md § Behaviour). A Latin value (the FaceBreak logo, a classifier name
// in another script) inserted into a right-to-left message is wrapped in FIRST STRONG ISOLATE …
// POP DIRECTIONAL ISOLATE so the Unicode bidi algorithm keeps it, and the text around it, in order.

/** U+2068 FIRST STRONG ISOLATE. */
export const FIRST_STRONG_ISOLATE = '\u2068';

/** U+2069 POP DIRECTIONAL ISOLATE. */
export const POP_DIRECTIONAL_ISOLATE = '\u2069';

// Strong right-to-left characters: Hebrew, Arabic, Syriac, Thaana, NKo, Samaritan, Mandaic and
// the Arabic/Hebrew presentation forms.
const RTL_STRONG = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u;
const LTR_STRONG = /\p{L}/u;

/** The direction of the first strong character, or null when the text has none (digits, punctuation). */
export function firstStrongDirection(text: string): 'ltr' | 'rtl' | null {
  for (const char of text) {
    if (RTL_STRONG.test(char)) return 'rtl';
    if (LTR_STRONG.test(char)) return 'ltr';
  }
  return null;
}

/**
 * `text` wrapped in FSI…PDI when it is inserted into a paragraph of `direction` and its own first
 * strong direction differs (a Latin value in an RTL message); otherwise `text` unchanged.
 * Already-isolated text is never wrapped twice.
 */
export function isolate(text: string, direction: 'ltr' | 'rtl'): string {
  if (text.startsWith(FIRST_STRONG_ISOLATE) && text.endsWith(POP_DIRECTIONAL_ISOLATE)) return text;
  const own = firstStrongDirection(text);
  if (own === null || own === direction) return text;
  return `${FIRST_STRONG_ISOLATE}${text}${POP_DIRECTIONAL_ISOLATE}`;
}
