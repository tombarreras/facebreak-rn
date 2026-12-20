// What the live and still screens share (004 research §8): one classifier selection, one model
// cache, one detector per performance mode and one premium-request count, created once per process
// (module singleton) so a change on either screen applies on both (FR-018) and models load once.
import type { Catalogue, Clock, Entitlements, Frame, InteractionSink, LiveSettings, MainNotice, ModelName, OpenPremium, PremiumController, PreferenceStore, Rect, ReviewPort, Scores } from '@facebreak/core';
import { DEFAULT_CLASSIFIER_ID, MemoryPreferenceStore, ReviewTrigger, SelectionController, SettingsController, SYSTEM_CLOCK } from '@facebreak/core';

import type { ReviewInteractions } from './review/review-interactions';
import { createReviewInteractions } from './review/review-interactions';

/** A loaded model: one [1, 224, 224, 3] uint8 input in, scores per label out. */
export interface LoadedModel {
  run(input: Uint8Array): Promise<Scores>;
}

export type Detector = (frame: Frame) => Promise<Rect[]>;

/** Loaded models by name, shared by every consumer; a model is loaded at most once at a time. */
export class ModelCache {
  private readonly runners = new Map<ModelName, LoadedModel>();
  private readonly loading = new Map<ModelName, Promise<void>>();

  constructor(private readonly load: (name: ModelName) => Promise<LoadedModel>) {}

  has(name: ModelName): boolean {
    return this.runners.has(name);
  }

  add(name: ModelName, model: LoadedModel): void {
    this.runners.set(name, model);
  }

  /** Loads the missing models; rejects when any fails (a later call tries that one again). */
  async ensure(names: readonly ModelName[]): Promise<void> {
    await Promise.all(
      names
        .filter((name) => !this.runners.has(name))
        .map((name) => {
          let pending = this.loading.get(name);
          if (!pending) {
            pending = this.load(name).then(
              (model) => {
                this.loading.delete(name);
                this.runners.set(name, model);
              },
              (error: unknown) => {
                this.loading.delete(name);
                throw error;
              },
            );
            this.loading.set(name, pending);
          }
          return pending;
        }),
    );
  }

  readonly classify = (model: ModelName, tensor: Uint8Array): Promise<Scores> => {
    const runner = this.runners.get(model);
    return runner ? runner.run(tensor) : Promise.reject(new Error(`${model} is not loaded`));
  };
}

/** Times a locked classifier opened premium (test diagnostics `premium-requests`). */
export class PremiumRequestCounter {
  private count = 0;
  private readonly listeners = new Set<() => void>();

  readonly get = (): number => this.count;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  increment(): void {
    this.count += 1;
    for (const listener of [...this.listeners]) listener();
  }
}

/**
 * 005 FR-029, A-17: the review streak's non-classifier interactions (every Share tap). 007 connects
 * it to the review trigger (`onInteraction`); the count is what test builds show (`share-interactions`).
 */
export class InteractionCounter implements InteractionSink {
  private count = 0;
  private readonly listeners = new Set<() => void>();
  private readonly onInteraction: () => void;

  constructor(onInteraction: () => void = () => undefined) {
    this.onInteraction = onInteraction;
  }

  readonly get = (): number => this.count;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly nonClassifierInteraction = (): void => {
    this.count += 1;
    this.onInteraction();
    for (const listener of [...this.listeners]) listener();
  };
}

/** The review service AppServices starts its trigger with (src/testing/fake-review.ts ReviewSetup). */
export interface ReviewServiceSetup {
  readonly port: ReviewPort;
  readonly clock: Clock;
  /** Stored times that replace preferences.json's (test seeds only). */
  readonly snapshot?: Readonly<Record<string, string>>;
  /** The session start, when seeded in the past (test builds). */
  readonly appStartAt?: number;
  /** The fake's request count and clock control (test builds), or null. */
  readonly fake?: { requests(): number; advance(ms: number): void; subscribe(listener: () => void): () => void } | null;
}

const NO_REVIEW_PORT: ReviewPort = { request: () => Promise.resolve() };

export interface AppServicesDeps {
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  readonly openPremium?: OpenPremium;
  /** 006: the entitlement controller behind `entitlements` (contracts/premium-ui.md § Wiring). */
  readonly premium?: PremiumController;
  readonly preferences?: PreferenceStore;
  /** 007 contracts/review.md § Wiring: the review port and clock (the fake in test builds) and test seeds. */
  readonly review?: ReviewServiceSetup;
  loadModel(name: ModelName): Promise<LoadedModel>;
  createDetector(performanceMode: LiveSettings['performanceMode']): Detector;
}

