# Contract: Saved Classifier Selection

Core `packages/core/src/preferences/`; adapter `src/adapters/storage/file-preferences.ts`. State
table: [data-model.md](../data-model.md) § PreferenceStore and saved selection.

## Core

```ts
export interface PreferenceStore {
  read(key: string): Promise<string | null>;     // rejects or returns null when unreadable
  write(key: string, value: string): Promise<void>;
}
export class MemoryPreferenceStore implements PreferenceStore { /* tests */ }

export const SELECTED_CLASSIFIER_KEY = 'selectedClassifier';

export class SelectionController {
  constructor(catalogue: Catalogue, entitlements: Entitlements, store: PreferenceStore);
  /** Reads the saved ID (errors → null) and returns the launch selection (FR-034, FR-035). */
  start(): Promise<string>;
  readonly selectedId: string;
  /** User picked an entry (FR-005, FR-033). Saves when the selection changes; a failed save is ignored. */
  userChose(id: string): { selectedId: string; openPremium: boolean };
  /** 006 FR-028 chose for the user; saved like a user choice (FR-039). */
  premiumGranted(id: string): string;
  /** Call on Entitlements.subscribe; applies a pending saved premium ID (FR-035). */
  entitlementsChanged(): string;
  /** 006 FR-010: back to Age without saving (FR-039). */
  entitlementLost(): string;
  subscribe(listener: (selectedId: string) => void): () => void;
}
```

Guarantees (unit-tested): never selects a locked ID; never opens premium by itself; a write is issued
only from `userChose` / `premiumGranted`; a rejected `read` or `write` is never surfaced.

## Adapter

- File `preferences.json` in `Paths.document` (`expo-file-system`), content
  `{"version":1,"values":{"selectedClassifier":"hair-color"}}`.
- `read`: missing file → `null`; unparsable file or wrong version → `null` (FR-034).
- `write`: read-modify-write of the whole object, serialized through one promise chain so writes
  never interleave.
- Never sends anything off the device; no other file is created.

## Live screen

`use-live-session` awaits `controller.start()` before creating the pipeline (the screen shows its
normal starting state meanwhile), uses `controller.userChose` in `choose`, subscribes
`controller.entitlementsChanged` to `env.entitlements.subscribe`, and switches the pipeline whenever
`controller` reports a new `selectedId` (resetting averaging, FR-036).
