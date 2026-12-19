// Text measurement and wrapping for the share image (research §6, §7, A-19). The core lists every
// word (and, for breaking over-long words, every character) once per style; the native module
// measures them once at MEASURE_REFERENCE_PX; widths scale linearly with the font size. Wrapping is
// greedy with a 2 % safety margin (inter-word kerning is ignored); continuation lines are indented
// by one font size (002 FR-024); a single word wider than the line is broken by characters.
import { headerWords } from './header.ts';
import type { ShareSnapshot } from './snapshot.ts';

export type FontWeight = 'regular' | 'semibold';

export interface MeasureItem {
  readonly text: string;
  readonly weight: FontWeight;
  readonly italic: boolean;
}

export interface MeasureRequest {
  readonly items: readonly MeasureItem[];
}

export interface TextMetrics {
  /** Advance width in px of `text` at `sizePx`. */
  width(text: string, weight: FontWeight, italic: boolean, sizePx: number): number;
}

/** The size the native module measures at (research §6). */
export const MEASURE_REFERENCE_PX = 100;
/** A line fits when its width × WRAP_SAFETY is within the available width (A-19). */
export const WRAP_SAFETY = 1.02;

const key = (text: string, weight: FontWeight, italic: boolean): string => `${weight}|${italic ? 'i' : 'n'}|${text}`;

/** Words split on single spaces, so joining them with ' ' gives the text back. */
export const wordsOf = (text: string): string[] => text.split(' ');

/** Every distinct word, character and space of the snapshot's text, once per style. */
export function textToMeasure(snapshot: ShareSnapshot): MeasureRequest {
  const items: MeasureItem[] = [];
  const seen = new Set<string>();
  const add = (text: string, weight: FontWeight, italic: boolean) => {
    if (text === '') return;
    const k = key(text, weight, italic);
    if (seen.has(k)) return;
    seen.add(k);
    items.push({ text, weight, italic });
  };
  const addWord = (word: string, weight: FontWeight, italic: boolean) => {
    add(word, weight, italic);
    for (const ch of Array.from(word)) add(ch, weight, italic);
  };
  for (const line of snapshot.lines) for (const word of wordsOf(line)) addWord(word, 'semibold', false);
  add(' ', 'semibold', false);
  const header = headerWords(snapshot.headerTemplate, snapshot.classifierName);
  for (const word of header) addWord(word.text, 'regular', word.italic);
  // Every run of consecutive same-style header words, joined as segmentsOf draws it: a wrapped line's
  // segment is then measured whole. Summing its words used a lone space's width, but on iOS the
  // spaces inside Arabic text are wider, and the logo touched the text before it (005 A-39).
  for (let i = 0; i < header.length; i++) {
    let joined = header[i]?.text ?? '';
    for (let j = i + 1; j < header.length && header[j]?.italic === header[i]?.italic; j++) {
      joined += (header[j]?.attached ? '' : ' ') + (header[j]?.text ?? '');
      add(joined, 'regular', header[i]?.italic === true);
    }
  }
  add(' ', 'regular', false);
  add(' ', 'regular', true);
  for (const framing of snapshot.framing) for (const word of wordsOf(framing.text)) addWord(word, 'regular', false);
  return { items };
}

/** Metrics from the widths measured at MEASURE_REFERENCE_PX, one per request item, in order. */
export function textMetricsFrom(request: MeasureRequest, widthsAtReference: readonly number[]): TextMetrics {
  if (widthsAtReference.length !== request.items.length) {
    throw new Error(`Expected ${request.items.length} measured widths, got ${widthsAtReference.length}`);
  }
  const widths = new Map<string, number>();
  request.items.forEach((item, i) => {
    const w = widthsAtReference[i];
    if (w === undefined || !Number.isFinite(w) || w < 0) throw new Error(`Invalid measured width for item ${i}`);
    widths.set(key(item.text, item.weight, item.italic), w);
  });
  const atReference = (text: string, weight: FontWeight, italic: boolean): number => {
    if (text === '') return 0;
    const exact = widths.get(key(text, weight, italic));
    if (exact !== undefined) return exact;
    const words = wordsOf(text);
    if (words.length > 1) {
      const space = widths.get(key(' ', weight, italic));
      if (space === undefined) throw new Error('The space was not measured');
      return words.reduce((sum, w) => sum + atReference(w, weight, italic), 0) + space * (words.length - 1);
    }
    let sum = 0;
    for (const ch of Array.from(text)) {
      const w = widths.get(key(ch, weight, italic));
      if (w === undefined) throw new Error(`Text was not measured: ${JSON.stringify(ch)}`);
      sum += w;
    }
    return sum;
  };
  return {
    width: (text, weight, italic, sizePx) => (atReference(text, weight, italic) * sizePx) / MEASURE_REFERENCE_PX,
  };
}

/** A word to wrap; `attached` follows the previous word with no space. */
export interface StyledWord {
  readonly text: string;
  readonly italic: boolean;
  readonly attached?: boolean;
}

/** Consecutive words of one style on a line, joined with their spaces. */
export interface LineSegment {
  readonly text: string;
  readonly italic: boolean;
  /** From the line's start edge (after the indent). */
  readonly offset: number;
  readonly width: number;
}

