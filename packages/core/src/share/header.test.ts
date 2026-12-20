// The share header (contracts/share-core.md § header.ts; FR-013; tasks T005).
import { describe, expect, it } from '@jest/globals';

import { CATALOGUE } from '../classifiers/catalogue.ts';
import { classifierName } from '../classifiers/definition.ts';
import { EN } from '../i18n/en.ts';
import { messagesFor, SHIPPED_LOCALE_TAGS } from '../i18n/locales.ts';
import { headerText, headerWords, SHARE_LOGO } from './header.ts';

const TEMPLATE = '{classifier} prediction brought to you by {logo}';

describe('headerText', () => {
  it.each(['en', 'es'] as const)('replaces both placeholders for every classifier (%s)', (locale) => {
    const messages = messagesFor(locale);
    for (const classifier of CATALOGUE) {
      const name = classifierName(classifier, messages);
      expect(name.startsWith('* ')).toBe(false);
      expect(headerText(TEMPLATE, name)).toBe(`${name} prediction brought to you by FaceBreak`);
    }
  });

  it('never translates the logo', () => {
    expect(SHARE_LOGO).toBe('FaceBreak');
    expect(headerText('{logo} presenta {classifier}', 'Edad')).toBe('FaceBreak presenta Edad');
  });

  it('rejects a name with the premium marker', () => {
    expect(() => headerText(TEMPLATE, '* Ancestry')).toThrow(/premium marker/);
    expect(() => headerWords(TEMPLATE, '* Ancestry')).toThrow(/premium marker/);
  });
});

describe('headerWords', () => {
  it('splits into words with the logo as its own italic word at the end', () => {
    const words = headerWords(TEMPLATE, classifierName(CATALOGUE.find((c) => c.id === 'eye-color')!, EN));
    expect(words.map((w) => w.text)).toEqual(['Eye', 'Color', 'prediction', 'brought', 'to', 'you', 'by', 'FaceBreak']);
    expect(words.filter((w) => w.italic)).toEqual([{ text: 'FaceBreak', italic: true, attached: false }]);
    expect(words.every((w) => !w.attached)).toBe(true);
  });

  it('keeps the logo at its template position when it comes first', () => {
    const words = headerWords('{logo} presenta la predicción de {classifier}', 'Edad');
    expect(words[0]).toEqual({ text: 'FaceBreak', italic: true, attached: false });
    expect(words.map((w) => w.text).join(' ')).toBe('FaceBreak presenta la predicción de Edad');
  });

  it('attaches text glued to a placeholder', () => {
    expect(headerWords('by {logo}.', 'Age')).toEqual([
      { text: 'by', italic: false, attached: false },
      { text: 'FaceBreak', italic: true, attached: false },
      { text: '.', italic: false, attached: true },
    ]);
  });
});

// 008 FR-005, FR-011: every locale's header is derived from its native fragments with `{classifier}`
// and `{logo}`, so the logo stays the untranslated FaceBreak wherever the language puts it.
describe('share.header in every shipped locale (008)', () => {
  it.each([...SHIPPED_LOCALE_TAGS])('%s has {classifier} and {logo} once and renders FaceBreak', (tag) => {
    const messages = messagesFor(tag);
    const template = messages('share.header');
    expect(template.match(/\{classifier\}/g)).toHaveLength(1);
    expect(template.match(/\{logo\}/g)).toHaveLength(1);
    const name = classifierName(CATALOGUE[0]!, messages);
    const text = headerText(template, name);
    expect(text).toContain(SHARE_LOGO);
    expect(text).toContain(name);
    expect(headerWords(template, name).filter((w) => w.italic).map((w) => w.text)).toEqual([SHARE_LOGO]);
  });
});