export interface AppServices {
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  readonly selection: SelectionController;
  readonly models: ModelCache;
  readonly premiumRequests: PremiumRequestCounter;
  /** 005: Share taps for the review streak (FR-029); counted, no other effect until 007. */
  readonly interactions: InteractionCounter;
  /**
   * 007: the stored settings (contracts/settings-core.md), built once from the preferences read
   * synchronously at start-up (A-8), so the first frame already uses them (SC-002).
   */
  readonly settings: SettingsController;
  /** 007 FR-070 to FR-073: the review trigger, started once per cold start, and what screens report to it. */
  readonly reviewTrigger: ReviewTrigger;
  readonly review: ReviewInteractions;
  /** 007: the fake review service's test hooks (test builds), or null. */
  readonly reviewFake: ReviewServiceSetup['fake'];
  /** Reads the saved selection once; every later call returns the same promise. */
  startSelection(): Promise<string>;
  /** One detector per performance mode (FR-025). */
  createDetector(performanceMode: LiveSettings['performanceMode']): Detector;
  /** The user picked a classifier on either screen: saved and applied, or premium opened (FR-018). */
  choose(classifierId: string): { readonly openedPremium: boolean };
  /** 006: the premium controller, when the app has one. */
  readonly premium: PremiumController | null;
  /**
   * 006 A-17: the oldest camera-screen notice, once. A `lost` notice says whether the selection
   * switched from a premium classifier to Age (FR-010, A-16).
   */
  consumeNotice(): MainNotice | null;
}

export function createAppServices(deps: AppServicesDeps): AppServices {
  const preferences = deps.preferences ?? new MemoryPreferenceStore();
  const selection = new SelectionController(deps.catalogue, deps.entitlements, preferences);
  let snapshot: Record<string, string> = {};
  try {
    snapshot = preferences.readAllSync?.() ?? {};
  } catch {
    snapshot = {};
  }
  const settings = new SettingsController(snapshot, preferences);
  // 007 contracts/review.md § Wiring: one trigger per cold start, enabled by the In-App review setting.
  const reviewSetup = deps.review ?? { port: NO_REVIEW_PORT, clock: SYSTEM_CLOCK };
  const reviewTrigger = new ReviewTrigger({
    clock: reviewSetup.clock,
    snapshot: { ...snapshot, ...(reviewSetup.snapshot ?? {}) },
    writer: preferences,
    enabled: () => settings.values().inAppReview,
  });
  reviewTrigger.sessionStarted(reviewSetup.appStartAt);
  const review = createReviewInteractions(reviewTrigger, reviewSetup.port);
  const models = new ModelCache((name) => deps.loadModel(name));
  const premiumRequests = new PremiumRequestCounter();
  // 005 FR-029: every Share tap is a non-classifier interaction for the review streak.
  const interactions = new InteractionCounter(() => review.interaction('share'));
  const detectors = new Map<string, Detector>();
  let started: Promise<string> | null = null;
  const premium = deps.premium ?? null;
  // FR-010, A-16: whether the last loss switched the selection to Age.
  let lostSwitched = false;
  if (premium) {
    // 003 FR-035: a premium classifier saved earlier comes back once premium arrives.
    deps.entitlements.subscribe(() => selection.entitlementsChanged());
    premium.onLost(() => {
      const before = selection.selectedId;
      const after = selection.entitlementLost();
      lostSwitched = before !== after && after === DEFAULT_CLASSIFIER_ID;
    });
  }
  return {
    catalogue: deps.catalogue,
    entitlements: deps.entitlements,
    selection,
    models,
    premiumRequests,
    interactions,
    settings,
    reviewTrigger,
    review,
    reviewFake: reviewSetup.fake ?? null,
    startSelection: () => (started ??= selection.start()),
    createDetector(performanceMode) {
      let detector = detectors.get(performanceMode);
      if (!detector) {
        detector = deps.createDetector(performanceMode);
        detectors.set(performanceMode, detector);
      }
      return detector;
    },
    choose(classifierId) {
      const before = selection.selectedId;
      const result = selection.userChose(classifierId);
      if (result.openPremium) {
        // 007 FR-071: a locked classifier is an interaction that starts the streak again.
        review.classifierChosen({ changed: false, openPremium: true });
        if (deps.openPremium) {
          deps.openPremium(classifierId);
          premiumRequests.increment();
          return { openedPremium: true };
        }
        return { openedPremium: false };
      }
      // A-11: only a different classifier counts; choosing the current one is not an interaction.
      review.classifierChosen({ changed: selection.selectedId !== before, openPremium: false });
      return { openedPremium: false };
    },
    premium,
    consumeNotice() {
      const notice = premium?.consumeNotice() ?? null;
      if (notice?.kind === 'lost') return { kind: 'lost', switched: lostSwitched };
      return notice;
    },
  };
}

let shared: AppServices | null = null;

/** The process-wide services, created by `create` on first use. */
export function getAppServices(create: () => AppServices): AppServices {
  shared ??= create();
  return shared;
}

/** Tests only: forget the process-wide services. */
export function resetAppServices(): void {
  shared = null;
}