export interface WrappedLine {
  readonly segments: readonly LineSegment[];
  readonly width: number;
  /** 0 for the first line, `indent` for continuation lines. */
  readonly indent: number;
  /** How this line joins the next: '' inside a word broken by characters. */
  readonly joinNext: ' ' | '';
}

type Measure = (text: string, italic: boolean) => number;

interface Placed {
  readonly text: string;
  readonly italic: boolean;
  /** Joined to the previous item without a space. */
  readonly glued: boolean;
}

function lineWidth(items: readonly Placed[], measure: Measure): number {
  let w = 0;
  items.forEach((item, i) => {
    if (i > 0 && !item.glued) w += measure(' ', item.italic);
    w += measure(item.text, item.italic);
  });
  return w;
}

function segmentsOf(items: readonly Placed[], measure: Measure): LineSegment[] {
  const segments: { text: string; italic: boolean; offset: number }[] = [];
  items.forEach((item, i) => {
    const gap = i > 0 && !item.glued ? measure(' ', item.italic) : 0;
    const last = segments.at(-1);
    if (last && last.italic === item.italic) {
      last.text += (item.glued ? '' : ' ') + item.text;
    } else {
      // A segment starts after the previous segment as drawn: its joined text measured whole, not the
      // sum of its words. On iOS the spaces inside Arabic text take the fallback font's wider space,
      // so the summed widths fell short and the logo touched the header (005 A-39).
      const offset = last ? last.offset + measure(last.text, last.italic) : 0;
      segments.push({ text: item.text, italic: item.italic, offset: offset + gap });
    }
  });
  return segments.map((s) => ({ ...s, width: measure(s.text, s.italic) }));
}

/**
 * Greedy wrap of `words` into lines at most `maxWidth` wide (with the 2 % margin). Lines after the
 * first are `indent` narrower. A word that does not fit on an empty line is broken by characters.
 */
export function wrapWords(words: readonly StyledWord[], measure: Measure, maxWidth: number, options: { readonly indent?: number } = {}): WrappedLine[] {
  const indent = options.indent ?? 0;
  const lines: { items: Placed[]; joinNext: ' ' | '' }[] = [];
  let current: Placed[] = [];
  const available = () => maxWidth - (lines.length > 0 ? indent : 0);
  const fits = (items: readonly Placed[]) => lineWidth(items, measure) * WRAP_SAFETY <= available();
  const newLine = (joinNext: ' ' | '') => {
    lines.push({ items: current, joinNext });
    current = [];
  };
  const placeOnEmptyLine = (word: StyledWord) => {
    if (fits([{ text: word.text, italic: word.italic, glued: false }])) {
      current = [{ text: word.text, italic: word.italic, glued: false }];
      return;
    }
    // Break by characters: as many as fit on each line, at least one.
    let rest = Array.from(word.text);
    while (rest.length > 0) {
      let n = 1;
      while (n < rest.length && fits([{ text: rest.slice(0, n + 1).join(''), italic: word.italic, glued: false }])) n += 1;
      current = [{ text: rest.slice(0, n).join(''), italic: word.italic, glued: false }];
      rest = rest.slice(n);
      if (rest.length > 0) newLine('');
    }
  };
  for (const word of words) {
    if (current.length === 0) {
      placeOnEmptyLine(word);
      continue;
    }
    const candidate: Placed = { text: word.text, italic: word.italic, glued: word.attached === true };
    if (fits([...current, candidate])) {
      current.push(candidate);
      continue;
    }
    newLine(' ');
    placeOnEmptyLine(word);
  }
  if (current.length > 0 || lines.length === 0) newLine(' ');
  return lines.map((line, i) => ({
    segments: segmentsOf(line.items, measure),
    width: lineWidth(line.items, measure),
    indent: i > 0 ? indent : 0,
    joinNext: line.joinNext,
  }));
}

export interface FittedDisclaimer {
  readonly size: number;
  /** One group of wrapped lines per text, in order. */
  readonly groups: readonly (readonly WrappedLine[])[];
}

/**
 * The disclaimer (FR-014; clarify "Disclaimer overflow"): each text on one line at `baseSize` when it
 * fits; otherwise shrunk until the widest fits, down to `minSize`; at `minSize` the texts wrap.
 * `measure(text, sizePx)` is the regular style's width.
 */
export function fitDisclaimer(texts: readonly string[], measure: (text: string, sizePx: number) => number, maxWidth: number, baseSize: number, minSize: number): FittedDisclaimer {
  const floor = Math.min(minSize, baseSize);
  const widest = texts.reduce((w, t) => Math.max(w, measure(t, 1)), 0);
  let size = baseSize;
  if (widest > 0 && widest * baseSize * WRAP_SAFETY > maxWidth) {
    size = Math.max(floor, (maxWidth / (widest * WRAP_SAFETY)) * (1 - 1e-9));
  }
  const groups = texts.map((t) =>
    wrapWords(
      wordsOf(t).map((text) => ({ text, italic: false })),
      (text) => measure(text, size),
      maxWidth,
    ),
  );
  return { size, groups };
}
