// Canonical JSON for committed golden files (contracts/golden-formats.md): 2-space indent, fixed
// key order, numbers rounded to 6 decimals, arrays sorted as stated, trailing newline.
import type { Fixture, FixtureManifest, ModelFile, ModelsLock, ReferenceFile, ReferenceOutput } from './schemas.ts';

export function round6(n: number): number {
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
}

const byString = <T>(key: (t: T) => string) => (a: T, b: T) => {
  const ka = key(a);
  const kb = key(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
};

function roundScores(scores: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [label, score] of Object.entries(scores)) out[label] = round6(score);
  return out;
}

function modelFile(m: ModelFile) {
  return {
    name: m.name,
    fileName: m.fileName,
    sha256: m.sha256,
    sizeBytes: m.sizeBytes,
    cropMode: m.cropMode,
    premium: m.premium,
    labels: [...m.labels],
  };
}

function fixture(f: Fixture) {
  return {
    id: f.id,
    level: f.level,
    models: [...f.models],
    origin: { folder: f.origin.folder, fileName: f.origin.fileName, license: f.origin.license },
    file: f.file,
    sha256: f.sha256,
    width: f.width,
    height: f.height,
    // 009 additions, written only when present (contracts/golden-amendments.md).
    ...(f.approvedBy !== undefined ? { approvedBy: f.approvedBy } : {}),
    ...(f.pipelineExcluded !== undefined ? { pipelineExcluded: { reason: f.pipelineExcluded.reason } } : {}),
    ...(f.property !== undefined ? { property: { ...f.property } } : {}),
    ...(f.purpose !== undefined ? { purpose: f.purpose } : {}),
    ...(f.sharesFileWith !== undefined ? { sharesFileWith: f.sharesFileWith } : {}),
  };
}

function output(o: ReferenceOutput) {
  return {
    fixtureId: o.fixtureId,
    inputSha256: o.inputSha256,
    faceFound: o.faceFound,
    // 009 face census (pipeline level), written only when present.
    ...(o.faceCount !== undefined ? { faceCount: o.faceCount } : {}),
    ...(o.faceAreas !== undefined ? { faceAreas: [...o.faceAreas] } : {}),
    topLabels: [...o.topLabels],
    scores: roundScores(o.scores),
  };
}

export type CanonicalKind = 'lock' | 'manifest' | 'reference';

function normalize(kind: CanonicalKind, value: ModelsLock | FixtureManifest | ReferenceFile): unknown {
  switch (kind) {
    case 'lock': {
      const v = value as ModelsLock;
      return {
        version: v.version,
        source: { repo: v.source.repo, commit: v.source.commit },
        models: [...v.models].sort(byString((m) => m.name)).map(modelFile),
      };
    }
    case 'manifest': {
      const v = value as FixtureManifest;
      return {
        version: v.version,
        dataset: v.dataset,
        selectedAt: v.selectedAt,
        approvedBy: v.approvedBy,
        privateSource: { repo: v.privateSource.repo, path: v.privateSource.path },
        fixtures: [...v.fixtures].sort(byString((f) => f.id)).map(fixture),
      };
    }
    case 'reference': {
      const v = value as ReferenceFile;
      return {
        version: v.version,
        model: v.model,
        level: v.level,
        modelSha256: v.modelSha256,
        recordedAt: v.recordedAt,
        recorder: v.recorder,
        runtimeVersion: v.runtimeVersion,
        device: v.device,
        outputs: [...v.outputs].sort(byString((o) => o.fixtureId)).map(output),
      };
    }
  }
}

export function toCanonicalJson(kind: 'lock', value: ModelsLock): string;
export function toCanonicalJson(kind: 'manifest', value: FixtureManifest): string;
export function toCanonicalJson(kind: 'reference', value: ReferenceFile): string;
export function toCanonicalJson(kind: CanonicalKind, value: ModelsLock | FixtureManifest | ReferenceFile): string {
  return `${JSON.stringify(normalize(kind, value), null, 2)}\n`;
}
