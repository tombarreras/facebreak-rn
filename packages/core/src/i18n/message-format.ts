// A small ICU MessageFormat subset without Intl (008 research §4; contracts/localization-core.md;
// FR-014, FR-015, FR-018, FR-035):
// - `{name}`            a named placeholder (kind `text`; a number value is formatted with the locale's digits)
// - `{name, number}`    a named number placeholder (kind `number`)
// - `{name, plural, =0 {…} one {…} other {…}}` with `#` for the formatted number (kind `plural`)
// Catalogue text never contains literal braces, so there is no quoting; a stray brace is a syntax
// error (the catalogue checks fail on it, C6).
import { isolate } from './bidi.ts';
import { formatNumber } from './number.ts';
import { pluralCategory, PLURAL_CATEGORIES } from './plural.ts';
import type { PluralCategory } from './plural.ts';

export class MessageSyntaxError extends Error {
  constructor(message: string, detail: string) {
    super(`${detail} in "${message}"`);
    this.name = 'MessageSyntaxError';
  }
}

export class MessageParamError extends Error {
  readonly param: string;
  constructor(param: string, message: string) {
    super(`missing parameter {${param}} for "${message}"`);
    this.name = 'MessageParamError';
    this.param = param;
  }
}

export type PlaceholderKind = 'text' | 'number' | 'plural';

export type MessageNode =
  | { readonly type: 'text'; readonly value: string }
  | { readonly type: 'arg'; readonly name: string; readonly kind: 'text' | 'number' }
  | { readonly type: 'plural'; readonly name: string; readonly cases: ReadonlyMap<string, readonly MessageNode[]> }
  | { readonly type: 'pound' };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SELECTOR = /^(=\d+|zero|one|two|few|many|other)$/;

class Parser {
  private pos = 0;
  private readonly source: string;
  constructor(source: string) {
    this.source = source;
  }

  fail(detail: string): never {
    throw new MessageSyntaxError(this.source, `${detail} at ${this.pos}`);
  }

  parseNodes(inPlural: boolean): MessageNode[] {
    const nodes: MessageNode[] = [];
    let text = '';
    const flush = (): void => {
      if (text !== '') nodes.push({ type: 'text', value: text });
      text = '';
    };
    while (this.pos < this.source.length) {
      const c = this.source.charAt(this.pos);
      if (c === '{') {
        flush();
        nodes.push(this.parseArgument());
      } else if (c === '}') {
        if (!inPlural) this.fail('stray "}"');
        break;
      } else if (c === '#' && inPlural) {
        flush();
        nodes.push({ type: 'pound' });
        this.pos += 1;
      } else {
        text += c;
        this.pos += 1;
      }
    }
    flush();
    return nodes;
  }

  private skipSpaces(): void {
    while (/\s/.test(this.source.charAt(this.pos))) this.pos += 1;
  }

  private readUntil(stops: string): string {
    const start = this.pos;
    while (this.pos < this.source.length && !stops.includes(this.source.charAt(this.pos))) this.pos += 1;
    return this.source.slice(start, this.pos).trim();
  }

  private parseArgument(): MessageNode {
    this.pos += 1; // {
    const name = this.readUntil(',}{');
    if (!NAME.test(name)) this.fail(`bad placeholder name "${name}"`);
    const next = this.source.charAt(this.pos);
    if (next === '}') {
      this.pos += 1;
      return { type: 'arg', name, kind: 'text' };
    }
    if (next !== ',') this.fail('unclosed "{"');
    this.pos += 1;
    const type = this.readUntil(',}{');
    if (type === 'number') {
      if (this.source.charAt(this.pos) !== '}') this.fail('number placeholders take no style');
      this.pos += 1;
      return { type: 'arg', name, kind: 'number' };
    }
    if (type !== 'plural') this.fail(`unsupported placeholder type "${type}"`);
    if (this.source.charAt(this.pos) !== ',') this.fail('plural without cases');
    this.pos += 1;
    const cases = new Map<string, MessageNode[]>();
    for (;;) {
      this.skipSpaces();
      const c = this.source.charAt(this.pos);
      if (c === '}') {
        this.pos += 1;
        break;
      }
      if (c === '') this.fail('unclosed plural');
      const selector = this.readUntil('{}');
      if (!SELECTOR.test(selector)) this.fail(`bad plural selector "${selector}"`);
      if (cases.has(selector)) this.fail(`duplicate plural selector "${selector}"`);
      if (this.source.charAt(this.pos) !== '{') this.fail(`plural case "${selector}" without a message`);
      this.pos += 1;
      const body = this.parseNodes(true);
      if (this.source.charAt(this.pos) !== '}') this.fail('unclosed plural case');
      this.pos += 1;
      cases.set(selector, body);
    }
    if (!cases.has('other')) this.fail(`plural {${name}} has no "other" case`);
    return { type: 'plural', name, cases };
  }
}

