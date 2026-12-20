// Gendered-locale display goldens (008 US6, FR-020, FR-021; 003 A-6; tasks T112): the committed
// golden/display/locales/<tag>.json files equal a fresh render of the display cases with the core rules,
// one file per locale with gendered forms and no other file.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { displayLocaleTexts, genderedLocaleTags, readDisplayCases } from '../../../scripts/golden/display-locales.ts';

const repoRoot = resolve(__dirname, '..', '..', '..');
const dir = join(repoRoot, 'golden', 'display', 'locales');
const texts = displayLocaleTexts(readDisplayCases(repoRoot));

describe('gendered locale display goldens (US6)', () => {
  it('has exactly one file per gendered locale', () => {
    expect(readdirSync(dir).filter((n) => n.endsWith('.json')).sort()).toEqual(genderedLocaleTags().map((t) => `${t}.json`).sort());
  });

  it.each(genderedLocaleTags())('%s equals a fresh core render', (tag) => {
    const committed = readFileSync(join(dir, `${tag}.json`), 'utf8').replace(/\r\n/g, '\n');
    expect(committed).toBe(texts.get(`${tag}.json`));
  });
});
