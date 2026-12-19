// The 003 catalogue on the live screen: the 11 classifiers, premium locking, multi-model
// classifiers and the display locale (003 tasks T037, T082, US6).
import type { EntitlementStatus, ModelName, Scores } from '@facebreak/core';
import { CATALOGUE, MemoryPreferenceStore, messagesFor, MODEL_LABELS, premiumEntitlements, SELECTED_CLASSIFIER_KEY } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { LiveScreen } from './LiveScreen';
import { ageScores, emitFrame, liveHarness, settle } from './test-support/live-env';
import type { LiveEnvironment } from './use-live-session';

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
    await Promise.resolve();
  });
  await settle();
}

async function choose(id: string) {
  await press('classifier-picker');
  await press(`classifier-option-${id}`);
}

/** One score per label of the model: `top` gets `topScore`, the rest share what is left. */
function peaked(model: ModelName, top: string, topScore = 0.8): Scores {
  const labels = MODEL_LABELS[model];
  const rest = (1 - topScore) / (labels.length - 1);
  return Object.fromEntries(labels.map((l) => [l, l === top ? topScore : rest]));
}

const PEAKS: Partial<Record<ModelName, Scores>> = {
  AgeModel5: ageScores('8'),
  AncestryModel9: peaked('AncestryModel9', MODEL_LABELS.AncestryModel9[0] ?? ''),
  HairStyleModel4: peaked('HairStyleModel4', 'Bald', 1),
  GenderModel2: { Female: 0.8, Male: 0.2 },
  HeadwearModel3: { Hat: 0.6, Clear: 0.4 },
  EyebrowsModel: peaked('EyebrowsModel', 'Thin Eyebrows', 0.5),
  JawModel5: peaked('JawModel5', 'Beard', 0.3),
  FeaturesFaceModel5: peaked('FeaturesFaceModel5', 'Glasses', 0.9),
};

/** A harness whose models each answer their own scores, recording every run's model and tensor. */
function catalogueHarness(status: EntitlementStatus = 'free', overrides: Partial<LiveEnvironment> = {}) {
  const runs: { model: ModelName; input: Uint8Array }[] = [];
  const loaded: ModelName[] = [];
  const loadModel = jest.fn((model: ModelName) => {
    loaded.push(model);
    return Promise.resolve({
      run: (input: Uint8Array) => {
        runs.push({ model, input });
        return Promise.resolve(PEAKS[model] ?? peaked(model, MODEL_LABELS[model][0] ?? ''));
      },
    });
  });
  const h = liveHarness({
    catalogue: CATALOGUE,
    entitlements: premiumEntitlements({ get: () => status, subscribe: () => () => undefined }, CATALOGUE),
    loadModel,
    ...overrides,
  });
  return { ...h, runs, loaded };
}

function lines(): string[] {
  const out: string[] = [];
  for (let i = 0; ; i++) {
    const line = screen.queryByTestId(`live-result-line-${i}`);
    if (!line) return out;
    out.push(String((line.props as { children?: string }).children ?? ''));
  }
}

describe('LiveScreen with the 003 catalogue (US1)', () => {
  it('lists the 11 localized names in FR-002 order', async () => {
    const h = catalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    const names = CATALOGUE.map((c) => screen.getByTestId(`classifier-option-${c.id}`).props.accessibilityLabel as string);
    expect(names).toEqual([
      'Ancestry, premium',
      'Age',
      'Character',
      'Character Flaws, premium',
      'Emotions',
      'Eye Color',
      'Face Shape',
      'Gender',
      'Hair Color',
      'Hair Style',
      'Physical Features',
    ]);
  });

  it('choosing Hair Style replaces the Age lines at once and loads only Hair Style (FR-036, US1 AC4)', async () => {
    const h = catalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(lines()[0]).toMatch(/^Apparent age: 8/);
    expect(h.loaded).toEqual(['AgeModel5']);
    await choose('hair-style');
    expect(screen.queryByText(/Apparent age/)).toBeNull();
    expect(h.loaded).toEqual(['AgeModel5', 'HairStyleModel4']);
    await emitFrame(h.latest(), 200);
    expect(lines()).toEqual(['Bald (100%)']);
    expect(screen.queryByText(/Apparent age/)).toBeNull();
  });

  it('Physical Features classifies all four models on one crop (US1 AC3)', async () => {
    const h = catalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('physical-features');
    expect(h.loaded).toEqual(['AgeModel5', 'HeadwearModel3', 'EyebrowsModel', 'JawModel5', 'FeaturesFaceModel5']);
    h.runs.length = 0;
    await emitFrame(h.latest(), 0);
    expect(h.runs.map((r) => r.model)).toEqual(['HeadwearModel3', 'EyebrowsModel', 'JawModel5', 'FeaturesFaceModel5']);
    for (const r of h.runs) expect(r.input).toEqual(h.runs[0]?.input);
    expect(lines()).toEqual(['Glasses (90%)', 'Hat (60%)', 'Thin Eyebrows (50%)', 'Beard (30%)']);
  });
});

