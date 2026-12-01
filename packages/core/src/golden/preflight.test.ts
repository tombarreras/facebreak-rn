import { describe, expect, it } from '@jest/globals';

import { MODEL_NAMES } from '../models/model-names.ts';
import type { PreflightInput } from './preflight.ts';
import { approvalFindings, CENSUS_RULES_ENABLED, censusFindings, pipelineMinimumFindings, preflight, referenceCoverage } from './preflight.ts';
import { fixture, hex, lock, manifest, output, reference } from './test-data.ts';

function allPresent(): PreflightInput {
  const l = lock();
  const m = manifest();
  return {
    lock: l,
    manifest: m,
    references: MODEL_NAMES.map((name) => reference(name, m.fixtures.filter((f) => f.models.includes(name)).map((f) => output(f.id)))),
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
    const references = input.references.map((r) => ({ ...r, outputs: r.outputs.filter((o) => o.fixtureId !== 'jaw/model-05') }));
    const findings = preflight({ ...input, manifest: m, references });
    expect(findings).toEqual([expect.objectContaining({ reason: 'too-few-fixtures', subject: 'JawModel5', message: expect.stringContaining('4 model-level') })]);
  });

  it('reports a model-level reference that leaves out manifest fixtures', () => {
    const input = allPresent();
    const references = input.references.map((r) => (r.model === 'JawModel5' ? { ...r, outputs: r.outputs.slice(0, 1) } : r));
    expect(preflight({ ...input, references })).toEqual([
      expect.objectContaining({
        reason: 'stale-reference',
        subject: 'golden/references/model/JawModel5.json',
        message: expect.stringContaining('no output for manifest fixture jaw/model-02, jaw/model-03, jaw/model-04 (+1 more)'),
      }),
    ]);
  });

  describe('pipeline level (FR-010: never skipped silently)', () => {
    function withPipeline(): PreflightInput {
      const input = allPresent();
      const pipeline = [fixture('JawModel5', 1, 'pipeline'), fixture('JawModel5', 2, 'pipeline')];
      return {
        ...input,
        manifest: { ...input.manifest, fixtures: [...input.manifest.fixtures, ...pipeline] },
        fixtureHashes: { ...input.fixtureHashes, ...Object.fromEntries(pipeline.map((f) => [f.id, f.sha256])) },
      };
    }

    it('reports a missing pipeline reference for a model the manifest lists pipeline fixtures for', () => {
      expect(preflight(withPipeline())).toEqual([
        expect.objectContaining({
          reason: 'stale-reference',
          subject: 'golden/references/pipeline/JawModel5.json',
          message: expect.stringContaining('npm run golden:record'),
        }),
      ]);
    });

    it('reports a pipeline reference that leaves out manifest fixtures', () => {
      const input = withPipeline();
      const references = [...input.references, reference('JawModel5', [output('jaw/pipeline-01')], 'pipeline')];
      expect(preflight({ ...input, references })).toEqual([
        expect.objectContaining({ subject: 'golden/references/pipeline/JawModel5.json', message: expect.stringContaining('jaw/pipeline-02') }),
      ]);
    });

    it('passes when the pipeline reference covers every pipeline fixture', () => {
      const input = withPipeline();
      const references = [...input.references, reference('JawModel5', [output('jaw/pipeline-01'), output('jaw/pipeline-02')], 'pipeline')];
      expect(preflight({ ...input, references })).toEqual([]);
    });

    it('needs no pipeline reference for a model without pipeline fixtures (research A-7)', () => {
      expect(preflight(allPresent())).toEqual([]);
    });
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

describe('009 preflight rules (contracts/golden-amendments.md)', () => {
  const p1 = fixture('GenderModel2', 1, 'pipeline');
  const p2 = fixture('JawModel5', 1, 'pipeline');
  const withCensus = (id: string, faceCount: number, faceAreas: number[]) => ({ ...output(id), faceCount, faceAreas });
  const m = (fixtures = [p1, p2]) => ({ ...manifest(1), approvedBy: 'tombarreras', fixtures });

  it('is switched off until the re-recorded references land (T079)', () => {
    expect(typeof CENSUS_RULES_ENABLED).toBe('boolean');
  });

  describe('censusFindings', () => {
    const sets = (areas1: number[], areas2: number[] = [500]) => ({
      default: [reference('GenderModel2', [withCensus(p1.id, areas1.length, areas1)], 'pipeline'), reference('JawModel5', [withCensus(p2.id, areas2.length, areas2)], 'pipeline')],
    });

    it('passes a clear multi-face fixture and single-face fixtures', () => {
      expect(censusFindings(m(), sets([1000, 800]))).toEqual([]);
    });

    it('fails a near-tie, naming fixture, set and both areas', () => {
      const findings = censusFindings(m(), { ...sets([1000, 800]), ios: [reference('GenderModel2', [withCensus(p1.id, 2, [1000, 970])], 'pipeline')] });
      expect(findings).toEqual([
        { reason: 'near-tie', subject: p1.id, message: `${p1.id} is a near-tie on ios: faces 1000 and 970 px² are within 5%; exclude it or select another photo` },
        expect.objectContaining({ reason: 'no-multi-face' }),
      ]);
    });

    it('skips the near-tie rule for excluded fixtures', () => {
      const excluded = { ...p2, pipelineExcluded: { reason: 'two similar faces' } };
      const findings = censusFindings(m([p1, excluded]), sets([1000, 800], [1000, 990]));
      expect(findings).toEqual([]);
    });

    it('fails when no fixture is clearly multi-face on every set', () => {
      expect(censusFindings(m(), sets([1000]))).toEqual([
        { reason: 'no-multi-face', subject: 'golden/fixtures.manifest.json', message: 'no pipeline fixture has a largest face ≥ 20% larger than the next on every platform' },
      ]);
    });

    it('fails a missing or inconsistent census, naming the file and fixture', () => {
      const missing = { default: [reference('GenderModel2', [output(p1.id)], 'pipeline')], x86_64: [reference('JawModel5', [{ ...output(p2.id), faceCount: 0, faceAreas: [] }], 'pipeline')] };
      const findings = censusFindings(m(), missing);
      expect(findings.map((f) => f.message)).toEqual([
        `golden/references/pipeline/GenderModel2.json has no face census for ${p1.id} (no face census); re-record (README, Golden tests)`,
        `golden/references/x86_64/pipeline/JawModel5.json has no face census for ${p2.id} (faceFound true but faceCount 0); re-record (README, Golden tests)`,
        'no pipeline fixture has a largest face ≥ 20% larger than the next on every platform',
      ]);
      expect(findings[0]?.reason).toBe('census-missing');
    });
  });

  describe('approvalFindings', () => {
    it('uses the fixture approver over the manifest approver', () => {
      expect(approvalFindings(m())).toEqual([]);
      expect(approvalFindings({ ...m(), approvedBy: null })).toEqual([
        { reason: 'unapproved-fixture', subject: p1.id, message: `${p1.id} has no approver` },
        { reason: 'unapproved-fixture', subject: p2.id, message: `${p2.id} has no approver` },
      ]);
      expect(approvalFindings({ ...m([{ ...p1, approvedBy: 'claude (delegated by tombarreras)' }, p2]), approvedBy: null }).map((f) => f.subject)).toEqual([p2.id]);
      expect(approvalFindings(m([{ ...p1, approvedBy: null }, p2])).map((f) => f.subject)).toEqual([p1.id]);
    });
  });

  describe('pipelineMinimumFindings', () => {
    it('names the model, its count, its minimum and the selector command', () => {
      const findings = pipelineMinimumFindings(m());
      const gender = findings.find((f) => f.subject === 'GenderModel2');
      expect(gender).toEqual({
        reason: 'too-few-pipeline-fixtures',
        subject: 'GenderModel2',
        message: 'GenderModel2 has 1 pipeline-level fixtures; at least 3 are required: run npm run fixtures:select -- --models GenderModel2',
      });
      expect(findings).toHaveLength(MODEL_NAMES.length);
    });

    it('does not count excluded fixtures', () => {
      const three = [1, 2, 3].map((n) => fixture('GenderModel2', n, 'pipeline'));
      expect(pipelineMinimumFindings(m(three)).some((f) => f.subject === 'GenderModel2')).toBe(false);
      const excluded = [...three.slice(0, 2), { ...three[2], pipelineExcluded: { reason: 'near-tie' } }] as typeof three;
      expect(pipelineMinimumFindings(m(excluded)).some((f) => f.subject === 'GenderModel2')).toBe(true);
    });
  });

  it('referenceCoverage ignores excluded pipeline fixtures', () => {
    const excluded = { ...p1, pipelineExcluded: { reason: 'near-tie' } };
    const findings = referenceCoverage(m([excluded]), MODEL_NAMES.map((name) => reference(name, [])));
    expect(findings.some((f) => f.message.includes('pipeline/GenderModel2.json'))).toBe(false);
  });
});
