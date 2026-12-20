import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { ReferenceFile } from '@facebreak/core';
import { messagesFor } from '@facebreak/core';

import { EXPECTED_LINES_PATH, type ExpectedLines, expectedLinesText, runE2eLines, STILL_FLOW_LINES, stillLines } from './e2e-lines.ts';
import { readGoldenFiles } from '../verify/checks/golden-inputs.ts';

const repoRoot = resolve(__dirname, '..', '..');

describe('golden:e2e-lines (003 T060)', () => {
  let root: string;
  beforeEach(() => {
    // A copy of the golden inputs (lock, manifest, references); model and fixture files are not needed.
    root = mkdtempSync(join(tmpdir(), 'facebreak-e2e-lines-'));
    cpSync(join(repoRoot, 'golden'), join(root, 'golden'), { recursive: true });
    mkdirSync(join(root, 'e2e', 'flows'), { recursive: true });
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('writes e2e/flows/expected-lines.json, byte-identical on a second run', () => {
    const log: string[] = [];
    expect(runE2eLines(root, false, (l) => log.push(l))).toBe(0);
    const first = readFileSync(join(root, ...EXPECTED_LINES_PATH), 'utf8');
    expect(runE2eLines(root, false, () => undefined)).toBe(0);
    expect(readFileSync(join(root, ...EXPECTED_LINES_PATH), 'utf8')).toBe(first);
    expect(log).toEqual(['golden:e2e-lines: wrote e2e/flows/expected-lines.json']);
  });

  it('--check passes on a fresh file (CRLF or LF) and fails on a stale or missing one', () => {
    const log: string[] = [];
    expect(runE2eLines(root, true, (l) => log.push(l))).toBe(1);
    const path = join(root, ...EXPECTED_LINES_PATH);
    writeFileSync(path, expectedLinesText(root));
    expect(runE2eLines(root, true, (l) => log.push(l))).toBe(0);
    writeFileSync(path, expectedLinesText(root).replace(/\n/g, '\r\n'));
    expect(runE2eLines(root, true, (l) => log.push(l))).toBe(0);
    writeFileSync(path, expectedLinesText(root).replace('"version": 1', '"version": 2'));
    expect(runE2eLines(root, true, (l) => log.push(l))).toBe(1);
    expect(log.filter((l) => l.includes('stale'))).toHaveLength(2);
  });

  it('names every catalogue classifier and both Spanish fixtures, with exact or " (" prefix lines', () => {
    const lines = JSON.parse(expectedLinesText(root)) as ExpectedLines;
    expect(Object.keys(lines.classifiers)).toHaveLength(11);
    expect(lines.classifiers['physical-features']).toMatchObject({ patternOnly: true });
    for (const entry of Object.values(lines.classifiers)) {
      if ('patternOnly' in entry) continue;
      expect(entry.en.exact || entry.en.text.endsWith(' (')).toBe(true);
    }
    expect(lines.spanish.female.feminine).toBeDefined();
    // Research A-31: the Spanish fixtures have a clear GenderModel2 margin; the Gender lines are prefixes.
    expect(lines.spanish.female.fixture).not.toBe('character/pipeline-02');
    expect(lines.spanish.female.gender).toEqual({ text: 'Femenina (', exact: false });
    expect(lines.spanish.male.gender).toEqual({ text: 'Masculino (', exact: false });
    expect(lines.spanish.female.fixture).not.toBe(lines.spanish.male.fixture);
  });

  // 008 contracts/test-launch.md: the ja, ar and it flows' Age and Emotions lines.
  it('computes the locale flows\' lines in ja, ar and it (008 T041, T059, T113)', () => {
    const lines = JSON.parse(expectedLinesText(root)) as ExpectedLines;
    expect(Object.keys(lines.locales)).toEqual(['ja', 'ar', 'it']);
    const age = (tag: 'ja' | 'ar' | 'it') => messagesFor(tag)('result.age.single', { age: 100 });
    for (const tag of ['ja', 'ar', 'it'] as const) {
      const entry = lines.locales[tag];
      const ageParity = lines.classifiers.age;
      expect(entry?.age).toEqual({ fixture: ageParity && 'fixture' in ageParity ? ageParity.fixture : '', line: { text: age(tag), exact: true } });
      expect(entry?.emotions?.fixture).toBe(lines.spanish.female.fixture);
      expect(entry?.emotions?.line.text.endsWith(' (')).toBe(true);
    }
    expect(lines.locales.ja?.age?.line.text).toBe('見た目の年齢： 100');
    // Italian is gendered: the female fixture gives the feminine Emotions wording (US6 AC1).
    expect(lines.locales.it?.emotions?.line.text).toBe('Arrabbiata (');
    // CLDR 49: ar uses Latin digits (research A-30).
    expect(lines.locales.ar?.age?.line.text).toContain('100');
  });

  it('still mode: one run on the full image, the single-frame line of the recorded scores (004 T023)', () => {
    const lines = JSON.parse(expectedLinesText(root)) as ExpectedLines;
    expect(Object.keys(lines.still)).toEqual(STILL_FLOW_LINES.map((l) => l.flow));
    // Research A-CI-2: the Emotions label on the still screen is not the references' label.
    expect(lines.still['still-capture']).toMatchObject({ classifier: 'emotions', fixture: 'emotions/pipeline-03', patternOnly: true });
    const age = lines.still['still-gallery'];
    // Age's number differs between sets: the flow asserts its pattern (Apparent age.*).
    expect(age && 'en' in age ? age.en.text : 'Apparent age').toMatch(/^Apparent age/);
  });

  it('still mode follows the scores: no averaging with anything earlier, one set disagreeing makes it pattern-only', () => {
    const sets = Object.values(readGoldenFiles(root).referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
    const swap = (set: readonly ReferenceFile[], winner: string) =>
      set.map((r) =>
        r.model !== 'EmotionsModel1600' || r.level !== 'pipeline'
          ? r
          : { ...r, outputs: r.outputs.map((o) => (o.fixtureId === 'emotions/pipeline-03' ? { ...o, scores: { ...Object.fromEntries(Object.keys(o.scores).map((k) => [k, 0.01])), [winner]: 0.9 } } : o)) },
      );
    const flows = [{ flow: 'emotions-still', classifier: 'emotions', fixture: 'emotions/pipeline-03' }];
    const sad = stillLines(sets.map((s) => swap(s, 'Sad')), flows);
    expect(sad['emotions-still']).toMatchObject({ en: { text: 'Sad (', exact: false } });
    const split = stillLines([swap(sets[0] ?? [], 'Happy'), swap(sets[0] ?? [], 'Sad')], flows);
    expect(split['emotions-still']).toMatchObject({ patternOnly: true });
  });

  it('the committed file is current', () => {
    expect(runE2eLines(repoRoot, true, () => undefined)).toBe(0);
  });
});
