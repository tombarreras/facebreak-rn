// LocalizationProvider (008 contracts/platform-and-ui.md; FR-008, FR-035, US5 AC3 Jest coverage).
import type { Localization } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import type { LaunchConfig } from '../../adapters/launch-args';
import { PRODUCTION_LAUNCH_CONFIG } from '../../adapters/launch-args';
import type { LayoutDirectionDeps } from '../../adapters/locale/layout-direction';
import { LAYOUT_DIRECTION_GUARD_KEY } from '../../adapters/locale/layout-direction';
import { appLocalization } from './app-localization';
import { LocalizationProvider, RELOAD_FALLBACK_MS } from './LocalizationProvider';
import { useLocalization } from './use-localization';

const mockLocales = { current: [{ languageTag: 'ja-JP' }] as { languageTag: string }[], listeners: [] as (() => void)[] };

jest.mock('expo-localization', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  return {
    getLocales: () => mockLocales.current,
    useLocales: () =>
      useSyncExternalStore(
        (listener: () => void) => {
          mockLocales.listeners.push(listener);
          return () => undefined;
        },
        () => mockLocales.current,
      ),
  };
});

/** Layout ports whose running direction already matches every language (no reload). */
function layoutPorts(isRTL: (() => boolean) | 'follow' = 'follow', stored: Record<string, string> = {}) {
  const calls: string[] = [];
  let rtl = false;
  const ports: LayoutDirectionDeps = {
    isRTL: isRTL === 'follow' ? () => rtl : isRTL,
    allowRTL: () => calls.push('allowRTL'),
    forceRTL: (force) => calls.push(`forceRTL(${String(force)})`),
    reload: () => {
      calls.push('reload');
      return Promise.resolve();
    },
    store: { write: () => Promise.resolve(), readAllSync: () => stored },
    log: (m) => calls.push(`log: ${m}`),
  };
  return { ports, calls, follow: (direction: 'ltr' | 'rtl') => (rtl = direction === 'rtl') };
}

const config = (locale?: readonly string[]): LaunchConfig => ({ ...PRODUCTION_LAUNCH_CONFIG, live: { ...PRODUCTION_LAUNCH_CONFIG.live, ...(locale ? { locale } : {}) } });

function Probe() {
  const l = useLocalization();
  return <Text testID="probe">{`${l.tag}|${l.direction}|${l.messages('settings.title')}`}</Text>;
}

describe('appLocalization', () => {
  it('uses the test override list when given, the device list otherwise', () => {
    expect(appLocalization(config(['ar-SA', 'en']), ['ja'], 'android')).toMatchObject({ tag: 'ar', direction: 'rtl', formatLocale: 'ar' });
    expect(appLocalization(config(), ['de-AT', 'en'], 'android')).toMatchObject({ tag: 'de', direction: 'ltr' });
    expect(appLocalization(config(), ['zh'], 'ios').tag).toBe('zh-Hans');
    expect(appLocalization(config(), ['zh'], 'android').tag).toBe('zh-Hant');
    expect(appLocalization(config(), ['xx'], 'android').tag).toBe('en');
  });

  it('gives a pseudo-locale definition (research A-18: ar-XB is rtl)', () => {
    const arXB = appLocalization(config(['ar-XB']), ['en'], 'android');
    expect(arXB).toMatchObject({ tag: 'ar-XB', direction: 'rtl', formatLocale: 'ar' });
    expect(arXB.messages('settings.title')).toMatch(/^\[‮.*‬\]$/u);
    const enXA = appLocalization(config(['en-XA']), ['en'], 'android');
    expect(enXA).toMatchObject({ tag: 'en-XA', direction: 'ltr', formatLocale: 'en' });
    expect(enXA.messages('settings.title')).toMatch(/^\[.*\]$/u);
  });
});

