// The Maestro flows parse, target the test build, and only use the contract testIDs
// (001 contracts/test-build-launch.md, 002 contracts/live-screen.md § Stable testIDs), so a renamed
// testID is caught before a device run.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseAllDocuments } from 'yaml';

import type { ReferenceFile } from '@facebreak/core';

import { expectedLinesText } from '../../scripts/golden/e2e-lines.ts';
import { presetText, secondFacePreset, shareLiveFixtures } from '../../scripts/golden/e2e-fixtures.ts';
import { readGoldenFiles } from '../../scripts/verify/checks/golden-inputs.ts';

const flowsDir = join(resolve(__dirname, '..', '..'), 'e2e', 'flows');
const CONTRACT_IDS_001 = ['main-screen', 'frame-source-id', 'frame-count', 'frame-source-error', 'golden-runner', 'golden-progress', 'golden-done'];
// 002 contracts/live-screen.md § Stable testIDs, with the test-only diagnostics strip.
const LIVE_IDS = [
  'live-preview',
  'face-box',
  'live-result',
  'live-result-line-0',
  'no-face',
  'analysis-unavailable',
  'analysis-retry',
  'camera-unavailable',
  'camera-retry',
  'permission-explanation',
  'permission-continue',
  'permission-denied',
  'permission-ask-again',
  'permission-blocked',
  'permission-open-settings',
  'no-camera',
  'bottom-bar',
  'classifier-picker',
  'classifier-option-age',
  'classifier-option-test-top-label',
  'classifier-option-test-locked',
  'switch-lens',
];
const DIAGNOSTICS_IDS = ['active-lens', 'premium-requests', 'first-result-ms', 'results-per-second'];
// 003 contracts/test-launch.md § Live screen additions.
const CLASSIFIER_IDS = ['ancestry', 'age', 'character', 'character-flaws', 'emotions', 'eye-color', 'face-shape', 'gender', 'hair-color', 'hair-style', 'physical-features'];
const IDS_003 = [...CLASSIFIER_IDS.map((id) => `classifier-option-${id}`), ...CLASSIFIER_IDS.map((id) => `classifier-option-${id}-premium`), 'framing-entertainment', 'framing-ancestry'];
// 004 contracts/still-screen.md § testIDs and contracts/test-launch.md § Still diagnostics.
const STILL_IDS = [
  'still-screen',
  'still-image-area',
  'still-image',
  'still-face-box',
  'still-result',
  'still-no-face',
  'still-analysis-unavailable',
  'still-analysis-retry',
  'still-loading',
  'still-loading-cancel',
  'still-open-failed',
  'still-open-failed-ok',
  'still-permission-close',
  'bar-live',
  'bar-gallery',
  'bar-take-picture',
  'still-requests',
  'still-library-writes',
  'still-missing-fixtures',
  'still-seq',
  'still-box-centred',
  'still-first-result-ms',
  'still-last-result-ms',
  'still-cache-files',
  'still-viewport-0',
  'still-viewport-1',
  'still-viewport-2',
];
// 005 contracts/share-ui.md and contracts/test-launch.md § Share diagnostics.
const SHARE_IDS = ['bar-share', 'share-failed', 'share-count', 'share-attachments', 'share-outcome', 'share-files', 'share-frame-match', 'share-interactions', 'share-last-ms'];
const CONTRACT_IDS = [...CONTRACT_IDS_001, ...LIVE_IDS, ...DIAGNOSTICS_IDS, ...IDS_003, ...STILL_IDS, ...SHARE_IDS];
const flows = readdirSync(flowsDir).filter((f) => f.endsWith('.yaml'));
/** Maestro's settle wait after a tap, capped (the live preview never settles). */
const TAP_SETTLE_MS = 1000;

function ids(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(ids);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'id' && typeof v === 'string' ? [v] : ids(v)));
  }
  return [];
}

