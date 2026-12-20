// The native layout direction follows the app language (008 research §7, A-12; FR-016). React
// Native reads I18nManager's direction once at start, so a language whose direction differs from the
// running layout needs allowRTL/forceRTL and one app reload. A guard in the 003 preferences.json
// store (key `layoutDirection.reloadTarget`) records the direction a reload was made for: when the
// layout still differs after that reload, the app renders anyway and logs locally (no reload loop).
//
// Both flags follow the target (research A-48): on Android, I18nUtil.isRTL is
// `forced || (allowed && device language is RTL)`, so an LTR app language on a device whose own
// language is right-to-left but not shipped (Pashto, Sorani, Uyghur, Sindhi, Yiddish, Dhivehi: all
// resolve to English) stays mirrored unless RTL is also disallowed.
import type { Direction, PreferenceStore } from '@facebreak/core';

export const LAYOUT_DIRECTION_GUARD_KEY = 'layoutDirection.reloadTarget';

export type LayoutDirectionStatus = 'ok' | 'needs-reload' | 'mismatch';

/**
 * `ok`: already right; `reloading`: a reload was asked for; `mismatch`: a reload for this target
 * already happened and did not help; `deferred`: the guard could not be stored, so the flags were set
 * for the next start without a reload (a reload without the guard could loop).
 */
export type LayoutDirectionResult = 'ok' | 'reloading' | 'mismatch' | 'deferred';

export interface LayoutDirectionDeps {
  /** The running layout (I18nManager.isRTL). */
  readonly isRTL: () => boolean;
  readonly allowRTL: (allow: boolean) => void;
  readonly forceRTL: (force: boolean) => void;
  readonly reload: () => Promise<void>;
  readonly store: Pick<PreferenceStore, 'write'> & { readAllSync?: () => Record<string, string> };
  /** Local developer log only (never shown, never sent). */
  readonly log: (message: string) => void;
}

/** What has to happen for the target direction; pure apart from reading the guard. */
export function checkLayoutDirection(target: Direction, deps: Pick<LayoutDirectionDeps, 'isRTL' | 'store'>): LayoutDirectionStatus {
  if (deps.isRTL() === (target === 'rtl')) return 'ok';
  const guard = deps.store.readAllSync?.()[LAYOUT_DIRECTION_GUARD_KEY];
  return guard === target ? 'mismatch' : 'needs-reload';
}

/** Sets the native flags so the next start lays out in the target direction whatever the device language. */
function applyDirection(target: Direction, deps: LayoutDirectionDeps): void {
  const rtl = target === 'rtl';
  deps.allowRTL(rtl);
  deps.forceRTL(rtl);
}

/**
 * Brings the native layout to the target direction: `ok` when it already matches; otherwise one
 * reload per target (`reloading`), and `mismatch` when a reload for this target already happened.
 * Rejects only when the reload itself fails (the caller renders anyway).
 */
export async function ensureLayoutDirection(target: Direction, deps: LayoutDirectionDeps): Promise<LayoutDirectionResult> {
  const status = checkLayoutDirection(target, deps);
  if (status === 'ok') return 'ok';
  if (status === 'mismatch') {
    deps.log(`layout direction is ${deps.isRTL() ? 'rtl' : 'ltr'} after a reload for ${target}; rendering without another reload`);
    return 'mismatch';
  }
  try {
    await deps.store.write(LAYOUT_DIRECTION_GUARD_KEY, target);
  } catch (error) {
    applyDirection(target, deps);
    deps.log(`could not store the layout direction guard (${String(error)}); ${target} applies from the next start, no reload`);
    return 'deferred';
  }
  applyDirection(target, deps);
  await deps.reload();
  return 'reloading';
}
