import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { generateFixtureMap } from './generate-map.ts';

const repoRoot = resolve(__dirname, '..', '..');
const STILL_IDS = ['still/corrupt', ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `still/exif-${n}`), 'still/transparent'];

describe('scripts/fixtures/generate-map.ts', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-map-'));
    cpSync(join(repoRoot, 'fixtures', 'synthetic'), join(root, 'fixtures', 'synthetic'), { recursive: true });
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const generated = () => readFileSync(join(root, 'src', 'testing', 'fixtures.generated.ts'), 'utf8');

  it('writes one require() per frame of every synthetic fixture, keyed by fixture ID, in frame order', () => {
    const entries = generateFixtureMap(root);
    expect(entries.map((e) => e.id).filter((id) => id.startsWith('synthetic/'))).toEqual(['synthetic/checkerboard', 'synthetic/gradient', 'synthetic/sequence-3']);
    const text = generated();
    expect(text).toContain('"synthetic/gradient": [require("../../fixtures/synthetic/gradient.png") as number]');
    expect(text).toContain(
      '"synthetic/sequence-3": [require("../../fixtures/synthetic/sequence-3/frame-1.png") as number, ' +
        'require("../../fixtures/synthetic/sequence-3/frame-2.png") as number, ' +
        'require("../../fixtures/synthetic/sequence-3/frame-3.png") as number]',
    );
    expect(text.match(/require\(/g)).toHaveLength(5 + STILL_IDS.length - 1);
  });

  // 004 research §11, tasks T021: the synthetic stills, each keeping its file extension.
  it('maps the synthetic stills with their own extensions', () => {
    const entries = generateFixtureMap(root);
    expect(entries.map((e) => e.id).filter((id) => id.startsWith('still/'))).toEqual(STILL_IDS);
    const text = generated();
    for (let n = 1; n <= 8; n++) expect(text).toContain(`"still/exif-${n}": [require("../../fixtures/synthetic/still/exif-${n}.jpg") as number]`);
    // Metro refuses an undecodable image asset, so the corrupt JPEG's bytes are inline (research A-29).
    expect(text).not.toContain('still/corrupt.jpg');
    const corrupt = readFileSync(join(root, 'fixtures', 'synthetic', 'still', 'corrupt.jpg')).toString('base64');
    expect(text).toContain(`"still/corrupt": { extension: "jpg", base64: ${JSON.stringify(corrupt)} }`);
    expect(text).toContain('"still/transparent": [require("../../fixtures/synthetic/still/transparent.png") as number]');
  });

  it('is deterministic', () => {
    generateFixtureMap(root);
    const first = generated();
    generateFixtureMap(root);
    expect(generated()).toBe(first);
  });

  it('maps the private stills still/two-faces and still/50mp when present', () => {
    mkdirSync(join(root, 'golden'));
    writeFileSync(
      join(root, 'golden', 'fixtures.manifest.json'),
      JSON.stringify({
        fixtures: [
          { id: 'still/two-faces', file: 'still/two-faces.jpg' },
          { id: 'still/50mp', file: 'still/50mp.jpg' },
        ],
      }),
    );
    mkdirSync(join(root, 'fixtures', 'private', 'still'), { recursive: true });
    writeFileSync(join(root, 'fixtures', 'private', 'still', 'two-faces.jpg'), 'jpg');
    writeFileSync(join(root, 'fixtures', 'private', 'still', '50mp.jpg'), 'jpg');
    generateFixtureMap(root);
    expect(generated()).toContain('"still/two-faces": [require("../../fixtures/private/still/two-faces.jpg") as number]');
    expect(generated()).toContain('"still/50mp": [require("../../fixtures/private/still/50mp.jpg") as number]');
  });

  it('skips the private stills when they are absent (no private assets)', () => {
    const entries = generateFixtureMap(root);
    expect(entries.map((e) => e.id)).not.toContain('still/two-faces');
    expect(entries.map((e) => e.id)).not.toContain('still/50mp');
  });

  // 009 FR-010: the release guard looks for this marker in the test and production bundles.
  it('puts the FACEBREAK_TEST_ASSET_MAP marker into both maps as a runtime string value', () => {
    generateFixtureMap(root);
    for (const file of ['fixtures.generated.ts', 'models.generated.ts']) {
      const text = readFileSync(join(root, 'src', 'testing', file), 'utf8');
      expect(text).toContain("export const TEST_ASSET_MAP_MARKER = \"FACEBREAK_TEST_ASSET_MAP\";");
    }
  });

  it('still writes the synthetic entries when fixtures/private/ is missing', () => {
    mkdirSync(join(root, 'golden'));
    writeFileSync(
      join(root, 'golden', 'fixtures.manifest.json'),
      JSON.stringify({ fixtures: [{ id: 'jaw/model-01', file: 'jaw/model-01.png' }] }),
    );
    const entries = generateFixtureMap(root);
    expect(entries.map((e) => e.id)).not.toContain('jaw/model-01');
    expect(entries).toHaveLength(3 + STILL_IDS.length);
  });

  it('adds every private fixture whose file is present', () => {
    mkdirSync(join(root, 'golden'));
    writeFileSync(
      join(root, 'golden', 'fixtures.manifest.json'),
      JSON.stringify({
        fixtures: [
          { id: 'jaw/model-01', file: 'jaw/model-01.png' },
          { id: 'jaw/model-02', file: 'jaw/model-02.png' },
        ],
      }),
    );
    mkdirSync(join(root, 'fixtures', 'private', 'jaw'), { recursive: true });
    writeFileSync(join(root, 'fixtures', 'private', 'jaw', 'model-01.png'), 'png');
    const entries = generateFixtureMap(root);
    expect(entries.map((e) => e.id)).toContain('jaw/model-01');
    expect(entries.map((e) => e.id)).not.toContain('jaw/model-02');
    expect(generated()).toContain('"jaw/model-01": [require("../../fixtures/private/jaw/model-01.png") as number]');
  });
});