describe('e2e/flows', () => {
  it('has the 001 flows, the 002 live flows, the 003 classifier flows, the 004 still flows and the 005 share flows', () => {
    expect(flows.sort()).toEqual([
      'classifier-persistence.yaml',
      'classifiers-free-2.yaml',
      'classifiers-free.yaml',
      'classifiers-parity-2.yaml',
      'classifiers-parity.yaml',
      'classifiers-premium.yaml',
      'classifiers-spanish.yaml',
      'fake-sequence.yaml',
      'live-age.yaml',
      'live-controls.yaml',
      'live-offline.yaml',
      'live-permission.yaml',
      'missing-fixture.yaml',
      'share-availability.yaml',
      'share-failure.yaml',
      'share-live.yaml',
      'share-still.yaml',
      'smoke.yaml',
      'still-capture.yaml',
      'still-gallery.yaml',
      'still-large.yaml',
      'still-reclassify.yaml',
      'still-survival.yaml',
      'still-zoom.yaml',
    ]);
  });

  // SC-009 (research A-42): a live result appears with the device offline, and airplane mode is
  // switched off again whatever happens.
  it('live-offline.yaml waits for the result only after airplane mode is on, and restores it on completion', () => {
    const [config, steps] = parseAllDocuments(readFileSync(join(flowsDir, 'live-offline.yaml'), 'utf8')).map((d) => d.toJS() as unknown) as [
      { onFlowComplete?: unknown },
      Record<string, unknown>[],
    ];
    const text = (value: unknown) => JSON.stringify(value);
    const offlineAt = steps.findIndex((s) => text(s).includes('"setAirplaneMode":"enabled"'));
    // The relaunch sits in a Maestro `retry` (004 research A-CI-4: adb can drop as airplane mode switches on).
    const relaunchAt = steps.findIndex((s, i) => i > offlineAt && text(s).includes('"launchApp"'));
    expect(text(steps[relaunchAt])).toContain('"frameSource":"fake"');
    expect(text(steps[offlineAt])).toContain('"runScript":"../scripts/wait-for-adb.js"');
    const resultAt = steps.findIndex((s) => 'extendedWaitUntil' in s && text(s).includes('"live-result"'));
    expect(offlineAt).toBeGreaterThan(0);
    expect(relaunchAt).toBeGreaterThan(offlineAt);
    expect(resultAt).toBeGreaterThan(relaunchAt);
    expect(text(steps[offlineAt])).toContain('"platform":"Android"');
    expect(text(config.onFlowComplete)).toContain('"setAirplaneMode":"disabled"');
  });

  it.each(flows)('%s launches every time on the fake camera', (flow) => {
    const steps = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[1]?.toJS() as Record<string, unknown>[];
    const launches = steps.filter((s) => 'launchApp' in s).map((s) => s.launchApp as { arguments?: Record<string, string> });
    expect(launches.length).toBeGreaterThan(0);
    for (const launch of launches) expect(launch.arguments?.frameSource).toBe('fake');
  });

  it.each(flows)('%s targets the test build, launches the fake camera and uses contract testIDs only', (flow) => {
    const docs = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8')).map((d) => d.toJS() as unknown);
    expect(docs).toHaveLength(2);
    const [config, steps] = docs as [{ appId: string }, Record<string, unknown>[]];
    expect(config.appId).toBe('com.thomasjbarrerasconsulting.faces.test');
    const launch = steps[0]?.launchApp as { arguments?: Record<string, string> } | undefined;
    expect(launch?.arguments?.frameSource).toBe('fake');
    for (const id of ids(steps)) expect(CONTRACT_IDS).toContain(id);
    for (const wait of steps.filter((s) => 'extendedWaitUntil' in s)) {
      expect((wait.extendedWaitUntil as { timeout: number }).timeout).toBeLessThanOrEqual(60_000);
    }
  });

  // FR-016: screenshots whether the flow passes or fails; --test-output-dir saves them only on
  // failure, so each flow ends with an explicit screenshot (research A-48).
  it.each(flows)('%s ends with a takeScreenshot step', (flow) => {
    const docs = parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8')).map((d) => d.toJS() as unknown);
    const steps = docs[1] as Record<string, unknown>[];
    expect(steps.at(-1)).toEqual({ takeScreenshot: `${flow.replace(/\.yaml$/, '')}-end` });
  });
});

