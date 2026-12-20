import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { preferredLocaleTags, useDeviceLocaleTags } from './device-locales';

const mockLocales = { current: [{ languageTag: 'ar-SA' }, { languageTag: 'en-US' }] as { languageTag: string }[] };

jest.mock('expo-localization', () => ({
  getLocales: () => mockLocales.current,
  useLocales: () => mockLocales.current,
}));

describe('device-locales (008 FR-008, FR-035)', () => {
  beforeEach(() => {
    mockLocales.current = [{ languageTag: 'ar-SA' }, { languageTag: 'en-US' }];
  });

  it('gives the OS preferred list in order', () => {
    expect(preferredLocaleTags()).toEqual(['ar-SA', 'en-US']);
  });

  it('gives ["en"] when the platform list is empty', () => {
    mockLocales.current = [];
    expect(preferredLocaleTags()).toEqual(['en']);
  });

  it('re-reads the list when the app becomes active', async () => {
    const listeners: ((state: string) => void)[] = [];
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: string) => void);
      return { remove: () => undefined };
    });
    const { result } = await renderHook(() => useDeviceLocaleTags());
    expect(result.current).toEqual(['ar-SA', 'en-US']);
    mockLocales.current = [{ languageTag: 'he-IL' }];
    await act(() => listeners.forEach((l) => l('background')));
    expect(result.current).toEqual(['ar-SA', 'en-US']);
    await act(() => listeners.forEach((l) => l('active')));
    expect(result.current).toEqual(['he-IL']);
    spy.mockRestore();
  });
});
