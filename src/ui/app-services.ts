// What the live and still screens share (004 research §8): one classifier selection, one model
// cache, one detector per performance mode and one premium-request count, created once per process
// (module singleton) so a change on either screen applies on both (FR-018) and models load once.
import type { Catalogue, Entitlements, Frame, InteractionSink, LiveSettings, ModelName, OpenPremium, PreferenceStore, Rect, Scores } from '@facebreak/core';
import { MemoryPreferenceStore, SelectionController } from '@facebreak/core';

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
 * 005 FR-029, A-17: the review streak's non-classifier interactions (every Share tap). Nothing reacts
 * to them until 007 connects the review streak, so in production a call has no effect; the count is
 * what test builds show (`share-interactions`).
 */
export class InteractionCounter implements InteractionSink {
  private count = 0;
  private readonly listeners = new Set<() => void>();

  readonly get = (): number => this.count;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly nonClassifierInteraction = (): void => {
    this.count += 1;
    for (const listener of [...this.listeners]) listener();
  };
}

export interface AppServicesDeps {
  readonly catalogue: Catalogue;
  readonly entitlements: Entitlements;
  readonly openPremium?: OpenPremium;
  readonly preferences?: PreferenceStore;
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
  /** Reads the saved selection once; every later call returns the same promise. */
  startSelection(): Promise<string>;
  /** One detector per performance mode (FR-025). */
  createDetector(performanceMode: LiveSettings['performanceMode']): Detector;
  /** The user picked a classifier on either screen: saved and applied, or premium opened (FR-018). */
  choose(classifierId: string): { readonly openedPremium: boolean };
}

export function createAppServices(deps: AppServicesDeps): AppServices {
  const selection = new SelectionController(deps.catalogue, deps.entitlements, deps.preferences ?? new MemoryPreferenceStore());
  const models = new ModelCache((name) => deps.loadModel(name));
  const premiumRequests = new PremiumRequestCounter();
  const interactions = new InteractionCounter();
  const detectors = new Map<string, Detector>();
  let started: Promise<string> | null = null;
  return {
    catalogue: deps.catalogue,
    entitlements: deps.entitlements,
    selection,
    models,
    premiumRequests,
    interactions,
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
      const result = selection.userChose(classifierId);
      if (result.openPremium && deps.openPremium) {
        deps.openPremium();
        premiumRequests.increment();
        return { openedPremium: true };
      }
      return { openedPremium: false };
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
