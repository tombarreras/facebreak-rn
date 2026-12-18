// A.7 Hair Color, a port of the native HairColorClassifierProcessor (FR-018).
//
// | Native                                                           | Here                                  |
// |------------------------------------------------------------------|---------------------------------------|
// | outputs[0] is "Bald" && score > 0.5 (Double)                      | gtDouble(score, 0.5)                  |
// | filter { label != "Bald" }.filter { score > 0.1 } (Double)        | gtDouble(score, 0.1)                  |
// | totalProbability += score (Float); score / totalProbability       | floatSum, Math.fround                 |
// | first.score > take(n).last().score * 1.5 (Float * Double)         | double product, double comparison     |
// | first.score < take(2).last().score * 2 (Float * Int → Float)      | Math.fround(score * 2)                |
// | Kotlin `or`/`and` evaluate both sides                             | only reached with ≥ 2 colours          |
// | prefix "Touch of " → R.string.haircolor_touch_of                  | messages(result.haircolor_touch_of)   |
// | inner levels: getString(R.string.haircolor_trace_of) + " "         | messages(result.haircolor_trace_of)+' '|
// | empty list: exception caught → "No hair detected"                 | same line                             |
import type { DisplayContext, ResultLines, ScoreEntry, ScoreVector } from './common.ts';
import { displayName, floatSum, gtDouble, percent, resultKey, sortDescending } from './common.ts';
import { PAIR_GROUPS, PRIMARY_NAMES } from './hair-color-tables.ts';

type Colours = readonly ScoreEntry[];

function lastOfFirst(colours: Colours, n: number): ScoreEntry {
  // Kotlin take(n).last()
  const entry = colours[Math.min(n, colours.length) - 1];
  if (!entry) throw new Error('empty colour list');
  return entry;
}

function first(colours: Colours): ScoreEntry {
  const entry = colours[0];
  if (!entry) throw new Error('empty colour list');
  return entry;
}

export function oneDominant(colours: Colours): boolean {
  return colours.length === 1 || first(colours).score > lastOfFirst(colours, 2).score * 1.5;
}

export function twoDominant(colours: Colours): boolean {
  return colours.length === 2 || first(colours).score > lastOfFirst(colours, 3).score * 1.5;
}

export function threeDominant(colours: Colours): boolean {
  return colours.length === 3 || first(colours).score > lastOfFirst(colours, 4).score * 1.5;
}

export function secondProminent(colours: Colours): boolean {
  return colours.length > 1 && oneDominant(colours.slice(1)) && first(colours).score < Math.fround(lastOfFirst(colours, 2).score * 2);
}

/** `L` (A.7 step 2): colours above 0.10 without Bald, rescaled over their float32 sum. */
export function mainHairColours(vector: ScoreVector): ScoreEntry[] {
  const kept = sortDescending(vector)
    .filter((e) => e.label !== 'Bald')
    .filter((e) => gtDouble(e.score, 0.1));
  const total = floatSum(kept);
  if (total === 0) return [];
  return kept.map((e) => ({ label: e.label, score: Math.fround(e.score / total) }));
}

class HairColourText {
  private readonly ctx: DisplayContext;

  constructor(ctx: DisplayContext) {
    this.ctx = ctx;
  }

  name(label: string): string {
    return displayName('HairColorModel8', label, this.ctx);
  }

  message(name: string): string {
    return this.ctx.messages(resultKey(name));
  }

  pct(entry: ScoreEntry): string {
    return percent(entry.score, this.ctx);
  }

  /** `a% X / b% Y` */
  shares(x: ScoreEntry, y: ScoreEntry): string {
    return `${this.pct(x)} ${this.name(x.label)} / ${this.pct(y)} ${this.name(y.label)}`;
  }

  plain(entry: ScoreEntry, prefix = ''): string {
    return `${prefix}${this.name(entry.label)} (${this.pct(entry)})`;
  }

