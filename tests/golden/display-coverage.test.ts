// Guards on the display goldens themselves (003 contracts/display-goldens.md § Gate; SC-001, SC-002):
// the cases follow the 001 references and the generator, the recorded files follow the cases, and
// the cases reach every Appendix A table entry and A.10 name and every classifier in both locales.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { ReferenceFile } from '@facebreak/core';
import {
  CATALOGUE,
  CLASSIFIER_TEXT,
  COMPOUNDS,
  EN_MESSAGES,
  formatFloat32,
  MODEL_LABELS,
  PAIR_GROUPS,
  parseDisplayCases,
  parseDisplayOutputs,
  parseModelsLock,
  PRIMARY_NAMES,
  resultKey,
} from '@facebreak/core';

import { displayCasesText } from '../../scripts/golden/display-cases.ts';
import { readReferences } from '../../scripts/verify/checks/golden-inputs.ts';

const repoRoot = resolve(__dirname, '..', '..');
const readText = (name: string) => readFileSync(join(repoRoot, 'golden', 'display', name), 'utf8').replace(/\r\n/g, '\n');
const cases = parseDisplayCases(JSON.parse(readText('cases.json'))).cases;
const outputs = CATALOGUE.flatMap((c) => parseDisplayOutputs(JSON.parse(readText(`${c.id}.json`)), cases).outputs);
const enLines = outputs.filter((o) => o.locale === 'en-US').flatMap((o) => o.nativeLines);
const NEVER_NAMED_FEATURES = ['Clear', 'Medium Eyebrows', 'No Eyebrows'];
const en = (name: string) => EN_MESSAGES[resultKey(name)] ?? `(missing ${name})`;

describe('display golden coverage', () => {
  it('cases.json equals a fresh generation from the committed references (stale cases fail)', () => {
    expect(readText('cases.json') === displayCasesText(repoRoot)).toBe(true);
  });

  it('has a case with identical float32 scores for every model-level and default-set pipeline reference row with a face', () => {
    const lock = parseModelsLock(JSON.parse(readFileSync(join(repoRoot, 'golden', 'models.lock.json'), 'utf8')));
    const references: ReferenceFile[] = readReferences(repoRoot, lock, 'default');
    const missing: string[] = [];
    for (const reference of references) {
      for (const row of reference.outputs.filter((o) => o.faceFound)) {
        const found = cases.find((c) => c.source === reference.level && c.fixtureId === row.fixtureId && c.vectors[reference.model] !== undefined);
        const vector = found?.vectors[reference.model] ?? [];
        const same = vector.length > 0 && vector.every(([label, score]) => score === formatFloat32(row.scores[label] ?? 0));
        if (!same) missing.push(`${reference.level} ${reference.model} ${row.fixtureId}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every recorded file matches cases.json one to one', () => {
    expect(outputs).toHaveLength(cases.length);
  });

  it('every classifier has en-US and es cases, with both forms for gendered ones (SC-001)', () => {
    for (const c of CATALOGUE) {
      const own = cases.filter((x) => x.classifier === c.id);
      expect(own.some((x) => x.locale === 'en-US')).toBe(true);
      expect(own.some((x) => x.locale === 'es' && x.form === 'masculine')).toBe(true);
      expect(own.some((x) => x.locale === 'es' && x.form === 'feminine')).toBe(c.gendered);
    }
  });

  it('reaches every A.7.1 and A.7.2 hair colour name (SC-002)', () => {
    const names = [...[...PRIMARY_NAMES.values()].flatMap((m) => [...m.values()]), ...PAIR_GROUPS.flatMap((g) => g.partners.map((p) => p.name))];
    expect(names.filter((name) => !enLines.some((line) => line.startsWith(`${en(name)} (`)))).toEqual([]);
  });

  it('reaches every A.8.1 hair style compound (SC-002)', () => {
    const names = [...COMPOUNDS.values()].flatMap((m) => [...m.values()]);
    expect(names.filter((name) => !enLines.some((line) => line.startsWith(`${en(name)} (`)))).toEqual([]);
  });

  it('reaches the A.10 name of every model label (SC-002)', () => {
    const missing: string[] = [];
    for (const c of CATALOGUE) {
      for (const { model } of c.models) {
        for (const label of MODEL_LABELS[model]) {
          const entry = CLASSIFIER_TEXT.get(label);
          // Labels with no A.10 entry, and the ones Physical Features always drops (A.9), are never named.
          if (!entry || (c.id === 'physical-features' && NEVER_NAMED_FEATURES.includes(label))) continue;
          const text = en(entry.gendered ? `${entry.name}_masculine` : entry.name);
          if (!enLines.some((line) => line.includes(text))) missing.push(`${model} ${label} → ${text}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
