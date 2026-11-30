import { describe, expect, it } from '@jest/globals';

import { round6, toCanonicalJson } from './canonical-json.ts';
import { parseFixtureManifest, parseModelsLock, parseReferenceFile } from './schemas.ts';
import { lock, manifest, output, reference } from './test-data.ts';

describe('toCanonicalJson', () => {
  const ref = reference('JawModel5', [output('jaw/model-02', { A: 0.1234567, B: 0.7, C: 1 / 3 }), output('jaw/model-01')]);

  it('uses 2-space indents and a trailing newline', () => {
    const text = toCanonicalJson('reference', ref);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.split('\n')[1]).toBe('  "version": 1,');
  });

  it('writes keys in the fixed contract order, whatever the input order', () => {
    const shuffled = Object.fromEntries(Object.entries(ref).reverse()) as unknown as typeof ref;
    const keys = Object.keys(JSON.parse(toCanonicalJson('reference', shuffled)) as object);
    expect(keys).toEqual(['version', 'model', 'level', 'modelSha256', 'recordedAt', 'recorder', 'runtimeVersion', 'device', 'outputs']);
    const outputKeys = Object.keys((JSON.parse(toCanonicalJson('reference', ref)) as { outputs: object[] }).outputs[0] ?? {});
    expect(outputKeys).toEqual(['fixtureId', 'inputSha256', 'faceFound', 'topLabels', 'scores']);
  });

  it('rounds numbers to 6 decimals and keeps score keys in label order', () => {
    const parsed = JSON.parse(toCanonicalJson('reference', ref)) as { outputs: { scores: Record<string, number> }[] };
    expect(parsed.outputs[1]?.scores).toEqual({ A: 0.123457, B: 0.7, C: 0.333333 });
    expect(Object.keys(parsed.outputs[1]?.scores ?? {})).toEqual(['A', 'B', 'C']);
    expect(round6(-0.0000001)).toBe(0);
  });

  it('sorts outputs by fixtureId, models by name and fixtures by id', () => {
    const refJson = JSON.parse(toCanonicalJson('reference', ref)) as { outputs: { fixtureId: string }[] };
    expect(refJson.outputs.map((o) => o.fixtureId)).toEqual(['jaw/model-01', 'jaw/model-02']);
    const l = lock();
    const lockJson = JSON.parse(toCanonicalJson('lock', { ...l, models: [...l.models].reverse() })) as { models: { name: string }[] };
    expect(lockJson.models.map((m) => m.name)).toEqual(l.models.map((m) => m.name));
    const m = manifest();
    const manJson = JSON.parse(toCanonicalJson('manifest', { ...m, fixtures: [...m.fixtures].reverse() })) as { fixtures: { id: string }[] };
    expect(manJson.fixtures.map((f) => f.id)).toEqual(m.fixtures.map((f) => f.id));
  });

  it('round-trips stably and validates', () => {
    const once = toCanonicalJson('reference', ref);
    const twice = toCanonicalJson('reference', parseReferenceFile(JSON.parse(once)));
    expect(twice).toBe(once);
    expect(toCanonicalJson('lock', parseModelsLock(JSON.parse(toCanonicalJson('lock', lock()))))).toBe(toCanonicalJson('lock', lock()));
    expect(toCanonicalJson('manifest', parseFixtureManifest(JSON.parse(toCanonicalJson('manifest', manifest()))))).toBe(
      toCanonicalJson('manifest', manifest()),
    );
  });
});

describe('toCanonicalJson and the 009 fields', () => {
  it('keeps the face census of pipeline outputs, after faceFound', () => {
    const out = { ...output('jaw/pipeline-01'), faceCount: 2, faceAreas: [900, 400] };
    const text = toCanonicalJson('reference', reference('JawModel5', [out], 'pipeline'));
    const written = (JSON.parse(text) as { outputs: Record<string, unknown>[] }).outputs[0] ?? {};
    expect(Object.keys(written)).toEqual(['fixtureId', 'inputSha256', 'faceFound', 'faceCount', 'faceAreas', 'topLabels', 'scores']);
    expect(written.faceAreas).toEqual([900, 400]);
  });

  it('keeps per-fixture approvedBy and pipelineExcluded, and writes nothing for absent fields', () => {
    const m = manifest();
    const fixtures = m.fixtures.map((f, i) => (i === 0 ? { ...f, approvedBy: 'claude (delegated by tombarreras)' } : f));
    const parsed = JSON.parse(toCanonicalJson('manifest', { ...m, fixtures })) as { fixtures: Record<string, unknown>[] };
    expect(parsed.fixtures[0]?.approvedBy).toBe('claude (delegated by tombarreras)');
    expect(parsed.fixtures[1]).not.toHaveProperty('approvedBy');
    expect(parsed.fixtures[1]).not.toHaveProperty('pipelineExcluded');
  });
});