describe('LiveScreen premium classifiers (US3)', () => {
  it.each(['free', 'pending'] as const)('with %s, Ancestry keeps Age, calls the premium entry point and runs no premium model (FR-005, SC-007)', async (status) => {
    const h = catalogueHarness(status);
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    await choose('ancestry');
    expect(h.openPremium).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('premium-requests')).toHaveTextContent('1');
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    expect(lines()[0]).toMatch(/^Apparent age: 8/);
    await choose('character-flaws');
    expect(h.openPremium).toHaveBeenCalledTimes(2);
    await emitFrame(h.latest(), 200);
    expect(h.loaded).not.toContain('AncestryModel9');
    expect(h.loaded).not.toContain('CharacterFlawsModel3');
    expect(h.runs.every((r) => r.model === 'AgeModel5')).toBe(true);
  });

  it('with premium, Ancestry has no crown and shows Ancestry lines (US3 AC3)', async () => {
    const h = catalogueHarness('premium');
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    expect(screen.queryByTestId('classifier-option-ancestry-premium', { includeHiddenElements: true })).toBeNull();
    await press('classifier-option-ancestry');
    expect(h.openPremium).not.toHaveBeenCalled();
    await emitFrame(h.latest(), 0);
    expect(h.loaded).toContain('AncestryModel9');
    expect(lines()[0]).toMatch(/^.+ \(\d+%\)$/);
  });
});

