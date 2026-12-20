// Resolves the app language and provides it to every route (008 contracts/platform-and-ui.md;
// FR-008, FR-016, FR-035). It re-resolves when the device's preferred list changes
// (useDeviceLocaleTags) and remounts its children under the new language, so every screen
// environment, pipeline and cached message is rebuilt from the new Localization (US5 AC3). The
// native layout direction is settled first (ensureLayoutDirection, research §7): while a reload for
// the direction is pending nothing renders. The provider fails open (research A-12, §7): when the
// reload fails, the guard cannot be stored, or no reload happens within RELOAD_FALLBACK_MS, it renders
// with the platform direction and logs locally.
import type { Localization } from '@facebreak/core';
import { localizationFor } from '@facebreak/core';
import { reloadAppAsync } from 'expo';
import type { ReactNode } from 'react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { I18nManager } from 'react-native';

import type { LaunchConfig } from '../../adapters/launch-args';
import { useDeviceLocaleTags } from '../../adapters/locale/device-locales';
import type { LayoutDirectionDeps } from '../../adapters/locale/layout-direction';
import { checkLayoutDirection, ensureLayoutDirection } from '../../adapters/locale/layout-direction';
import { FilePreferenceStore } from '../../adapters/storage/file-preferences';
import { appLocalization } from './app-localization';
import { LocalizationContext } from './use-localization';

export interface LocalizationProviderProps {
  /** Reads the launch configuration; a launch-argument error falls back to English here (the route shows the error). */
  readonly readConfig: () => LaunchConfig;
  readonly children: ReactNode;
  /** Called with each newly resolved localization (tests, diagnostics). */
  readonly onResolved?: (localization: Localization) => void;
  /** The native layout direction ports; injectable for tests. */
  readonly layout?: LayoutDirectionDeps;
}

/** How long to wait for a requested reload before rendering anyway. */
export const RELOAD_FALLBACK_MS = 5000;

let defaultLayout: LayoutDirectionDeps | undefined;

/** I18nManager, expo's reloadAppAsync and the preferences.json guard. */
function nativeLayout(): LayoutDirectionDeps {
  defaultLayout ??= {
    isRTL: () => I18nManager.isRTL,
    allowRTL: (allow) => I18nManager.allowRTL(allow),
    forceRTL: (force) => I18nManager.forceRTL(force),
    reload: () => reloadAppAsync('layout direction changed with the app language'),
    store: new FilePreferenceStore(),
    log: (message) => console.warn(`[localization] ${message}`),
  };
  return defaultLayout;
}

function resolve(readConfig: () => LaunchConfig, device: readonly string[]): Localization {
  try {
    return appLocalization(readConfig(), device);
  } catch {
    return localizationFor('en', { strict: false });
  }
}

export function LocalizationProvider({ readConfig, children, onResolved, layout }: LocalizationProviderProps) {
  const device = useDeviceLocaleTags();
  const localization = useMemo(() => {
    const resolved = resolve(readConfig, device);
    onResolved?.(resolved);
    return resolved;
  }, [readConfig, device, onResolved]);
  const ports = layout ?? nativeLayout();
  const status = useMemo(() => checkLayoutDirection(localization.direction, ports), [localization.direction, ports]);
  // The direction for which waiting on a reload was given up: render with the platform direction.
  const [gaveUp, setGaveUp] = useState<string | null>(null);
  useEffect(() => {
    if (status === 'ok') return;
    const direction = localization.direction;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const renderAnyway = (why?: string) => {
      if (!active) return;
      if (why !== undefined) ports.log(why);
      setGaveUp(direction);
    };
    ensureLayoutDirection(direction, ports).then(
      (result) => {
        if (result === 'deferred') renderAnyway();
        else if (result === 'reloading') timer = setTimeout(() => renderAnyway(`no reload for layout direction ${direction} after ${String(RELOAD_FALLBACK_MS)} ms; rendering with the platform direction`), RELOAD_FALLBACK_MS);
      },
      (error: unknown) => renderAnyway(`layout direction change failed: ${String(error)}; rendering with the platform direction`),
    );
    return () => {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [status, localization.direction, ports]);
  if (status === 'needs-reload' && gaveUp !== localization.direction) return null;
  return (
    <LocalizationContext.Provider value={localization}>
      <Fragment key={`${localization.tag}:${localization.direction}`}>{children}</Fragment>
    </LocalizationContext.Provider>
  );
}