describe('src/testing/models.generated.ts', () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'facebreak-models-map-'));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const models = () => readFileSync(join(root, 'src', 'testing', 'models.generated.ts'), 'utf8');
  const appModels = () => readFileSync(join(root, 'src', 'adapters', 'models', 'bundled-models.generated.ts'), 'utf8');

  it('writes one require() per assets/models/*.tflite, keyed by model name', () => {
    mkdirSync(join(root, 'assets', 'models'), { recursive: true });
    writeFileSync(join(root, 'assets', 'models', 'JawModel5.tflite'), 'x');
    writeFileSync(join(root, 'assets', 'models', 'AgeModel5.tflite'), 'x');
    writeFileSync(join(root, 'assets', 'models', 'notes.txt'), 'x');
    generateFixtureMap(root);
    expect(models()).toContain('"AgeModel5": require("../../assets/models/AgeModel5.tflite") as number,');
    expect(models()).toContain('"JawModel5": require("../../assets/models/JawModel5.tflite") as number,');
    expect(models().match(/require\(/g)).toHaveLength(2);
  });

  it('writes an empty map, not a crash, when assets/models/ is missing', () => {
    expect(() => generateFixtureMap(root)).not.toThrow();
    expect(models()).toContain('export const MODEL_ASSETS');
    expect(models()).not.toContain('require(');
    expect(appModels()).toContain('export const BUNDLED_MODELS');
    expect(appModels()).not.toContain('require(');
  });

  // 002 research A-26: the live screen loads its models from a map every variant bundles.
  it('writes the app model map with the same models and no test-only marker', () => {
    mkdirSync(join(root, 'assets', 'models'), { recursive: true });
    writeFileSync(join(root, 'assets', 'models', 'AgeModel5.tflite'), 'x');
    generateFixtureMap(root);
    expect(appModels()).toContain('"AgeModel5": require("../../../assets/models/AgeModel5.tflite") as number,');
    expect(appModels()).not.toContain('FACEBREAK_');
  });
});