// 009 FR-004, contracts/native-16kb.md: flows join the 16 KB lane with the `16kb` tag. 004
// contracts/test-launch.md § still-large.yaml: the 50 MP memory flow carries the `large` tag (it still
// runs in every e2e lane; the tag lets a lane select or leave out the large-image flows).
describe('e2e/flows tags', () => {
  const DOCUMENTED_TAGS = ['16kb', 'large'];
  const config = (flow: string) => parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[0]?.toJS() as { tags?: unknown };

  it('tags smoke.yaml 16kb, so it runs on the 16 KB-page emulator', () => {
    expect(config('smoke.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  it('tags live-age.yaml 16kb: the camera, detector and model path runs on 16 KB pages (002 FR-038)', () => {
    expect(config('live-age.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  it('tags still-large.yaml large (004 T086)', () => {
    expect(config('still-large.yaml').tags).toEqual(['large']);
  });

  it.each(flows)('%s uses only documented tags', (flow) => {
    const tags = config(flow).tags ?? [];
    expect(Array.isArray(tags)).toBe(true);
    for (const tag of tags as unknown[]) expect(DOCUMENTED_TAGS).toContain(tag);
  });
});

// --- 003 classifier flows (contracts/test-launch.md § Maestro flows) ----------------------------

type Steps = Record<string, unknown>[];
const stepsOf = (flow: string) => parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[1]?.toJS() as Steps;
const json = (value: unknown) => JSON.stringify(value);
/** The live-result text patterns waited for, in order. */
const resultWaits = (steps: Steps) =>
  steps
    .filter((s) => 'extendedWaitUntil' in s)
    .map((s) => s.extendedWaitUntil as { visible?: { id?: string; text?: string }; timeout: number })
    .filter((w) => w.visible?.id === 'live-result' && w.visible.text !== undefined);
const tapped = (steps: Steps) => steps.filter((s) => 'tapOn' in s).map((s) => (s.tapOn as { id?: string }).id);
const launches = (steps: Steps) => steps.filter((s) => 'launchApp' in s).map((s) => s.launchApp as { clearState?: boolean; arguments?: Record<string, string> });

describe('003 classifier flows', () => {
  it.each(flows)('%s clears the app data on its first launch when it expects Age at launch (002 flows and 003 flows)', (flow) => {
    const first = launches(stepsOf(flow))[0];
    if (first?.arguments?.catalogue === 'test') return;
    expect(first?.clearState).toBe(true);
  });

  // Split in two files to stay inside the 3-minute Android budget (research A-30).
  it('classifiers-free.yaml and classifiers-free-2.yaml cover the eight non-Age free classifiers, each within 2 s, with the framing (T053, T095)', () => {
    const halves = [stepsOf('classifiers-free.yaml'), stepsOf('classifiers-free-2.yaml')];
    const free = ['character', 'emotions', 'eye-color', 'face-shape', 'gender', 'hair-color', 'hair-style', 'physical-features'];
    expect(halves.flatMap((steps) => tapped(steps).filter((id) => id?.startsWith('classifier-option-')))).toEqual(free.map((id) => `classifier-option-${id}`));
    for (const steps of halves) {
      expect(launches(steps)).toHaveLength(1);
      expect(launches(steps)[0]?.clearState).toBe(true);
      const waits = resultWaits(steps);
      expect(waits[0]?.visible?.text).toContain('Apparent age');
      for (const wait of waits.slice(1)) expect(wait.timeout).toBeLessThanOrEqual(2000);
      expect(waits).toHaveLength(5);
      const text = json(steps);
      expect(text.match(/"assertVisible":\{"id":"framing-entertainment"\}/g)).toHaveLength(5);
      expect(text.match(/"assertNotVisible":\{"id":"framing-ancestry"\}/g)).toHaveLength(5);
      for (const launch of launches(steps)) expect(launch.arguments).toMatchObject({ frameSource: 'fake', fps: '15' });
    }
  });

  it('classifiers-premium.yaml checks the crowns, the premium double and both framing lines (T087, T096)', () => {
    const steps = stepsOf('classifiers-premium.yaml');
    expect(launches(steps).map((l) => l.arguments?.entitlement)).toEqual(['free', 'pending', 'premium']);
    for (const l of launches(steps)) expect(l.clearState).toBe(true);
    const text = json(steps);
    // The 11 options in FR-002 order under free.
    const firstSection = text.slice(0, text.indexOf('"entitlement":"pending"'));
    const scrolled = [...firstSection.matchAll(/"scrollUntilVisible":\{"element":\{"id":"classifier-option-([a-z-]+)"\}/g)].map((m) => m[1]);
    expect(scrolled.slice(0, 11)).toEqual(CLASSIFIER_IDS);
    for (const id of ['ancestry', 'character-flaws']) expect(firstSection).toContain(`{"assertVisible":{"id":"classifier-option-${id}-premium"}}`);
    for (const id of CLASSIFIER_IDS.filter((x) => x !== 'ancestry' && x !== 'character-flaws')) expect(firstSection).toContain(`{"assertNotVisible":{"id":"classifier-option-${id}-premium"}}`);
    expect(text.match(/"id":"premium-requests","text":"1"/g)).toHaveLength(2);
    const premiumSection = text.slice(text.indexOf('"entitlement":"premium"'));
    expect(premiumSection).toContain('{"assertVisible":{"id":"framing-ancestry"}}');
    expect(premiumSection).toContain('{"assertNotVisible":{"id":"framing-ancestry"}}');
    expect(premiumSection).toContain('{"assertVisible":{"id":"framing-entertainment"}}');
  });

  it('classifiers-premium.yaml shows each premium classifier result within 2 s under premium (SC-004)', () => {
    const steps = stepsOf('classifiers-premium.yaml');
    const premiumStart = steps.findIndex((s) => 'launchApp' in s && (s.launchApp as { arguments?: Record<string, string> }).arguments?.entitlement === 'premium');
    expect(premiumStart).toBeGreaterThan(0);
    const premiumSteps = steps.slice(premiumStart);
    const premiumTaps = tapped(premiumSteps).filter((id) => id?.startsWith('classifier-option-'));
    expect(premiumTaps).toEqual(expect.arrayContaining(['classifier-option-ancestry', 'classifier-option-character-flaws']));
    for (const [id, name] of [['ancestry', 'Ancestry'], ['character-flaws', 'Character Flaws']] as const) {
      const tap = premiumSteps.findIndex((s) => 'tapOn' in s && (s.tapOn as { id?: string }).id === `classifier-option-${id}`);
      const wait = resultWaits(premiumSteps.slice(tap + 1))[0];
      expect(wait?.visible?.text?.startsWith(`${name}\\.`)).toBe(true);
      expect(wait?.timeout).toBeLessThanOrEqual(2000);
    }
  });

  it('classifier-persistence.yaml relaunches without clearState to restore Emotions, and checks the locked premium case (T105)', () => {
    const steps = stepsOf('classifier-persistence.yaml');
    const l = launches(steps);
    expect(l.map((x) => x.clearState === true)).toEqual([true, false, true, true, false]);
    expect(l[3]?.arguments?.entitlement).toBe('premium');
    expect(l[4]?.arguments?.entitlement).toBe('free');
    const text = json(steps);
    expect(text).toContain('"id":"classifier-picker","text":".*Emotions.*"');
    expect(text).toContain('"id":"premium-requests","text":"0"');
  });

  const expected = JSON.parse(readFileSync(join(flowsDir, 'expected-lines.json'), 'utf8')) as {
    classifiers: Record<string, { fixture?: string; en?: { text: string }; patternOnly?: boolean }>;
    spanish: {
      female: { fixture: string; gender: { text: string }; feminine: { classifier: string; line: { text: string } } };
      male: { fixture: string; gender: { text: string } };
    };
  };
  const unescape = (pattern: string) => pattern.replace(/\\(.)/g, '$1');

  it('expected-lines.json equals a fresh golden:e2e-lines output (T076)', () => {
    expect(readFileSync(join(flowsDir, 'expected-lines.json'), 'utf8').replace(/\r\n/g, '\n')).toBe(expectedLinesText(resolve(__dirname, '..', '..')));
  });

  it('the parity flows assert every computed first line on its fixture, and patterns elsewhere (T076)', () => {
    const steps = [...stepsOf('classifiers-parity.yaml'), ...stepsOf('classifiers-parity-2.yaml')];
    const l = launches(steps);
    const waits = resultWaits(steps);
    expect(l).toHaveLength(CLASSIFIER_IDS.length);
    expect(waits).toHaveLength(CLASSIFIER_IDS.length);
    for (const [i, id] of CLASSIFIER_IDS.entries()) {
      const line = expected.classifiers[id];
      const text = unescape(waits[i]?.visible?.text ?? '');
      if (line?.patternOnly) continue;
      expect(l[i]?.arguments?.fixture).toBe(line?.fixture);
      expect(text).toContain(`. ${line?.en?.text ?? '(missing)'}`);
      expect(l[i]?.arguments?.entitlement).toBe(id === 'ancestry' || id === 'character-flaws' ? 'premium' : undefined);
    }
  });

  it('classifiers-spanish.yaml uses locale es and the computed fixtures and lines (T117)', () => {
    const steps = stepsOf('classifiers-spanish.yaml');
    const l = launches(steps);
    expect(l.map((x) => [x.arguments?.locale, x.arguments?.fixture, x.clearState])).toEqual([
      ['es', expected.spanish.female.fixture, true],
      ['es', expected.spanish.male.fixture, true],
    ]);
    const texts = resultWaits(steps).map((w) => unescape(w.visible?.text ?? ''));
    expect(texts[0]).toContain(expected.spanish.female.gender.text);
    expect(texts[0]).toContain('Femenina (');
    expect(tapped(steps).filter((id) => id?.startsWith('classifier-option-'))).toEqual([
      'classifier-option-gender',
      `classifier-option-${expected.spanish.female.feminine.classifier}`,
      'classifier-option-gender',
    ]);
    expect(texts[1]).toContain(expected.spanish.female.feminine.line.text);
    expect(texts[2]).toContain(expected.spanish.male.gender.text);
    expect(texts[2]).toContain('Masculino (');
  });
});

// --- 004 still flows (contracts/test-launch.md § Maestro flows; tasks T049, T060, T068, T075, T081, T086)

describe('004 still flows', () => {
  const stillLines = (JSON.parse(readFileSync(join(flowsDir, 'expected-lines.json'), 'utf8')) as { still: Record<string, { fixture: string; en?: { text: string } }> }).still;
  const waitsFor = (steps: Steps, id: string) =>
    steps
      .filter((s) => 'extendedWaitUntil' in s)
      .map((s) => s.extendedWaitUntil as { visible?: { id?: string; text?: string }; notVisible?: { id?: string; text?: string }; timeout: number })
      .filter((w) => w.visible?.id === id || w.notVisible?.id === id);

  it('still-gallery.yaml: the scripted library steps, the 5 s first-result bound, cancel, no face, open failure, Live, cancel back to live (T049)', () => {
    const steps = stepsOf('still-gallery.yaml');
    const l = launches(steps);
    expect(l[0]?.arguments).toMatchObject({ frameSource: 'fake', fixture: 'age/pipeline-03', stillLibrary: 'age/pipeline-04,cancel,still/exif-6,synthetic/checkerboard,still/corrupt' });
    expect(l[1]?.arguments?.stillLibrary).toBe('cancel');
    expect(stillLines['still-gallery']?.fixture).toBe('age/pipeline-04');
    const text = json(steps);
    expect(text).toContain('"id":"still-result","text":"Age\\\\. Apparent age.*"');
    expect(text).toContain('Number(maestro.copiedText) < 5000');
    expect(text).toContain('{"assertNotVisible":{"id":"still-face-box"}}');
    expect(waitsFor(steps, 'still-open-failed')).toHaveLength(1);
    expect(text).toContain('"id":"still-cache-files","text":"0"');
    expect(tapped(steps).filter((id) => id === 'bar-gallery')).toHaveLength(6);
  });

  it('still-capture.yaml: Emotions by capture with the computed first line, no library write, no camera, denied (T060)', () => {
    const steps = stepsOf('still-capture.yaml');
    const l = launches(steps);
    expect(l.map((x) => x.arguments?.stillCapture ?? x.arguments?.stillLibrary)).toEqual(['emotions/pipeline-03,cancel', 'age/pipeline-04', 'age/pipeline-04']);
    expect(l[1]?.arguments?.cameras).toBe('none');
    expect(l[2]?.arguments?.cameraPermission).toBe('denied');
    const expected = stillLines['still-capture'];
    expect(expected?.fixture).toBe('emotions/pipeline-03');
    // Research A-CI-2: the label is not predictable from the references; the spec asks for two lines.
    const first = waitsFor(steps, 'still-result')[0]?.visible?.text ?? '';
    expect(expected?.en).toBeUndefined();
    expect(first).toBe('Emotions\\. .+ \\(\\d+%\\)\\. .+ \\(\\d+%\\)');
    const text = json(steps);
    expect(text).toContain('"id":"still-library-writes","text":"0"');
    expect(text).toContain('"id":"still-requests","text":"library=0 camera=1"');
    expect(text).toContain('{"assertNotVisible":{"id":"bar-take-picture"}}');
    expect(tapped(steps)).toContain('still-permission-close');
  });

  it('still-zoom.yaml: still/two-faces, the computed second-face preset, the zoom-out and off-image presets, a swipe (T068)', () => {
    const steps = stepsOf('still-zoom.yaml');
    const args = launches(steps)[0]?.arguments;
    expect(args?.stillLibrary).toBe('still/two-faces');
    const inputs = readGoldenFiles(resolve(__dirname, '..', '..'));
    const sets = Object.values(inputs.referenceSets).filter((x): x is ReferenceFile[] => x !== undefined);
    expect(args?.stillViewports).toBe(`${presetText(secondFacePreset(inputs.manifest, sets))};0.1,0,0;10,4000,0`);
    expect(steps.some((s) => 'swipe' in s)).toBe(true);
    expect(waitsFor(steps, 'still-box-centred')[0]).toMatchObject({ visible: { text: 'yes' }, timeout: 3000 });
    expect(json(steps)).toContain('Number(maestro.copiedText) < 3000');
    expect(tapped(steps)).toEqual(expect.arrayContaining(['still-viewport-0', 'still-viewport-1', 'still-viewport-2']));
    // SC-008: preset 0 is applied twice and the result text compared.
    expect(tapped(steps).filter((id) => id === 'still-viewport-0')).toHaveLength(2);
    expect(json(steps)).toContain('maestro.copiedText == output.preset0');
  });

  it('still-reclassify.yaml: Hair Color, then Gender on the still screen, shared with live, premium asked for Ancestry (T075)', () => {
    const steps = stepsOf('still-reclassify.yaml');
    expect(launches(steps)[0]?.arguments).toMatchObject({ entitlement: 'free', stillLibrary: 'hair-color/pipeline-01,hair-color/pipeline-01' });
    const texts = waitsFor(steps, 'still-result').map((w) => w.visible?.text);
    expect(texts[0]).toMatch(/^Hair Color/);
    expect(texts[1]).toContain('(Female|Male)');
    const text = json(steps);
    expect(text).toContain('"id":"classifier-picker","text":".*Gender.*"');
    expect(text).toContain('"id":"premium-requests","text":"1"');
    expect(tapped(steps)).toContain('classifier-option-ancestry');
  });

  it('still-survival.yaml: preset zoom 2, Home and back without stopping, rotation, Live, a new process with no copy (T081)', () => {
    const steps = stepsOf('still-survival.yaml');
    const l = launches(steps);
    expect(l[0]?.arguments?.stillViewports).toBe('2,0,0');
    expect((steps.find((s) => 'launchApp' in s && (s.launchApp as { stopApp?: boolean }).stopApp === false) as unknown) !== undefined).toBe(true);
    expect(l.filter((x) => x.clearState === true)).toHaveLength(1);
    const text = json(steps);
    expect(text).toContain('{"pressKey":"Home"}');
    expect(text).toContain('{"setOrientation":"LANDSCAPE_LEFT"}');
    expect(l.at(-1)).toMatchObject({ stopApp: true });
    expect(text).toContain('"id":"still-cache-files","text":"0"');
  });

  it('still-large.yaml: five still/50mp loads, each within 20 s, then Live (T086, A-22)', () => {
    const steps = stepsOf('still-large.yaml');
    expect(launches(steps)[0]?.arguments?.stillLibrary).toBe(Array(5).fill('still/50mp').join(','));
    const text = json(steps);
    expect(text.match(/"tapOn":\{"id":"bar-gallery"[,}]/g)).toHaveLength(5);
    const waits: { notVisible?: { id?: string }; timeout: number }[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') {
        const wait = (value as { extendedWaitUntil?: { notVisible?: { id?: string }; timeout: number } }).extendedWaitUntil;
        if (wait?.notVisible?.id === 'still-seq') waits.push(wait);
        Object.values(value).forEach(walk);
      }
    };
    walk(steps);
    expect(waits).toHaveLength(5);
    for (const wait of waits) expect(wait.timeout).toBeLessThanOrEqual(20_000);
    expect(text).toContain('"id":"live-preview"');
  });

  // Review finding: a failed 50 MP load must fail the flow, not read as a skipped private fixture.
  it('still-large.yaml skips only on a missing fixture; a failed load fails the flow', () => {
    const steps = stepsOf('still-large.yaml');
    const branches = steps.filter((s) => 'runFlow' in s).map((s) => s.runFlow as { when?: Record<string, { id?: string; text?: string }>; commands: unknown[] });
    const loads = branches.find((b) => json(b.commands).includes('"still-seq"'));
    const skip = branches.find((b) => json(b.commands).includes('output.skipped'));
    expect(loads?.when).toEqual({ visible: { id: 'still-missing-fixtures', text: '0' } });
    expect(skip?.when).toEqual({ notVisible: { id: 'still-missing-fixtures', text: '0' } });
    expect(loads?.commands[0]).toEqual({ assertNotVisible: { id: 'still-open-failed' } });
    // still-open-failed never decides whether the loads run.
    for (const b of branches) expect(json(b.when ?? {})).not.toContain('still-open-failed');
  });

  // CI finding: still flows scripted age/pipeline-01, which 010 removed from the manifest, so the
  // build never bundled it and the device showed "Couldn't open this image".
  it.each(flows.filter((f) => f !== 'missing-fixture.yaml'))('%s launches only fixtures in the manifest or synthetic.json', (flow) => {
    const repoRoot = resolve(__dirname, '..', '..');
    const synthetic = JSON.parse(readFileSync(join(repoRoot, 'fixtures', 'synthetic', 'synthetic.json'), 'utf8')) as { fixtures: { id: string }[]; stills?: { id: string }[] };
    const manifest = JSON.parse(readFileSync(join(repoRoot, 'golden', 'fixtures.manifest.json'), 'utf8')) as { fixtures: { id: string }[] };
    const known = new Set([...synthetic.fixtures, ...(synthetic.stills ?? []), ...manifest.fixtures].map((f) => f.id));
    const used = launches(stepsOf(flow)).flatMap((l) =>
      ['fixture', 'stillLibrary', 'stillCapture'].flatMap((key) => (l.arguments?.[key] ?? '').split(',').map((id) => id.trim())),
    );
    const unknown = used.filter((id) => id !== '' && id !== 'cancel' && id !== 'error' && !known.has(id));
    expect(unknown).toEqual([]);
  });

  // CI finding: the live preview never settles, so each tap waited Maestro's full settle timeout
  // twice (~10 s); with the still flows the android job passed its 30-minute limit (001 SC-003).
  // Physical Features runs four models: on the emulator its first result takes longer than the 2 s
  // result wait, which before this change started only after the full settle wait. Its option tap
  // keeps Maestro's default settle wait, so that step is timed as before (research A-CI-3).
  it.each(flows)('%s caps the settle wait of every tap but the Physical Features option', (flow) => {
    const taps: { id?: string }[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === 'object') {
        if ('tapOn' in value) taps.push(value.tapOn as { id?: string });
        Object.values(value).forEach(walk);
      }
    };
    walk(stepsOf(flow));
    for (const tap of taps) {
      if (tap.id === 'classifier-option-physical-features') expect(tap).not.toHaveProperty('waitToSettleTimeoutMs');
      else expect(tap).toMatchObject({ waitToSettleTimeoutMs: TAP_SETTLE_MS });
    }
  });
});

// --- 005 share flows (contracts/test-launch.md § Maestro flows; tasks T045, T054, T062, T067) -----

describe('005 share flows', () => {
  type Wait = { visible?: { id?: string; text?: string; enabled?: boolean }; notVisible?: { id?: string; text?: string }; timeout: number };
  const waits = (steps: Steps) => steps.filter((s) => 'extendedWaitUntil' in s).map((s) => s.extendedWaitUntil as Wait);
  const waitedText = (steps: Steps, id: string) => waits(steps).flatMap((w) => (w.visible?.id === id && w.visible.text !== undefined ? [w.visible.text] : []));
  const asserted = (steps: Steps, id: string) =>
    steps.filter((s) => 'assertVisible' in s).map((s) => s.assertVisible as { id?: string; text?: string; enabled?: boolean }).filter((a) => a.id === id);
  const notVisible = (steps: Steps, id: string) =>
    steps.some((s) => 'assertNotVisible' in s && (s.assertNotVisible as { id?: string }).id === id) || waits(steps).some((w) => w.notVisible?.id === id);

  it('share-still.yaml: complete then cancel; one image, no text, one file, one interaction, < 3 s, no message on cancel (T045)', () => {
    const steps = stepsOf('share-still.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ clearState: true, arguments: { frameSource: 'fake', fixture: 'age/pipeline-03', stillLibrary: 'age/pipeline-04', shareScript: 'complete,cancel' } });
    expect(waitedText(steps, 'still-result')[0]).toMatch(/Apparent age/);
    expect(tapped(steps).filter((id) => id === 'bar-share')).toHaveLength(2);
    expect(waitedText(steps, 'share-count')).toEqual(['1']);
    expect(asserted(steps, 'share-attachments')).toEqual([{ id: 'share-attachments', text: 'images=1 texts=0' }]);
    expect(waitedText(steps, 'share-outcome')).toEqual(['completed', 'cancelled']);
    expect(waitedText(steps, 'share-files')).toEqual(['1', '1']);
    expect(asserted(steps, 'share-interactions')).toEqual([{ id: 'share-interactions', text: '1' }]);
    expect(json(steps)).toContain('Number(maestro.copiedText) < 3000');
    expect(notVisible(steps, 'share-failed')).toBe(true);
    const cancelAt = steps.findIndex((s) => json(s).includes('"text":"cancelled"'));
    expect(steps.slice(cancelAt).some((s) => 'assertNotVisible' in s && json(s).includes('share-failed'))).toBe(true);
  });

  it('share-live.yaml: the census pair at 15 fps, one share, frame match, the result again within 5 s (T054)', () => {
    const steps = stepsOf('share-live.yaml');
    const l = launches(steps);
    const inputs = readGoldenFiles(resolve(__dirname, '..', '..'));
    const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
    expect(l[0]?.arguments).toMatchObject({ frameSource: 'fake', fixture: shareLiveFixtures(inputs.manifest, sets).join(','), fps: '15', shareScript: 'complete' });
    expect(waitedText(steps, 'share-count')).toEqual(['1']);
    expect(asserted(steps, 'share-frame-match')).toEqual([{ id: 'share-frame-match', text: 'yes' }]);
    const shareAt = steps.findIndex((s) => 'tapOn' in s && json(s).includes('bar-share'));
    const again = steps.slice(shareAt).map((s) => ('extendedWaitUntil' in s ? (s.extendedWaitUntil as Wait) : null)).filter((w) => w?.visible?.id === 'live-result');
    expect(again).toHaveLength(1);
    expect(again[0]?.timeout).toBeLessThanOrEqual(5000);
  });

  it('share-availability.yaml: denied → no Share on live, still Share enabled; no face on live and still → disabled, share-count 0 (T062)', () => {
    const steps = stepsOf('share-availability.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(2);
    expect(l[0]?.arguments).toMatchObject({ cameraPermission: 'denied', stillLibrary: 'age/pipeline-04' });
    expect(l[1]?.arguments).toMatchObject({ fixture: 'synthetic/gradient', shareScript: 'complete', stillLibrary: 'synthetic/checkerboard' });
    const deniedPart = steps.slice(0, steps.findIndex((s, i) => i > 0 && 'launchApp' in s));
    expect(notVisible(deniedPart, 'bar-share')).toBe(true);
    expect(waits(deniedPart).some((w) => w.visible?.id === 'bar-share' && w.visible.enabled === true)).toBe(true);
    expect(asserted(steps, 'bar-share').filter((a) => a.enabled === false)).toHaveLength(2);
    expect(asserted(steps, 'share-count')).toEqual([
      { id: 'share-count', text: '0' },
      { id: 'share-count', text: '0' },
    ]);
    expect(json(steps)).toContain('"id":"no-face"');
    expect(json(steps)).toContain('"id":"still-no-face"');
  });

  it('share-failure.yaml: fail, compose-fail, complete; the banner each failure, no file after failures, one after success (T067)', () => {
    const steps = stepsOf('share-failure.yaml');
    expect(launches(steps)[0]?.arguments).toMatchObject({ fixture: 'age/pipeline-03', shareScript: 'fail,compose-fail,complete' });
    expect(tapped(steps).filter((id) => id === 'bar-share')).toHaveLength(3);
    expect(waitedText(steps, 'share-failed')).toEqual(['Failed to share image']);
    expect(waits(steps).filter((w) => w.visible?.id === 'share-failed')).toHaveLength(2);
    expect(waits(steps).filter((w) => w.notVisible?.id === 'share-failed')).toHaveLength(2);
    expect(waitedText(steps, 'share-files')).toEqual(['0', '0', '1']);
    expect(waitedText(steps, 'share-outcome')).toEqual(['completed']);
    expect(asserted(steps, 'live-result')).toHaveLength(1);
    expect(steps.slice(-3).some((s) => 'assertNotVisible' in s && json(s).includes('share-failed'))).toBe(true);
  });
});

// 002 contracts/test-launch.md § live-age.yaml step 2, 005 research A-36: SC-001's CI bound is
// asserted on first-result-ms (first face frame to first lines), after the launch result shows.
describe('live-age.yaml SC-001 bound', () => {
  it('copies first-result-ms after the first Age result and asserts it is under 5000 ms', () => {
    const steps = stepsOf('live-age.yaml');
    const firstWait = steps.findIndex((s) => 'extendedWaitUntil' in s && json(s).includes('Apparent age'));
    const copy = steps.findIndex((s) => 'copyTextFrom' in s && json(s).includes('"first-result-ms"'));
    expect(firstWait).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(firstWait);
    expect(json(steps[copy + 1])).toContain('Number(maestro.copiedText) < 5000');
  });
});
