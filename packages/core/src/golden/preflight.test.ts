import { describe, expect, it } from '@jest/globals';

import { MODEL_NAMES, MODEL_SLUGS } from '../models/model-names.ts';
import type { PreflightInput } from './preflight.ts';
import { preflight } from './preflight.ts';
import { hex, lock, manifest, output, reference } from './test-data.ts';

function allPresent(): PreflightInput {
  const l = lock();
  const m = manifest();
  return {
    lock: l,
    manifest: m,
    references: MODEL_NAMES.map((name) => reference(name, [output(`${MODEL_SLUGS[name]}/model-01`)])),
    modelHashes: Object.fromEntries(l.models.map((model) => [model.name, model.sha256])),
    fixtureHashes: Object.fromEntries(m.fixtures.map((f) => [f.id, f.sha256])),
  };
}

describe('preflight', () => {
  it('finds nothing when every model, fixture and reference is present and current', () => {
    expect(preflight(allPresent())).toEqual([]);
  });

  it('reports a missing model with the assets:fetch fix', () => {
    const input = allPresent();
    const findings = preflight({ ...input, modelHashes: { ...input.modelHashes, JawModel5: undefined } });
    expect(findings).toEqual([
      expect.objectContaining({ reason: 'model-missing', subject: 'assets/models/JawModel5.tflite', message: expect.stringContaining('npm run assets:fetch') }),
    ]);
  });

  it('reports a model checksum mismatch with the assets:fetch fix', () => {
    const input = allPresent();
    const [f] = preflight({ ...input, modelHashes: { ...input.modelHashes, AgeModel5: hex('e') } });
    expect(f).toMatchObject({ reason: 'model-checksum-mismatch', message: expect.stringContaining('npm run assets:fetch') });
  });

  it('reports missing and mismatched fixtures', () => {
    const input = allPresent();
    const findings = preflight({ ...input, fixtureHashes: { ...input.fixtureHashes, 'jaw/model-01': undefined, 'age/model-02': hex('1') } });
    expect(findings.map((f) => f.reason).sort()).toEqual(['fixture-checksum-mismatch', 'fixture-missing']);
    expect(findings.every((f) => f.message.includes('npm run assets:fetch'))).toBe(true);
  });

  it('reports a stale reference when its modelSha256 differs from the lock, with the golden:record fix', () => {
    const input = allPresent();
    const references = input.references.map((r) => (r.model === 'JawModel5' ? { ...r, modelSha256: hex('7') } : r));
    const [f] = preflight({ ...input, references });
    expect(f).toMatchObject({
      reason: 'stale-reference',
      subject: 'golden/references/model/JawModel5.json',
      message: expect.stringContaining('npm run golden:record'),
    });
  });

  it('reports a missing model-level reference file', () => {
    const input = allPresent();
    const [f] = preflight({ ...input, references: input.references.filter((r) => r.model !== 'GenderModel2') });
    expect(f).toMatchObject({ subject: 'golden/references/model/GenderModel2.json', message: expect.stringContaining('golden:record') });
  });

  it('requires at least 5 model-level fixtures per model (SC-002)', () => {
    const input = allPresent();
    const m = { ...input.manifest, fixtures: input.manifest.fixtures.filter((f) => f.id !== 'jaw/model-05') };
    const findings = preflight({ ...input, manifest: m });
    expect(findings).toEqual([expect.objectContaining({ reason: 'too-few-fixtures', subject: 'JawModel5', message: expect.stringContaining('4 model-level') })]);
  });

  it('reports a reference fixtureId that is not in the manifest', () => {
    const input = allPresent();
    const references = input.references.map((r) => (r.model === 'JawModel5' ? { ...r, outputs: [...r.outputs, output('jaw/model-99')] } : r));
    expect(preflight({ ...input, references })).toEqual([expect.objectContaining({ reason: 'unknown-fixture', message: expect.stringContaining('jaw/model-99') })]);
  });

  it('never returns a skip: an empty asset set gives failures', () => {
    const input = allPresent();
    const findings = preflight({ ...input, modelHashes: {}, fixtureHashes: {} });
    expect(findings.filter((f) => f.reason === 'model-missing')).toHaveLength(14);
    expect(findings.filter((f) => f.reason === 'fixture-missing')).toHaveLength(70);
  });
});