const cache = new Map<string, readonly MessageNode[]>();

/** The message's nodes; throws MessageSyntaxError on stray or unclosed braces and bad plurals. */
export function parseMessage(message: string): readonly MessageNode[] {
  const cached = cache.get(message);
  if (cached) return cached;
  const parser = new Parser(message);
  const nodes = parser.parseNodes(false);
  if (cache.size > 2000) cache.clear();
  cache.set(message, nodes);
  return nodes;
}

function collect(nodes: readonly MessageNode[], into: Map<string, PlaceholderKind>): void {
  for (const node of nodes) {
    if (node.type === 'arg') {
      if (!into.has(node.name) || into.get(node.name) === 'text') into.set(node.name, node.kind);
    } else if (node.type === 'plural') {
      into.set(node.name, 'plural');
      for (const body of node.cases.values()) collect(body, into);
    }
  }
}

/** Placeholder names and kinds, sorted by name; throws MessageSyntaxError. */
export function placeholdersOf(message: string): ReadonlyMap<string, PlaceholderKind> {
  const found = new Map<string, PlaceholderKind>();
  collect(parseMessage(message), found);
  return new Map([...found.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** The plural selectors used by the message's plural placeholders (`=N` included). */
export function pluralSelectorsOf(message: string): ReadonlyMap<string, readonly string[]> {
  const found = new Map<string, string[]>();
  const walk = (nodes: readonly MessageNode[]): void => {
    for (const node of nodes) {
      if (node.type !== 'plural') continue;
      found.set(node.name, [...node.cases.keys()]);
      for (const body of node.cases.values()) walk(body);
    }
  };
  walk(parseMessage(message));
  return found;
}

export type MessageParams = Readonly<Record<string, string | number>>;

function languageOf(locale: string): string {
  return locale.split('-')[0] ?? locale;
}

function render(nodes: readonly MessageNode[], params: MessageParams, locale: string, direction: 'ltr' | 'rtl', source: string, pound: string | null): string {
  let out = '';
  for (const node of nodes) {
    switch (node.type) {
      case 'text':
        out += node.value;
        break;
      case 'pound':
        out += pound ?? '#';
        break;
      case 'arg': {
        const value = params[node.name];
        if (value === undefined) throw new MessageParamError(node.name, source);
        out += typeof value === 'number' ? formatNumber(value, locale) : isolate(value, direction);
        break;
      }
      case 'plural': {
        const value = params[node.name];
        if (value === undefined) throw new MessageParamError(node.name, source);
        const n = typeof value === 'number' ? value : Number(value);
        const category: PluralCategory = Number.isInteger(n) ? pluralCategory(languageOf(locale), n) : 'other';
        const body = node.cases.get(`=${n}`) ?? node.cases.get(category) ?? node.cases.get('other') ?? [];
        out += render(body, params, locale, direction, source, Number.isFinite(n) ? formatNumber(n, locale) : String(value));
        break;
      }
    }
  }
  return out;
}

/**
 * The message with its placeholders filled: numbers in the locale's digits, plural cases by exact
 * match then CLDR category then `other`, Latin text isolated in RTL messages (FR-018).
 * Throws MessageSyntaxError or MessageParamError.
 */
export function formatMessage(message: string, params: MessageParams, locale: string, direction: 'ltr' | 'rtl'): string {
  return render(parseMessage(message), params, locale, direction, message, null);
}

export { PLURAL_CATEGORIES };