describe('LiveScreen display locale (US6)', () => {
  it('in es, Gender is worded from GenderModel2 with the es percent pattern, loading GenderModel2 once', async () => {
    const h = catalogueHarness('free', { locale: 'es', messages: messagesFor('es') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('gender');
    expect(h.loaded.filter((m) => m === 'GenderModel2')).toHaveLength(1);
    h.runs.length = 0;
    await emitFrame(h.latest(), 0);
    expect(h.runs.map((r) => r.model)).toEqual(['GenderModel2']);
    expect(lines()[0]).toBe('Femenina (80 %)');
  });

  it('in es, a gendered classifier also loads and runs GenderModel2 for the wording form (FR-026)', async () => {
    const h = catalogueHarness('free', { locale: 'es', messages: messagesFor('es') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('emotions');
    expect(h.loaded).toEqual(['AgeModel5', 'EmotionsModel1600', 'GenderModel2']);
    h.runs.length = 0;
    await emitFrame(h.latest(), 0);
    expect(h.runs.map((r) => r.model)).toEqual(['EmotionsModel1600', 'GenderModel2']);
  });

  it('in en, gendered classifiers never load GenderModel2', async () => {
    const h = catalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('character');
    await emitFrame(h.latest(), 0);
    expect(h.loaded).toEqual(['AgeModel5', 'CharacterModel4']);
  });
});

describe('LiveScreen framing (US4)', () => {
  it('shows the entertainment line iff result lines are shown, the Ancestry line only for Ancestry, and keeps both out of live-result (FR-029 to FR-031, FR-040)', async () => {
    const h = catalogueHarness('premium');
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.queryByTestId('framing-entertainment')).toBeNull();
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('framing-entertainment')).toBeTruthy();
    expect(screen.queryByTestId('framing-ancestry')).toBeNull();
    const label = screen.getByTestId('live-result').props.accessibilityLabel as string;
    expect(label).not.toContain('Just for fun');
    await choose('ancestry');
    // The lines clear on a classifier change, and the framing with them.
    expect(screen.queryByTestId('framing-entertainment')).toBeNull();
    await emitFrame(h.latest(), 200);
    expect(screen.getByTestId('framing-entertainment')).toBeTruthy();
    expect(screen.getByTestId('framing-ancestry')).toHaveTextContent('A guess from a face, not a DNA test.');
    expect(screen.getByTestId('live-result').props.accessibilityLabel).not.toContain('DNA');
    // No face: no result and no framing (US4 AC3).
    h.detect.mockResolvedValue([]);
    await emitFrame(h.latest(), 400);
    expect(screen.queryByTestId('live-result')).toBeNull();
    expect(screen.queryByTestId('framing-entertainment')).toBeNull();
    expect(screen.queryByTestId('framing-ancestry')).toBeNull();
  });

  it('never announces the framing (FR-040)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    announce.mockClear();
    const h = catalogueHarness('premium');
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('ancestry');
    await emitFrame(h.latest(), 0);
    expect(announce).toHaveBeenCalled();
    for (const [text] of announce.mock.calls) {
      expect(text).not.toContain('Just for fun');
      expect(text).not.toContain('DNA');
    }
    announce.mockRestore();
  });
});

// 007 (FR-070, FR-072) also records review.firstLaunchAt on the first session, so these tests look only at the selection key.
const selectionWrites = (store: MemoryPreferenceStore) => store.writes.filter((w) => w.key === SELECTED_CLASSIFIER_KEY);

describe('LiveScreen saved selection (US5)', () => {
  it('starts on the saved classifier: nothing loads or classifies as Age first (FR-032)', async () => {
    const preferences = new MemoryPreferenceStore({ [SELECTED_CLASSIFIER_KEY]: 'emotions' });
    const h = catalogueHarness('free', { preferences });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Emotions');
    await emitFrame(h.latest(), 0);
    expect(h.loaded).toEqual(['EmotionsModel1600']);
    expect(h.runs.map((r) => r.model)).toEqual(['EmotionsModel1600']);
    expect(selectionWrites(preferences)).toEqual([]);
  });

  it('saves a choice (FR-033)', async () => {
    const preferences = new MemoryPreferenceStore();
    const h = catalogueHarness('free', { preferences });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await choose('hair-color');
    expect(selectionWrites(preferences)).toEqual([{ key: SELECTED_CLASSIFIER_KEY, value: 'hair-color' }]);
    await choose('ancestry');
    expect(selectionWrites(preferences)).toHaveLength(1);
  });

  it('a saved premium classifier waits for the entitlement and is applied when it arrives (FR-035, A-8)', async () => {
    let status: EntitlementStatus = 'free';
    const listeners = new Set<() => void>();
    const source = { get: () => status, subscribe: (l: () => void) => (listeners.add(l), () => listeners.delete(l)) };
    const preferences = new MemoryPreferenceStore({ [SELECTED_CLASSIFIER_KEY]: 'ancestry' });
    const h = catalogueHarness('free', { preferences, entitlements: premiumEntitlements(source, CATALOGUE) });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    expect(h.openPremium).not.toHaveBeenCalled();
    await act(async () => {
      status = 'premium';
      for (const l of listeners) l();
      await Promise.resolve();
    });
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Ancestry');
    await press('classifier-picker');
    expect(screen.queryByTestId('classifier-option-ancestry-premium', { includeHiddenElements: true })).toBeNull();
    expect(selectionWrites(preferences)).toEqual([]);
  });

  it('a failing store still lets the user switch, with no error shown (FR-034)', async () => {
    const preferences = new MemoryPreferenceStore();
    preferences.failReads = true;
    preferences.failWrites = true;
    const h = catalogueHarness('free', { preferences });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    await choose('gender');
    await emitFrame(h.latest(), 0);
    expect(lines()[0]).toMatch(/^(Female|Male) \(\d+%\)$/);
    expect(screen.queryByTestId('analysis-unavailable')).toBeNull();
    expect(screen.queryByTestId('camera-unavailable')).toBeNull();
  });
});

describe('LiveScreen in Spanish (US6, T111)', () => {
  it('names the classifiers from the es table and keeps the crown label pattern', async () => {
    const h = catalogueHarness('free', { locale: 'es', messages: messagesFor('es') });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    const es = messagesFor('es');
    for (const c of CATALOGUE) {
      const label = screen.getByTestId(`classifier-option-${c.id}`).props.accessibilityLabel as string;
      expect(label.startsWith(es(c.nameKey))).toBe(true);
    }
    expect(es('classifier.age')).not.toBe('Age');
  });
});
