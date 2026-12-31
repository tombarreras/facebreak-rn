// The Maestro flows parse, target the test build, and only use the contract testIDs
// (001 contracts/test-build-launch.md, 002 contracts/live-screen.md § Stable testIDs), so a renamed
// testID is caught before a device run.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { parseAllDocuments } from 'yaml';

import type { ReferenceFile } from '@facebreak/core';
import type { MessageKey } from '@facebreak/core';
import { EN, formatPercent, MESSAGE_TABLES, pseudoLocalize } from '@facebreak/core';

import type { ExpectedLines } from '../../scripts/golden/e2e-lines.ts';
import { expectedLinesText } from '../../scripts/golden/e2e-lines.ts';
import { presetText, secondFacePreset, shareLiveFixtures } from '../../scripts/golden/e2e-fixtures.ts';
import { readGoldenFiles } from '../../scripts/verify/checks/golden-inputs.ts';
import { parseDeviceSetup } from '../../scripts/verify/checks/e2e-device.ts';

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
// 006 contracts/premium-ui.md (indicator, Premium screen, notice) and contracts/test-launch.md
// (fake-store controls and diagnostics).
const PREMIUM_OUTCOMES = ['success', 'pending', 'canceled', 'declined', 'error', 'already-owned', 'unverified', 'unavailable'];
const PREMIUM_IDS = [
  'premium-indicator',
  'premium-indicator-free',
  'premium-indicator-pending',
  'premium-indicator-premium',
  'premium-screen',
  'premium-status',
  'premium-status-free',
  'premium-status-pending',
  'premium-status-premium',
  'premium-status-checking',
  'premium-description',
  'premium-entertainment',
  'premium-product',
  'premium-price',
  'premium-purchase',
  'premium-purchase-reason',
  'premium-restore',
  'premium-message',
  ...PREMIUM_OUTCOMES.map((o) => `premium-message-${o}`),
  'premium-message-restore-found',
  'premium-message-restore-none',
  'premium-message-restore-unreachable',
  'premium-message-pending-failed',
  'premium-back',
  'premium-notice',
  'premium-notice-lost',
  'premium-notice-lost-switched',
  'premium-notice-pending-failed',
  'fake-store-pending-completes',
  'fake-store-pending-declined',
  'fake-store-revoke',
  'fake-store-online',
  'fake-store-reset',
  'store-kind',
  'store-acks',
  'store-queries',
  'entitlement-cache',
];
// 007 contracts/settings-ui.md (Settings, dialogs, privacy, licences, About) and contracts/test-launch.md
// (overlay diagnostics and the fake review controls).
const SETTING_ROWS = ['settings-box-line-width', 'settings-box-color', 'settings-font-color', 'settings-font-size', 'settings-performance-mode', 'settings-analysis-time', 'settings-premium-status'];
const SETTINGS_OPTIONS = ['red', 'green', 'blue', 'yellow', 'black', 'white', 'darkGray', 'lightGray', 'cyan', 'magenta', 'transparent', 'veryLarge', 'large', 'medium', 'small', 'verySmall', 'fast', 'accurate'];
const SETTINGS_IDS = [
  'settings-button',
  'settings-screen',
  'settings-list',
  'settings-back',
  ...SETTING_ROWS,
  ...SETTING_ROWS.map((id) => `${id}-value`),
  'settings-in-app-review',
  'settings-privacy',
  'settings-licenses',
  'settings-about',
  'settings-dialog',
  'settings-dialog-cancel',
  ...SETTINGS_OPTIONS.map((key) => `settings-option-${key}`),
  'settings-number-input',
  'settings-number-ok',
  'settings-number-cancel',
  'settings-number-error',
  'overlay-style',
  'detector-mode',
  'averaging-window-s',
  'privacy-notice',
  ...['onDevice', 'noTracking', 'network', 'stored', 'permissions', 'contact'].map((id) => `privacy-section-${id}`),
  'privacy-view-online',
  'privacy-back',
  'licenses-list',
  'licenses-back',
  'license-npm:@babel/code-frame@.*',
  'license-detail-name',
  'license-detail-version',
  'license-detail-licence',
  'license-detail-text',
  'license-detail-link',
  'license-back',
  'about-app-name',
  'about-version',
  'about-disclaimer',
  'about-disclaimer-entertainment',
  'about-disclaimer-ancestry',
  'about-privacy',
  'about-licenses',
  'about-back',
  'review-requests',
  'review-streak',
  'test-review-advance-hour',
];
// 008 contracts/test-launch.md: the Settings group headers the locale flows assert, and the diagnostics locale line.
const IDS_008 = [...['display', 'detection', 'prediction', 'premium', 'privacy', 'about'].map((g) => `settings-group-${g}`), 'locale-info'];
const CONTRACT_IDS = [...CONTRACT_IDS_001, ...LIVE_IDS, ...DIAGNOSTICS_IDS, ...IDS_003, ...STILL_IDS, ...SHARE_IDS, ...PREMIUM_IDS, ...SETTINGS_IDS, ...IDS_008];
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
  it('has the 001 flows, the 002 live flows, the 003 classifier flows, the 004 still flows, the 005 share flows, the 006 premium flows and the 007 settings flows', () => {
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
      'locale-arabic.yaml',
      'locale-hebrew-per-app.yaml',
      'locale-italian-gender.yaml',
      'locale-japanese.yaml',
      'locale-korean-share-failure.yaml',
      'locale-portuguese-permission.yaml',
      'locale-pseudo.yaml',
      'missing-fixture.yaml',
      'premium-first-launch.yaml',
      'premium-locked-classifier.yaml',
      'premium-outcome-canceled.yaml',
      'premium-outcome-failures.yaml',
      'premium-pending.yaml',
      'premium-purchase.yaml',
      'premium-restore.yaml',
      'premium-revoke.yaml',
      'settings-about.yaml',
      'settings-appearance.yaml',
      'settings-detection.yaml',
      'settings-licenses.yaml',
      'settings-numeric.yaml',
      'settings-privacy.yaml',
      'settings-review.yaml',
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
  const DOCUMENTED_TAGS = ['16kb', 'ios', 'large'];
  const config = (flow: string) => parseAllDocuments(readFileSync(join(flowsDir, flow), 'utf8'))[0]?.toJS() as { tags?: unknown };

  it('tags smoke.yaml 16kb, so it runs on the 16 KB-page emulator', () => {
    expect(config('smoke.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  it('tags live-age.yaml 16kb: the camera, detector and model path runs on 16 KB pages (002 FR-038)', () => {
    expect(config('live-age.yaml').tags).toEqual(expect.arrayContaining(['16kb']));
  });

  // 001 FR-015 as amended, 010 A-52: the iOS runner has time for about three short flows.
  it('tags exactly the three iOS flows ios', () => {
    const tagged = flows.filter((f) => ((config(f).tags ?? []) as unknown[]).includes('ios'));
    expect(tagged.sort()).toEqual(['locale-hebrew-per-app.yaml', 'share-live.yaml', 'smoke.yaml']);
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
/** The frame rate of the live flows that also run on iOS: 15 fps overloads its simulator (010 A-53). */
const IOS_2_FPS = "${maestro.platform === 'ios' ? '2' : '15'}";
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
    // A device-setup flow's data is cleared by the harness before the setup, because clearing it
    // afterwards would also clear the per-app language (008 research A-52).
    if (parseDeviceSetup(readFileSync(join(flowsDir, flow), 'utf8'))) {
      expect(first?.clearState).toBe(false);
      return;
    }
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

  it('share-live.yaml: the census pair at 15 fps (2 on iOS), one share, frame match, the result again within 5 s (T054)', () => {
    const steps = stepsOf('share-live.yaml');
    const l = launches(steps);
    const inputs = readGoldenFiles(resolve(__dirname, '..', '..'));
    const sets = Object.values(inputs.referenceSets).filter((s): s is ReferenceFile[] => s !== undefined);
    expect(l[0]?.arguments).toMatchObject({ frameSource: 'fake', fixture: shareLiveFixtures(inputs.manifest, sets).join(','), fps: IOS_2_FPS, shareScript: 'complete' });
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

// --- 006 premium flows (contracts/test-launch.md § Maestro flows) --------------------------------

describe('006 premium flows', () => {
  type Wait = { visible?: { id?: string; text?: string; enabled?: boolean }; notVisible?: { id?: string; text?: string }; timeout: number };
  const waits = (steps: Steps) => steps.filter((s) => 'extendedWaitUntil' in s).map((s) => s.extendedWaitUntil as Wait);
  const waitedFor = (steps: Steps, id: string) => waits(steps).filter((w) => w.visible?.id === id);
  const waitedText = (steps: Steps, id: string) => waits(steps).flatMap((w) => (w.visible?.id === id && w.visible.text !== undefined ? [w.visible.text] : []));
  const asserted = (steps: Steps, id: string) =>
    steps.filter((s) => 'assertVisible' in s).map((s) => s.assertVisible as { id?: string; text?: string; enabled?: boolean }).filter((a) => a.id === id);
  /** The step index where `id` is first waited for or asserted visible. */
  const seenAt = (steps: Steps, id: string, from = 0) =>
    steps.findIndex((s, i) => i >= from && ((('extendedWaitUntil' in s) && (s.extendedWaitUntil as Wait).visible?.id === id) || ('assertVisible' in s && (s.assertVisible as { id?: string }).id === id)));
  /** Splits the steps at each launch. */
  const parts = (steps: Steps) => {
    const starts = steps.flatMap((s, i) => ('launchApp' in s ? [i] : []));
    return starts.map((start, k) => steps.slice(start, starts[k + 1] ?? steps.length));
  };
  const DEFAULT_LAUNCH = { frameSource: 'fake', fixture: 'age/pipeline-03' };

  it('premium-first-launch.yaml: owned → premium in 5 s and acknowledged before any tap, Ancestry; cache on relaunch; retry to premium (T049)', () => {
    const steps = stepsOf('premium-first-launch.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(3);
    expect(l[0]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storeOwned: 'owned' } });
    expect(l[1]?.clearState).toBeUndefined();
    expect(l[1]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, storeQuery: 'fail' });
    expect(l[2]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storeQuery: 'fail', storeRetrySeconds: '2' } });
    const [first, second, third] = parts(steps) as [Steps, Steps, Steps];
    // US1 AC1, AC4: premium within 5 s and one acknowledgement, with no Purchase or Restore tap.
    expect(waitedFor(first, 'premium-indicator-premium')[0]?.timeout).toBeLessThanOrEqual(5000);
    expect(waitedText(first, 'store-acks')).toEqual(['1']);
    expect(tapped(steps)).not.toContain('premium-purchase');
    expect(tapped(steps)).not.toContain('premium-restore');
    expect(tapped(first)).toContain('classifier-option-ancestry');
    expect(waitedText(first, 'live-result').some((t) => t.startsWith('Ancestry'))).toBe(true);
    // AC2: premium from the cache on the first assertion after the screen shows.
    const shown = seenAt(second, 'main-screen');
    expect(second[shown + 1]).toEqual({ assertVisible: { id: 'premium-indicator-premium' } });
    // AC3: free, then fake-store-online is the only tap before premium.
    const free = seenAt(third, 'premium-indicator-free');
    const premium = seenAt(third, 'premium-indicator-premium');
    expect(free).toBeGreaterThan(-1);
    expect(premium).toBeGreaterThan(free);
    expect(tapped(third.slice(free, premium))).toEqual(['fake-store-online']);
    expect(waits(third)[waits(third).length - 1]?.timeout).toBeLessThanOrEqual(5000);
    expect(asserted(steps, 'premium-indicator-premium')).toHaveLength(1);
  });

  it('premium-purchase.yaml: indicator → free screen with price and Restore → one Purchase tap → premium, success, disabled with reason, one ack → back to premium (T056)', () => {
    const steps = stepsOf('premium-purchase.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ clearState: true, arguments: DEFAULT_LAUNCH });
    for (const key of Object.keys(l[0]?.arguments ?? {})) expect(key.startsWith('store')).toBe(false);
    const order = ['premium-status-free', 'premium-price', 'premium-restore', 'premium-status-premium', 'premium-message-success', 'premium-indicator-premium'];
    const at = order.map((id) => (id === 'premium-message-success' ? steps.findIndex((s) => json(s).includes(id)) : seenAt(steps, id)));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(waitedText(steps, 'premium-price')).toEqual(['\\$1\\.99 \\(USD\\)']);
    expect(tapped(steps)[0]).toBe('premium-indicator');
    // SC-004: Purchase is the only tap between the free screen and the result.
    const free = seenAt(steps, 'premium-status-free');
    const premium = seenAt(steps, 'premium-status-premium');
    expect(tapped(steps.slice(free, premium))).toEqual(['premium-purchase']);
    expect(asserted(steps, 'premium-purchase')).toEqual([{ id: 'premium-purchase', enabled: false }]);
    expect(asserted(steps, 'premium-purchase-reason')).toHaveLength(1);
    expect(waitedText(steps, 'store-acks')).toEqual(['1']);
    expect(tapped(steps)).toContain('premium-back');
  });

  it('premium-locked-classifier.yaml: a locked choice opens Premium and keeps Age; a purchase during the visit selects it (T061)', () => {
    const steps = stepsOf('premium-locked-classifier.yaml');
    expect(launches(steps)).toEqual([{ clearState: true, arguments: { ...DEFAULT_LAUNCH, fps: '15' } }]);
    const taps = tapped(steps);
    expect(taps.filter((id) => id === 'classifier-option-character-flaws')).toHaveLength(2);
    const firstBack = taps.indexOf('premium-back');
    const purchase = taps.indexOf('premium-purchase');
    expect(firstBack).toBeGreaterThan(taps.indexOf('classifier-option-character-flaws'));
    expect(purchase).toBeGreaterThan(firstBack);
    expect(taps.lastIndexOf('premium-back')).toBeGreaterThan(purchase);
    expect(waitedText(steps, 'classifier-picker')).toEqual(['.*Age.*']);
    expect(waitedText(steps, 'live-result').at(-1)).toBe('Character Flaws\\. .+');
    expect(waitedFor(steps, 'premium-status-free')).toHaveLength(2);
    expect(waitedFor(steps, 'premium-status-premium')).toHaveLength(1);
  });

  // contracts/test-launch.md: each locked choice now also opens the Premium screen, so the flow
  // presses Back after each one (a flow edit that follows the new behaviour, not a weaker assertion).
  it('classifiers-premium.yaml presses Back on the Premium screen after each locked choice (T061)', () => {
    const steps = stepsOf('classifiers-premium.yaml');
    const taps = tapped(steps);
    for (const locked of ['classifier-option-ancestry', 'classifier-option-character-flaws']) {
      const at = steps.findIndex((s) => 'tapOn' in s && (s.tapOn as { id?: string }).id === locked);
      const backAt = steps.findIndex((s, i) => i > at && 'tapOn' in s && (s.tapOn as { id?: string }).id === 'premium-back');
      const countAt = steps.findIndex((s, i) => i > at && json(s).includes('"id":"premium-requests","text":"1"'));
      expect(backAt).toBeGreaterThan(at);
      expect(countAt).toBeGreaterThan(backAt);
    }
    expect(taps.filter((id) => id === 'premium-back')).toHaveLength(2);
    expect(waitedFor(steps, 'premium-status-free')).toHaveLength(1);
    expect(waitedFor(steps, 'premium-status-pending')).toHaveLength(1);
  });

  it('still-reclassify.yaml presses Back on the Premium screen before counting the request, the still result kept (T085)', () => {
    const steps = stepsOf('still-reclassify.yaml');
    const at = steps.findIndex((s) => 'tapOn' in s && (s.tapOn as { id?: string }).id === 'classifier-option-ancestry');
    const screenAt = seenAt(steps, 'premium-status-free', at);
    const backAt = steps.findIndex((s, i) => i > screenAt && 'tapOn' in s && (s.tapOn as { id?: string }).id === 'premium-back');
    const countAt = steps.findIndex((s, i) => i > backAt && json(s).includes('"id":"premium-requests","text":"1"'));
    expect(screenAt).toBeGreaterThan(at);
    expect(backAt).toBeGreaterThan(screenAt);
    expect(countAt).toBeGreaterThan(backAt);
    expect(steps.slice(countAt).some((s) => 'assertVisible' in s && json(s).includes('"id":"still-result"'))).toBe(true);
  });

  /** Steps that wait for or scroll to `id` (scrollUntilVisible waits while it scrolls). */
  const reached = (steps: Steps, id: string) =>
    steps.flatMap((s, i) => {
      if ('extendedWaitUntil' in s && (s.extendedWaitUntil as Wait).visible?.id === id) return [i];
      if ('scrollUntilVisible' in s && (s.scrollUntilVisible as { element?: { id?: string } }).element?.id === id) return [i];
      if ('assertVisible' in s && (s.assertVisible as { id?: string }).id === id) return [i];
      return [];
    });

  it('premium-outcome-canceled.yaml: canceled → its message, status free, Purchase enabled (T065)', () => {
    const steps = stepsOf('premium-outcome-canceled.yaml');
    expect(launches(steps)).toEqual([{ clearState: true, arguments: { ...DEFAULT_LAUNCH, fps: '15', storePurchase: 'canceled' } }]);
    const purchaseAt = steps.findIndex((s) => 'tapOn' in s && json(s).includes('premium-purchase'));
    const messageAt = reached(steps, 'premium-message-canceled')[0] ?? -1;
    expect(messageAt).toBeGreaterThan(purchaseAt);
    expect(asserted(steps, 'premium-status-free').length + reached(steps.slice(messageAt), 'premium-status-free').length).toBeGreaterThan(0);
    expect(asserted(steps, 'premium-purchase')).toEqual([{ id: 'premium-purchase', enabled: true }]);
  });

  it('premium-outcome-failures.yaml: declined, error, store unavailable, already-owned; unverified free with no ack; the unavailable product (T065)', () => {
    const steps = stepsOf('premium-outcome-failures.yaml');
    const l = launches(steps);
    expect(l.map((x) => x.clearState)).toEqual([true, true, true]);
    expect(l[0]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, storePurchase: 'declined,error,unavailable,already-owned' });
    expect(l[1]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, storePurchase: 'unverified' });
    expect(l[2]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, storeProduct: 'unavailable' });
    const [first, second, third] = parts(steps) as [Steps, Steps, Steps];
    expect(tapped(first).filter((id) => id === 'premium-purchase')).toHaveLength(4);
    const outcomes = ['declined', 'error', 'unavailable', 'already-owned'].map((o) => reached(first, `premium-message-${o}`)[0] ?? -1);
    expect(outcomes.every((i) => i > -1)).toBe(true);
    expect([...outcomes].sort((a, b) => a - b)).toEqual(outcomes);
    expect(reached(first.slice(outcomes[3]), 'premium-status-premium').length).toBeGreaterThan(0);
    expect(reached(first.slice(outcomes[0], outcomes[1]), 'premium-status-free').length).toBeGreaterThan(0);
    // FR-016 store unavailable (SC-003): the purchase outcome, not the unavailable product; status stays free.
    expect(reached(first.slice(outcomes[2], outcomes[3]), 'premium-status-free').length).toBeGreaterThan(0);
    expect(reached(second, 'premium-message-unverified').length).toBeGreaterThan(0);
    expect(asserted(second, 'store-acks')).toEqual([{ id: 'store-acks', text: '0' }]);
    expect(waitedText(third, 'premium-price')).toEqual(['Unavailable']);
    expect(asserted(third, 'premium-purchase')).toEqual([{ id: 'premium-purchase', enabled: false }]);
    expect(asserted(third, 'premium-purchase-reason')).toHaveLength(1);
    expect(asserted(third, 'premium-restore')).toHaveLength(1);
    // FR-016: every non-success outcome is covered by this flow, the canceled flow or Jest.
    for (const o of ['declined', 'error', 'already-owned', 'unverified']) expect(json(steps)).toContain(`premium-message-${o}`);
  });

  it('premium-pending.yaml: pending → completes → premium with one ack; pending → declined → notice and free; cached pending on relaunch (T071)', () => {
    const steps = stepsOf('premium-pending.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(3);
    expect(l[0]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storePurchase: 'pending' } });
    expect(l[1]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storePurchase: 'pending' } });
    expect(l[2]?.clearState).toBeUndefined();
    expect(l[2]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, entitlement: 'pending', storeQuery: 'fail' });
    const [first, second, third] = parts(steps) as [Steps, Steps, Steps];
    expect(reached(first, 'premium-status-pending').length).toBeGreaterThan(0);
    expect(reached(first, 'premium-message-pending').length).toBeGreaterThan(0);
    expect(asserted(first, 'premium-purchase')).toEqual([{ id: 'premium-purchase', enabled: false }]);
    const completes = first.findIndex((s) => json(s).includes('"tapOn":{"id":"fake-store-pending-completes"'));
    expect(completes).toBeGreaterThan(seenAt(first, 'premium-indicator-pending'));
    expect(seenAt(first, 'premium-indicator-premium', completes)).toBeGreaterThan(completes);
    expect(waitedText(first, 'store-acks')).toEqual(['1']);
    const declined = second.findIndex((s) => json(s).includes('"tapOn":{"id":"fake-store-pending-declined"'));
    expect(declined).toBeGreaterThan(seenAt(second, 'premium-indicator-pending'));
    expect(seenAt(second, 'premium-notice-pending-failed', declined)).toBeGreaterThan(declined);
    expect(seenAt(second, 'premium-indicator-free', declined)).toBeGreaterThan(declined);
    expect(seenAt(third, 'premium-indicator-pending')).toBeGreaterThan(-1);
  });

  it('premium-restore.yaml: found → premium; none and error → their messages, status unchanged (T076)', () => {
    const steps = stepsOf('premium-restore.yaml');
    const l = launches(steps);
    expect(l.map((x) => x.arguments?.storeRestore)).toEqual(['found', 'none', 'error']);
    expect(l[0]?.arguments).toMatchObject({ ...DEFAULT_LAUNCH, storeOwned: 'owned', storeQuery: 'fail' });
    for (const x of l) expect(x.clearState).toBe(true);
    const [found, none, error] = parts(steps) as [Steps, Steps, Steps];
    for (const [part, id, after] of [
      [found, 'restore-found', 'premium'],
      [none, 'restore-none', 'free'],
      [error, 'restore-unreachable', 'free'],
    ] as const) {
      const tap = part.findIndex((s) => 'tapOn' in s && json(s).includes('premium-restore'));
      expect(tap).toBeGreaterThan(seenAt(part, 'premium-status-free'));
      const message = reached(part, `premium-message-${id}`)[0] ?? -1;
      expect(message).toBeGreaterThan(tap);
      expect(reached(part.slice(message), `premium-status-${after}`).length).toBeGreaterThan(0);
    }
  });

  it('premium-revoke.yaml: premium → Ancestry → revoke → free, switched notice, Age, crown back; family → premium (T081)', () => {
    const steps = stepsOf('premium-revoke.yaml');
    const l = launches(steps);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storeOwned: 'owned' } });
    expect(l[1]).toMatchObject({ clearState: true, arguments: { ...DEFAULT_LAUNCH, storeOwned: 'family' } });
    const [owned, family] = parts(steps) as [Steps, Steps];
    const revoke = owned.findIndex((s) => json(s).includes('"tapOn":{"id":"fake-store-revoke"'));
    expect(revoke).toBeGreaterThan(owned.findIndex((s) => json(s).includes('"tapOn":{"id":"classifier-option-ancestry"')));
    expect(revoke).toBeGreaterThan(seenAt(owned, 'premium-indicator-premium'));
    for (const id of ['premium-notice-lost-switched', 'premium-indicator-free']) expect(seenAt(owned, id, revoke)).toBeGreaterThan(revoke);
    expect(waitedText(owned.slice(revoke), 'classifier-picker')).toEqual(['.*Age.*']);
    expect(json(owned.slice(revoke))).toContain('{"assertVisible":{"id":"classifier-option-ancestry-premium"}}');
    expect(seenAt(family, 'premium-indicator-premium')).toBeGreaterThan(-1);
  });
});