  solo(entry: ScoreEntry): string {
    const hundred = percent(1, this.ctx);
    switch (entry.label) {
      case 'Black':
        return `${this.message('haircolor_pure_black')} (${hundred})`;
      case 'Blond':
        return `${this.message('haircolor_true_blond')} (${hundred})`;
      case 'Brown':
        return `${this.message('eyecolor_pure_brown')} (${hundred})`;
      case 'Red':
        return `${this.message('haircolor_true_red')} (${hundred})`;
      default:
        return `${this.name(entry.label)} (${hundred})`;
    }
  }

  /** A primary colour with a prominent secondary (A.7.1). */
  primary(x: ScoreEntry, y: ScoreEntry): string {
    const key = PRIMARY_NAMES.get(x.label)?.get(y.label);
    if (key !== undefined) return `${this.message(key)} (${this.shares(x, y)})`;
    return `${this.name(x.label)} ${this.message('haircolor_with_a_hint_of')} ${this.name(y.label)} (${this.shares(x, y)})`;
  }

  /** Two dominant colours (A.7.2). */
  pair(x: ScoreEntry, y: ScoreEntry): string {
    const labels = [x.label, y.label];
    const group = PAIR_GROUPS.find((g) => labels.includes(g.colour));
    const match = group?.partners.find((p) => p.colours.some((c) => labels.includes(c)));
    if (match) return `${this.message(match.name)} (${this.shares(x, y)})`;
    return `${this.name(x.label)} ${this.message('haircolor_and')} ${this.name(y.label)} (${this.shares(x, y)})`;
  }
}

function rest(colours: Colours, prefix: string, text: HairColourText, lines: string[]): void {
  if (colours.length === 0) return;
  const trace = `${text.message('haircolor_trace_of')} `;
  const [c0, c1, c2] = colours;
  if (!c0) return;
  if (colours.length === 1) {
    lines.push(text.plain(c0, prefix));
  } else if (oneDominant(colours)) {
    if (!secondProminent(colours) || !c1) {
      lines.push(text.plain(c0, prefix));
      rest(colours.slice(1), trace, text, lines);
    } else {
      lines.push(`${prefix}${text.primary(c0, c1)}`);
      rest(colours.slice(2), trace, text, lines);
    }
  } else if (twoDominant(colours) && c1) {
    lines.push(`${prefix}${text.pair(c0, c1)}`);
    rest(colours.slice(2), trace, text, lines);
  } else if (threeDominant(colours) && c1 && c2) {
    lines.push(text.plain(c0, prefix), text.plain(c1, prefix), text.plain(c2, prefix));
    rest(colours.slice(3), trace, text, lines);
  } else {
    for (const c of colours) lines.push(text.plain(c, prefix));
  }
}

export function hairColorLines(vector: ScoreVector, ctx: DisplayContext): ResultLines {
  const text = new HairColourText(ctx);
  const noHair = [text.message('haircolor_no_hair_detected')];
  const top = sortDescending(vector)[0];
  if (top && top.label === 'Bald' && gtDouble(top.score, 0.5)) return noHair;
  const colours = mainHairColours(vector);
  const [c0, c1, c2] = colours;
  if (!c0) return noHair;
  const touch = text.message('haircolor_touch_of');
  const lines: string[] = [];
  if (colours.length === 1) {
    lines.push(text.solo(c0));
  } else if (oneDominant(colours) && c1) {
    if (!secondProminent(colours)) {
      lines.push(text.plain(c0));
      rest(colours.slice(1), touch, text, lines);
    } else {
      lines.push(text.primary(c0, c1));
      rest(colours.slice(2), touch, text, lines);
    }
  } else if (twoDominant(colours) && c1) {
    lines.push(text.pair(c0, c1));
    rest(colours.slice(2), touch, text, lines);
  } else if (threeDominant(colours) && c1 && c2) {
    lines.push(text.plain(c0), text.plain(c1), text.plain(c2));
    rest(colours.slice(3), touch, text, lines);
  } else {
    for (const c of colours) lines.push(text.plain(c));
  }
  return lines.length > 0 ? lines : noHair;
}
