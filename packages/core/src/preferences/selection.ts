// The saved classifier selection (003 FR-032 to FR-036, FR-039; contracts/selection-persistence.md;
// data-model.md § State transitions). Pure logic over a catalogue, the entitlements and a store.
import type { Catalogue } from '../classifiers/definition.ts';
import { DEFAULT_CLASSIFIER_ID, findClassifier } from '../classifiers/definition.ts';
import type { Entitlements } from '../classifiers/entitlements.ts';
import type { PreferenceStore } from './store.ts';
import { SELECTED_CLASSIFIER_KEY } from './store.ts';

export class SelectionController {
  private readonly catalogue: Catalogue;
  private readonly entitlements: Entitlements;
  private readonly store: PreferenceStore;
  private readonly listeners = new Set<(selectedId: string) => void>();
  private current: string = DEFAULT_CLASSIFIER_ID;
  private pending: string | null = null;
  private chosen = false;
  /** 006 FR-010: the premium classifier that entitlementLost replaced, restored on a regain (FR-035). */
  private lost: string | null = null;

  constructor(catalogue: Catalogue, entitlements: Entitlements, store: PreferenceStore) {
    this.catalogue = catalogue;
    this.entitlements = entitlements;
    this.store = store;
  }

  get selectedId(): string {
    return this.current;
  }

  /** A saved premium ID waiting for the entitlement (FR-035). */
  get pendingSavedId(): string | null {
    return this.pending;
  }

  /** The user picked an unlocked entry since launch. */
  get userHasChosen(): boolean {
    return this.chosen;
  }

  /** Reads the saved ID (errors → null) and returns the launch selection (FR-034, FR-035). */
  async start(): Promise<string> {
    let saved: string | null = null;
    try {
      saved = await this.store.read(SELECTED_CLASSIFIER_KEY);
    } catch {
      saved = null;
    }
    if (saved !== null && findClassifier(this.catalogue, saved) !== undefined && !this.chosen) {
      if (this.entitlements.isLocked(saved)) this.pending = saved;
      else this.set(saved);
    }
    return this.current;
  }

  /** The user picked an entry (FR-005, FR-033). Saves when the selection changes; a failed save is ignored. */
  userChose(id: string): { selectedId: string; openPremium: boolean } {
    if (findClassifier(this.catalogue, id) === undefined) return { selectedId: this.current, openPremium: false };
    if (this.entitlements.isLocked(id)) return { selectedId: this.current, openPremium: true };
    this.chosen = true;
    this.pending = null;
    this.lost = null;
    if (id !== this.current) {
      this.set(id);
      this.save(id);
    }
    return { selectedId: this.current, openPremium: false };
  }

  /** 006 FR-028 chose for the user; saved like a user choice (FR-039). */
  premiumGranted(id: string): string {
    return this.userChose(id).selectedId;
  }

  /** Call on Entitlements.subscribe; applies a pending saved premium ID (FR-035, US5 AC3). */
  entitlementsChanged(): string {
    const pending = this.pending;
    if (pending !== null && !this.chosen && !this.entitlements.isLocked(pending)) {
      this.pending = null;
      this.set(pending);
    }
    const lost = this.lost;
    if (lost !== null && !this.entitlements.isLocked(lost)) {
      this.lost = null;
      this.set(lost);
    }
    return this.current;
  }

  /** 006 FR-010: back to Age without saving when the selection is now locked (FR-039). */
  entitlementLost(): string {
    if (this.entitlements.isLocked(this.current)) {
      // The saved selection stays; a regain in this launch selects it again (006 US7, 003 FR-035).
      this.lost = this.current;
      this.set(DEFAULT_CLASSIFIER_ID);
    }
    return this.current;
  }

  subscribe(listener: (selectedId: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private set(id: string): void {
    if (id === this.current) return;
    this.current = id;
    for (const listener of this.listeners) listener(id);
  }

  private save(id: string): void {
    // A failed save is never surfaced (FR-034, research A-4).
    this.store.write(SELECTED_CLASSIFIER_KEY, id).catch(() => undefined);
  }
}