describe('LocalizationProvider', () => {
  beforeEach(() => {
    mockLocales.current = [{ languageTag: 'ja-JP' }];
    mockLocales.listeners = [];
  });

  it('exposes the resolved localization through useLocalization()', async () => {
    const resolved: Localization[] = [];
    await render(
      <LocalizationProvider readConfig={() => config()} onResolved={(l) => resolved.push(l)} layout={layoutPorts(() => false).ports}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^ja\|ltr\|/);
    expect(resolved.map((l) => l.tag)).toEqual(['ja']);
  });

  it('prefers the test override over the device list', async () => {
    await render(
      <LocalizationProvider readConfig={() => config(['he'])} layout={layoutPorts(() => true).ports}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^he\|rtl\|/);
  });

  it('re-resolves and remounts its children when the device language changes (US5 AC3)', async () => {
    const onMount = jest.fn<void, []>();
    function Counter() {
      useEffect(() => {
        onMount();
      }, []);
      return <Probe />;
    }
    const readConfig = () => config();
    const ltr = layoutPorts(() => false).ports;
    await render(
      <LocalizationProvider readConfig={readConfig} layout={ltr}>
        <Counter />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^ja\|/);
    expect(onMount).toHaveBeenCalledTimes(1);
    await act(() => {
      mockLocales.current = [{ languageTag: 'de-DE' }];
      mockLocales.listeners.forEach((l) => l());
    });
    expect(screen.getByTestId('probe')).toHaveTextContent(/^de\|ltr\|Einstellungen/);
    expect(onMount).toHaveBeenCalledTimes(2);
  });

  it('falls back to English when the launch configuration is invalid', async () => {
    await render(
      <LocalizationProvider
        layout={layoutPorts(() => false).ports}
        readConfig={() => {
          throw new Error('bad launch arguments');
        }}
      >
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^en\|ltr\|/);
  });

  it('gives English without a provider (component tests)', async () => {
    await render(<Probe />);
    expect(screen.getByTestId('probe')).toHaveTextContent(/^en\|ltr\|Settings/);
  });
});

// 008 research §7 (T055, T062, T066): children render only once the native direction is settled.
describe('LocalizationProvider layout direction', () => {
  beforeEach(() => {
    mockLocales.current = [{ languageTag: 'en-US' }];
    mockLocales.listeners = [];
  });

  it('renders nothing and reloads once when the language needs the other direction', async () => {
    const { ports, calls } = layoutPorts(() => false);
    await render(
      <LocalizationProvider readConfig={() => config(['ar-SA'])} layout={ports}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.queryByTestId('probe')).toBeNull();
    expect(calls).toEqual(['allowRTL', 'forceRTL(true)', 'reload']);
  });

  it('renders anyway with the platform direction, with a local log, when the reload fails (research A-12)', async () => {
    const { ports, calls } = layoutPorts(() => false);
    const failing: LayoutDirectionDeps = { ...ports, reload: () => Promise.reject(new Error('reload unavailable')) };
    await render(
      <LocalizationProvider readConfig={() => config(['ar-SA'])} layout={failing}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(await screen.findByTestId('probe')).toHaveTextContent(/^ar\|rtl\|/);
    expect(calls.some((c) => /^log: layout direction change failed: Error: reload unavailable/.test(c))).toBe(true);
  });

  it('renders anyway without reloading when the reload guard cannot be stored', async () => {
    const { ports, calls } = layoutPorts(() => false);
    const failing: LayoutDirectionDeps = { ...ports, store: { write: () => Promise.reject(new Error('disk full')), readAllSync: () => ({}) } };
    await render(
      <LocalizationProvider readConfig={() => config(['ar-SA'])} layout={failing}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(await screen.findByTestId('probe')).toHaveTextContent(/^ar\|rtl\|/);
    expect(calls).not.toContain('reload');
    expect(calls).toEqual(expect.arrayContaining(['allowRTL', 'forceRTL(true)']));
  });

  it('renders anyway when the requested reload does not happen in time', async () => {
    jest.useFakeTimers();
    try {
      const { ports, calls } = layoutPorts(() => false);
      await render(
        <LocalizationProvider readConfig={() => config(['ar-SA'])} layout={ports}>
          <Probe />
        </LocalizationProvider>,
      );
      expect(screen.queryByTestId('probe')).toBeNull();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(RELOAD_FALLBACK_MS - 1);
      });
      expect(screen.queryByTestId('probe')).toBeNull();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(1);
      });
      expect(screen.getByTestId('probe')).toHaveTextContent(/^ar\|rtl\|/);
      expect(calls.filter((c) => c === 'reload')).toEqual(['reload']);
      expect(calls.some((c) => c.startsWith('log: no reload for layout direction rtl'))).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders anyway, with a local log, when a reload for this direction already happened', async () => {
    const { ports, calls } = layoutPorts(() => false, { [LAYOUT_DIRECTION_GUARD_KEY]: 'rtl' });
    await render(
      <LocalizationProvider readConfig={() => config(['ar'])} layout={ports}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^ar\|rtl\|/);
    expect(calls.filter((c) => c === 'reload')).toEqual([]);
    expect(calls.some((c) => c.startsWith('log: '))).toBe(true);
  });

  it('gives ar-XB (pseudo) the rtl direction and an RTL render (research A-18)', async () => {
    await render(
      <LocalizationProvider readConfig={() => config(['ar-XB'])} layout={layoutPorts(() => true).ports}>
        <Probe />
      </LocalizationProvider>,
    );
    expect(screen.getByTestId('probe')).toHaveTextContent(/^ar-XB\|rtl\|\[/);
  });
});
