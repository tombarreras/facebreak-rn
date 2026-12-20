// Pseudo-localisation (008 research §10, A-5; FR-032, US7 AC4). `accented` (en-XA): every ASCII
// letter becomes an accented look-alike (Android's en-XA scheme), the text is wrapped in [ … ] and
// padded to at least 140 % of its length (and +4 characters), so clipped or hard-coded text shows.
// `bidi` (ar-XB): the same text with a right-to-left override (U+202E … U+202C) inside the brackets.
// Placeholders, plural syntax and `#` are kept, so the result parses with the same placeholders.
// The pseudo tags live only in src/testing/ (never in production); this is the pure transform.

const ACCENTED: Readonly<Record<string, string>> = {
  a: 'å', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ',
  n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ŕ', s: 'š', t: 'ţ', u: 'û', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Å', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Î', J: 'Ĵ', K: 'Ķ', L: 'Ļ', M: 'Ṁ',
  N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ŕ', S: 'Š', T: 'Ţ', U: 'Û', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
};

const PADDING = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** U+202E RIGHT-TO-LEFT OVERRIDE and U+202C POP DIRECTIONAL FORMATTING. */
export const RIGHT_TO_LEFT_OVERRIDE = '\u202e';
export const POP_DIRECTIONAL_FORMATTING = '\u202c';

export type PseudoMode = 'accented' | 'bidi';

/** Letters accented outside `{…}` placeholder syntax; inside a plural, case bodies are accented too. */
function accent(text: string): string {
  let out = '';
  let depth = 0;
  // Inside a placeholder, the name (and `plural`, selectors) must stay; case bodies `{…}` nested in a
  // plural are text again. Track: at depth 0 text; after `{` until `,` or `}` → name; in a plural
  // after the selectors, a `{` opens a text body.
  const stack: ('text' | 'arg')[] = ['text'];
  for (const c of text) {
    const mode = stack[stack.length - 1] ?? 'text';
    if (c === '{') {
      stack.push(mode === 'text' ? 'arg' : 'text');
      depth += 1;
      out += c;
    } else if (c === '}') {
      stack.pop();
      depth -= 1;
      out += c;
    } else if (mode === 'text') {
      out += ACCENTED[c] ?? c;
    } else {
      out += c;
    }
  }
  return depth === 0 ? out : text;
}

/** The padding words for a text of `length` characters: total ≥ ceil(1.4 × length) and ≥ length + 4. */
function padding(length: number, base: number): string {
  const target = Math.max(Math.ceil(length * 1.4), length + 4);
  let pad = '';
  let i = 0;
  while (base + pad.length < target) {
    pad += ` ${PADDING[i % PADDING.length] ?? ''}`;
    i += 1;
  }
  return pad;
}

/** The pseudo-localised text (research §10). Never apply twice. */
export function pseudoLocalize(text: string, mode: PseudoMode): string {
  const accented = accent(text);
  const pad = padding(text.length, accented.length + 2);
  if (mode === 'bidi') return `[${RIGHT_TO_LEFT_OVERRIDE}${accented}${pad}${POP_DIRECTIONAL_FORMATTING}]`;
  return `[${accented}${pad}]`;
}

/** A whole table pseudo-localised. */
export function pseudoLocalizeTable<T extends Readonly<Record<string, string>>>(table: T, mode: PseudoMode): Record<keyof T, string> {
  const out = {} as Record<keyof T, string>;
  for (const key of Object.keys(table) as (keyof T)[]) out[key] = pseudoLocalize(table[key] as string, mode);
  return out;
}
