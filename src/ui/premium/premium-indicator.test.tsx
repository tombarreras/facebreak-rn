// The premium status indicator (006 contracts/premium-ui.md § Status indicator; tasks T047, T069).
import type { EntitlementStatus, EntitlementStatusSource } from '@facebreak/core';
import { EN } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { PREMIUM_ICONS, PremiumIndicator } from './PremiumIndicator';

function statusSource(initial: EntitlementStatus): EntitlementStatusSource & { set(status: EntitlementStatus): void } {
  let status = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => status,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      status = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

describe('PremiumIndicator (FR-020, FR-035)', () => {
  it.each([
    ['free', 'Free version. Open Premium'],
    ['pending', 'Premium purchase pending. Open Premium'],
    ['premium', 'Premium version. Open Premium'],
  ] as const)('%s: the matching image test ID, icon and label', async (status, label) => {
    await render(<PremiumIndicator source={statusSource(status)} messages={EN} onPress={jest.fn()} />);
    const button = screen.getByTestId('premium-indicator');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe(label);
    const image = screen.getByTestId(`premium-indicator-${status}`);
    expect(image.props.source).toBe(PREMIUM_ICONS[status]);
    for (const other of ['free', 'pending', 'premium'].filter((s) => s !== status)) expect(screen.queryByTestId(`premium-indicator-${other}`)).toBeNull();
  });

  it('uses the native drawables (A-18)', () => {
    expect(PREMIUM_ICONS.free).toBeDefined();
    expect(PREMIUM_ICONS.pending).not.toBe(PREMIUM_ICONS.free);
    expect(PREMIUM_ICONS.premium).not.toBe(PREMIUM_ICONS.pending);
  });

  it('has a 44×44 minimum target', async () => {
    await render(<PremiumIndicator source={statusSource('free')} messages={EN} onPress={jest.fn()} />);
    const style = StyleSheet.flatten(screen.getByTestId('premium-indicator').props.style as object) as { minWidth: number; minHeight: number };
    expect(style.minWidth).toBeGreaterThanOrEqual(44);
    expect(style.minHeight).toBeGreaterThanOrEqual(44);
  });

  it('updates the label on a status change with no separate announcement', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    const source = statusSource('free');
    await render(<PremiumIndicator source={source} messages={EN} onPress={jest.fn()} />);
    await act(() => {
      source.set('pending');
    });
    expect(screen.getByTestId('premium-indicator-pending')).toBeTruthy();
    expect(screen.getByTestId('premium-indicator').props.accessibilityLabel).toBe('Premium purchase pending. Open Premium');
    await act(() => {
      source.set('premium');
    });
    expect(screen.getByTestId('premium-indicator-premium')).toBeTruthy();
    expect(announce).not.toHaveBeenCalled();
    announce.mockRestore();
  });

  it('a tap opens Premium with no requested classifier', async () => {
    const onPress = jest.fn();
    await render(<PremiumIndicator source={statusSource('free')} messages={EN} onPress={onPress} />);
    await fireEvent.press(screen.getByTestId('premium-indicator'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
