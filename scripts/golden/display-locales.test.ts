// `golden:display-locales` (008 US6; tasks T112): deterministic per-locale display goldens with both
// forms for gendered cases and identical output elsewhere.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { LOCALES } from '@facebreak/core';

import { displayLocaleFile, genderedLocaleTags, GENDERED_CASES_PER_CLASSIFIER, readDisplayCases, renderCase, run, serializeDisplayLocaleFile } from './display-locales.ts';

const repoRoot = resolve(__dirname, '..', '..');
const cases = readDisplayCases(repoRoot);

describe('golden:display-locales', () => {
  it('covers exactly the locales with gendered forms, Italian and Arabic among them, English and Swedish not', () => {
    const tags = genderedLocaleTags();
    expect(tags.every((t) => LOCALES[t].genderedForms)).toBe(true);
    expect(tags).toEqual(expect.arrayContaining(['it', 'ar', 'es', 'fr']));
    expect(tags).not.toContain('en');
    expect(tags).not.toContain('sv');
  });

  it('keeps feminine and masculine for gendered cases, which differ, and one shared case per classifier', () => {
    const file = displayLocaleFile(cases, 'it');
    expect(file.locale).toBe('it');
    const byClassifier = new Map<string, typeof file.outputs>();
    for (const o of file.outputs) byClassifier.set(o.classifier, [...(byClassifier.get(o.classifier) ?? []), o]);
    const emotions = byClassifier.get('emotions') ?? [];
    const feminine = emotions.filter((o) => o.form === 'feminine');
    expect(feminine.length).toBeGreaterThan(0);
    expect(feminine.length).toBeLessThanOrEqual(GENDERED_CASES_PER_CLASSIFIER);
    for (const f of feminine) {
      const m = emotions.find((o) => o.id === f.id && o.form === 'masculine');
      expect(m?.lines).not.toEqual(f.lines);
    }
    for (const [, outputs] of byClassifier) expect(outputs.filter((o) => !outputs.some((x) => x.id === o.id && x.form !== o.form)).length).toBeLessThanOrEqual(1);
  });

  it('renders the case vectors with the core rule in the locale', () => {
    const c = cases.find((x) => x.classifier === 'age' && x.locale === 'en-US');
    if (!c) throw new Error('no age case');
    expect(renderCase(c, 'it', 'masculine')[0]).toMatch(/^Età apparente: /);
  });

  it('is deterministic and --check reports nothing after a write', () => {
    expect(serializeDisplayLocaleFile(displayLocaleFile(cases, 'fr'))).toBe(serializeDisplayLocaleFile(displayLocaleFile(cases, 'fr')));
    const tmp = mkdtempSync(join(tmpdir(), 'display-locales-'));
    try {
      cpSync(join(repoRoot, 'golden', 'display', 'cases.json'), join(tmp, 'golden', 'display', 'cases.json'), { recursive: true });
      expect(run(tmp, true)).toEqual(genderedLocaleTags().map((t) => `${t}.json`).sort());
      run(tmp, false);
      expect(run(tmp, true)).toEqual([]);
      const first = readFileSync(join(tmp, 'golden', 'display', 'locales', 'it.json'), 'utf8');
      run(tmp, false);
      expect(readFileSync(join(tmp, 'golden', 'display', 'locales', 'it.json'), 'utf8')).toBe(first);
      writeFileSync(join(tmp, 'golden', 'display', 'locales', 'xx.json'), '{}\n');
      expect(run(tmp, true)).toEqual(['xx.json']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