// --- 007 settings flows (contracts/test-launch.md § Maestro flows; tasks T030, T041, T054, T067, T079, T093, T105)

describe('007 settings flows', () => {
  type Shown = { id?: string; text?: string };
  const shownText = (steps: Steps, id: string) =>
    steps.flatMap((s) => {
      const shown: Shown | undefined =
        'extendedWaitUntil' in s
          ? (s.extendedWaitUntil as { visible?: Shown }).visible
          : 'assertVisible' in s
            ? (s.assertVisible as Shown)
            : undefined;
      return shown?.id === id && shown.text !== undefined ? [shown.text] : [];
    });

  it('settings-appearance.yaml changes colours, size and width, survives a relaunch and shows Spanish labels (T030)', () => {
    const steps = stepsOf('settings-appearance.yaml');
    const l = launches(steps);
    expect(l[0]?.clearState).toBe(true);
    expect(l.some((x) => x.arguments?.locale === 'es')).toBe(true);
    expect(tapped(steps)).toEqual(expect.arrayContaining(['settings-option-red', 'settings-option-yellow', 'settings-option-veryLarge', 'settings-number-ok']));
    expect(shownText(steps, 'overlay-style').length).toBeGreaterThanOrEqual(2);
    expect(json(steps)).toContain('Rojo');
  });

  // SC-007: the retired consent, usage-data and ads entries sat in native's lower Privacy group, so
  // the absence check must run after scrolling Settings to the end, and on the About screen.
  const retiredCheck = (s: Steps[number]) => 'assertNotVisible' in s && /GDPR/.test(json(s.assertNotVisible));
  const scrolledTo = (s: Steps[number], id: string) => 'scrollUntilVisible' in s && json(s.scrollUntilVisible).includes(`"id":"${id}"`) && json(s.scrollUntilVisible).includes('DOWN');
  const shown = (s: Steps[number], id: string) => 'extendedWaitUntil' in s && json(s.extendedWaitUntil).includes(`"id":"${id}"`);
  /** Indexes of retired-entry checks that immediately follow an anchor step. */
  const checksAfter = (steps: Steps, isAnchor: (s: Steps[number]) => boolean) =>
    steps.flatMap((s, i) => (isAnchor(s) && steps[i + 1] !== undefined && retiredCheck(steps[i + 1]!) ? [i + 1] : []));

  it.each([
    ['settings-appearance.yaml', 2, 1],
    ['settings-about.yaml', 1, 1],
  ] as const)('%s checks SC-007 at the end of Settings and on About (en and es together cover both)', (flow, endOfSettings, about) => {
    const steps = stepsOf(flow);
    expect(checksAfter(steps, (s) => scrolledTo(s, 'settings-about')).length).toBeGreaterThanOrEqual(endOfSettings);
    expect(checksAfter(steps, (s) => shown(s, 'about-app-name')).length).toBeGreaterThanOrEqual(about);
  });

  it('settings-appearance.yaml checks SC-007 in Spanish at the end of Settings and on About', () => {
    const steps = stepsOf('settings-appearance.yaml');
    const es = steps.findIndex((s) => 'launchApp' in s && json(s).includes('"locale":"es"'));
    const tail = steps.slice(es);
    const spanish = (i: number) => /anuncios personalizados/.test(json(tail[i]));
    expect(checksAfter(tail, (s) => scrolledTo(s, 'settings-about')).filter(spanish)).toHaveLength(1);
    expect(checksAfter(tail, (s) => shown(s, 'about-app-name')).filter(spanish)).toHaveLength(1);
  });

  it('settings-numeric.yaml refuses bad input with a message and accepts valid values (T041)', () => {
    const steps = stepsOf('settings-numeric.yaml');
    const inputs = steps.filter((s) => 'inputText' in s).map((s) => s.inputText);
    expect(inputs).toEqual(expect.arrayContaining(['abc', '12', '2.5', '10']));
    expect(json(steps)).toContain('"id":"settings-number-error"');
    expect(shownText(steps, 'averaging-window-s')).toContain('10');
  });

  it('settings-privacy.yaml goes offline on Android before opening the notice and restores it on completion (T054)', () => {
    const [config, steps] = parseAllDocuments(readFileSync(join(flowsDir, 'settings-privacy.yaml'), 'utf8')).map((d) => d.toJS() as unknown) as [
      { onFlowComplete?: unknown },
      Steps,
    ];
    const offlineAt = steps.findIndex((s) => json(s).includes('setAirplaneMode'));
    const noticeAt = steps.findIndex((s) => 'tapOn' in s && (s.tapOn as { id?: string }).id === 'settings-privacy');
    expect(offlineAt).toBeGreaterThan(0);
    expect(noticeAt).toBeGreaterThan(offlineAt);
    expect(json(config.onFlowComplete)).toContain('setAirplaneMode');
    expect(json(steps)).toContain('privacy-view-online');
  });

  it('settings-detection.yaml switches the detector from fast to accurate (T067)', () => {
    const steps = stepsOf('settings-detection.yaml');
    expect(shownText(steps, 'detector-mode')).toEqual(['fast', 'accurate']);
    expect(tapped(steps)).toContain('settings-option-accurate');
  });

  it('still-reclassify.yaml opens Settings from the still screen and changes the performance mode (T068)', () => {
    const t = tapped(stepsOf('still-reclassify.yaml'));
    const gear = t.indexOf('settings-button');
    expect(gear).toBeGreaterThanOrEqual(0);
    expect(t.slice(gear, gear + 4)).toEqual(['settings-button', 'settings-performance-mode', 'settings-option-accurate', 'settings-back']);
  });

  it('settings-licenses.yaml shows the Flaticon credits and an entry with its licence text (T079)', () => {
    const steps = stepsOf('settings-licenses.yaml');
    const text = json(steps);
    for (const word of ['Freepik', 'inipagistudio']) expect(text).toContain(word);
    expect(shownText(steps, 'license-detail-text')).toHaveLength(1);
  });

  it('settings-about.yaml checks the free and premium wording and the About screen (T093)', () => {
    const steps = stepsOf('settings-about.yaml');
    expect(launches(steps).map((x) => x.arguments?.entitlement)).toEqual(['free', 'premium']);
    const text = json(steps);
    for (const id of ['about-version', 'about-disclaimer-entertainment', 'about-disclaimer-ancestry', 'about-licenses', 'about-privacy']) expect(text).toContain(`"id":"${id}"`);
  });

  it('settings-review.yaml asks once after six changes and never again after review is turned off (T105)', () => {
    const steps = stepsOf('settings-review.yaml');
    expect(launches(steps)[0]?.arguments).toMatchObject({ reviewFirstLaunchAgoMin: '120', reviewAppStartAgoMin: '10' });
    const t = tapped(steps);
    const options = t.filter((id) => id?.startsWith('classifier-option-'));
    expect(options).toHaveLength(12);
    for (const half of [options.slice(0, 6), options.slice(6)]) expect(new Set(half).size).toBe(6);
    expect(t.indexOf('settings-in-app-review')).toBeGreaterThan(t.indexOf(options[5]));
    expect(t.indexOf('test-review-advance-hour')).toBeGreaterThan(t.indexOf('settings-in-app-review'));
    expect(shownText(steps, 'review-requests').at(-1)).toBe('1');
  });
});

// --- 008 locale flows (contracts/test-launch.md § Flows; tasks T041, T052, T072, T088, T097)

describe('008 locale flows', () => {
  const expected = JSON.parse(readFileSync(join(flowsDir, 'expected-lines.json'), 'utf8')) as ExpectedLines;
  const unescapeText = (pattern: string) => pattern.replace(/\\(.)/g, '$1');
  /** Every `text` an assert or wait gives for a testID, unescaped. */
  const textsFor = (steps: Steps, id: string) =>
    steps.flatMap((s) => {
      const target = (s.assertVisible ?? (s.extendedWaitUntil as { visible?: unknown } | undefined)?.visible) as { id?: string; text?: string } | undefined;
      return target?.id === id && target.text !== undefined ? [unescapeText(target.text)] : [];
    });

  it('locale-arabic.yaml launches ar-SA, asserts rtl diagnostics, the mirrored layout, the computed line and the ar table', () => {
    const steps = stepsOf('locale-arabic.yaml');
    const ar = MESSAGE_TABLES.ar;
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.fixture])).toEqual([
      ['ar-SA', expected.locales.ar?.age?.fixture],
      ['ar-SA', expected.locales.ar?.emotions?.fixture],
    ]);
    expect(textsFor(steps, 'locale-info')[0]).toContain('locale=ar dir=rtl');
    const results = textsFor(steps, 'live-result');
    expect(results[0]).toContain(expected.locales.ar?.age?.line.text ?? '(missing)');
    // T123: the Emotions line with the ar CLDR percent pattern (Latin digits, LRM around the sign).
    expect(results[1]).toContain(expected.locales.ar?.emotions?.line.text ?? '(missing)');
    expect(results[1]).toContain(`(d+${formatPercent(0.5, 'ar').replace(/\d+/, '')})`);
    // T123: the picker is opened and lists an Arabic option; Emotions is selected after the second launch.
    const taps = tapped(steps);
    expect(taps.filter((id) => id === 'classifier-picker')).toHaveLength(2);
    expect(textsFor(steps, 'classifier-option-emotions')).toEqual([`.*${ar['classifier.emotions'] ?? '(missing)'}.*`]);
    expect(taps.at(-1)).toBe('classifier-option-emotions');
    expect(textsFor(steps, 'classifier-picker')[0]).toContain(ar['classifier.age'] ?? '(missing)');
    expect(textsFor(steps, 'premium-status-free')[0]).toContain(ar['premium.status.free'] ?? '(missing)');
    expect(textsFor(steps, 'settings-group-display')).toEqual([ar['settings.group.display']]);
    const rightOf = steps.flatMap((s) => {
      const a = s.assertVisible as { id?: string; rightOf?: { id?: string } } | undefined;
      return a?.rightOf ? [[a.id, a.rightOf.id]] : [];
    });
    expect(rightOf).toEqual([
      ['premium-indicator', 'settings-button'],
      ['bar-gallery', 'bar-take-picture'],
      // T123: the result line is right-aligned (right of the gear, which RTL puts at the left edge).
      ['live-result', 'settings-button'],
    ]);
  });

  it('locale-japanese.yaml launches with locale ja and asserts the computed lines and the ja table', () => {
    const steps = stepsOf('locale-japanese.yaml');
    const ja = MESSAGE_TABLES.ja;
    const lines = expected.locales.ja;
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.fixture])).toEqual([
      ['ja', lines?.age?.fixture],
      ['ja', lines?.emotions?.fixture],
    ]);
    const results = textsFor(steps, 'live-result');
    expect(results[0]).toContain(lines?.age?.line.text ?? '(missing)');
    expect(results[1]).toContain(lines?.emotions?.line.text ?? '(missing)');
    // The ja percent pattern "#,##0%": no space before the sign.
    expect(results[1]).toContain('(d+%)');
    expect(textsFor(steps, 'classifier-picker')[0]).toContain(ja['classifier.age'] ?? '(missing)');
    expect(textsFor(steps, 'bar-gallery')).toEqual([ja['bar.gallery']]);
    expect(textsFor(steps, 'bar-take-picture')).toEqual([ja['bar.takePicture']]);
    expect(textsFor(steps, 'premium-status-free')[0]).toContain(ja['premium.status.free'] ?? '(missing)');
    expect(textsFor(steps, 'premium-purchase')[0]).toContain(ja['premium.purchase'] ?? '(missing)');
    expect(textsFor(steps, 'settings-group-display')).toEqual([ja['settings.group.display']]);
    expect(textsFor(steps, 'settings-group-prediction')).toEqual([ja['settings.group.prediction']]);
  });

  it('locale-italian-gender.yaml launches it on the clear-Female fixture and asserts the feminine Emotions line (T113, T116, US6 AC1)', () => {
    const steps = stepsOf('locale-italian-gender.yaml');
    const lines = expected.locales.it;
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.fixture])).toEqual([['it', lines?.emotions?.fixture]]);
    expect(lines?.emotions?.fixture).toBe(expected.spanish.female.fixture);
    expect(textsFor(steps, 'locale-info')[0]).toContain('locale=it dir=ltr gendered=true');
    expect(tapped(steps)).toContain('classifier-option-emotions');
    const result = textsFor(steps, 'live-result')[0] ?? '';
    expect(result).toContain(lines?.emotions?.line.text ?? '(missing)');
    // The it percent pattern "#,##0%": no space before the sign.
    expect(result).toContain('(d+%)');
    expect(textsFor(steps, 'classifier-picker')[0]).toContain(MESSAGE_TABLES.it['classifier.emotions'] ?? '(missing)');
  });

  it('locale-pseudo.yaml launches en-XA and asserts the full bracketed pseudo text on the live screen, picker, Premium and Settings (T103, T110, FR-033)', () => {
    const steps = stepsOf('locale-pseudo.yaml');
    const pseudo = (key: MessageKey) => pseudoLocalize(EN(key), 'accented');
    const parity = expected.classifiers.age;
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.fixture])).toEqual([['en-XA', parity && 'fixture' in parity ? parity.fixture : '(missing)']]);
    expect(textsFor(steps, 'locale-info')[0]).toContain('locale=en-XA dir=ltr');
    const results = textsFor(steps, 'live-result');
    expect(results[0]).toContain(pseudo('result.age.single').replace('{age}', '100'));
    // Emotions after the picker: the en percent format en-XA uses (formatLocale en).
    expect(results[1]).toContain('] (d+%)');
    const contains = (id: string, key: MessageKey) => expect(textsFor(steps, id)[0]).toContain(pseudo(key));
    contains('classifier-picker', 'classifier.age');
    contains('bar-gallery', 'bar.gallery');
    contains('bar-take-picture', 'bar.takePicture');
    contains('classifier-option-emotions', 'classifier.emotions');
    contains('premium-status-free', 'premium.status.free');
    contains('premium-purchase', 'premium.purchase');
    contains('premium-restore', 'premium.restore');
    contains('settings-group-display', 'settings.group.display');
    // Every asserted pseudo text keeps its closing bracket (SC-007, A-17).
    for (const key of ['bar.gallery', 'premium.restore', 'settings.group.display'] as const) expect(pseudo(key).endsWith(']')).toBe(true);
    const shots = steps.flatMap((s) => (typeof s.takeScreenshot === 'string' ? [s.takeScreenshot] : []));
    expect(shots).toEqual(['locale-pseudo-live', 'locale-pseudo-picker', 'locale-pseudo-premium', 'locale-pseudo-end']);
  });

  it('locale-hebrew-per-app.yaml sets the per-app language outside the app and launches with no locale (T093, T097)', () => {
    const text = readFileSync(join(flowsDir, 'locale-hebrew-per-app.yaml'), 'utf8');
    expect(parseDeviceSetup(text)).toEqual({ appLocales: ['he'] });
    const steps = stepsOf('locale-hebrew-per-app.yaml');
    expect(launches(steps).map((l) => [l.clearState, l.arguments?.locale, l.arguments?.AppleLanguages])).toEqual([[false, undefined, '(he)']]);
    expect(textsFor(steps, 'locale-info')[0]).toContain('locale=he dir=rtl');
    const waited = steps.flatMap((s) => {
      const v = (s.extendedWaitUntil as { visible?: { id?: string; text?: string } } | undefined)?.visible;
      return v && v.id === undefined && v.text !== undefined ? [v.text] : [];
    });
    expect(waited).toEqual([MESSAGE_TABLES.he['settings.title']]);
  });

  it('locale-portuguese-permission.yaml denies the camera under pt and asserts the pt table (T072)', () => {
    const steps = stepsOf('locale-portuguese-permission.yaml');
    const pt = MESSAGE_TABLES.pt;
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.cameraPermission])).toEqual([['pt', 'denied']]);
    expect(textsFor(steps, 'permission-denied')).toEqual([pt['permission.denied.bodyWithGallery']]);
    expect(textsFor(steps, 'permission-ask-again')).toEqual([pt['permission.denied.askAgain']]);
  });

  it('locale-korean-share-failure.yaml fails the share under ko and asserts the ko banner (T088, FR-024)', () => {
    const steps = stepsOf('locale-korean-share-failure.yaml');
    expect(launches(steps).map((l) => [l.arguments?.locale, l.arguments?.shareScript])).toEqual([['ko', 'fail']]);
    expect(textsFor(steps, 'share-failed')).toEqual([MESSAGE_TABLES.ko['share.failed']]);
    const hidden = steps.flatMap((s) => {
      const a = s.assertNotVisible as { id?: string; text?: string } | undefined;
      return a?.id === 'share-failed' ? [a.text] : [];
    });
    expect(hidden).toEqual(['.*(Exception|Error|[A-Za-z]{4,}).*']);
  });
});
