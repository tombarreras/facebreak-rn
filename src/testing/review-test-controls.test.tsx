// 007 contracts/test-launch.md § Hidden controls (T101).
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { createFakeReview } from './fake-review';
import { ADVANCE_MS, REVIEW_TEST_CONTROLS_KIND, ReviewTestControls } from './review-test-controls';

function streakSource() {
  let streak = 0;
  const listeners = new Set<() => void>();
  return {
    get streak() {
      return streak;
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    set(n: number) {
      streak = n;
      for (const l of [...listeners]) l();
    },
  };
}

describe('ReviewTestControls (007)', () => {
  it('shows the request count and the streak, and advances the clock by an hour', async () => {
    const fake = createFakeReview({ baseNow: () => 0 });
    const trigger = streakSource();
    await render(<ReviewTestControls fake={fake} trigger={trigger} />);
    expect(screen.getByTestId('review-requests').props.children).toBe('0');
    expect(screen.getByTestId('review-streak').props.children).toBe('0');
    await act(async () => {
      await fake?.port.request();
      trigger.set(3);
    });
    expect(screen.getByTestId('review-requests').props.children).toBe('1');
    expect(screen.getByTestId('review-streak').props.children).toBe('3');
    await fireEvent.press(screen.getByTestId('test-review-advance-hour'));
    expect(fake?.clock.now()).toBe(ADVANCE_MS);
    expect(ADVANCE_MS).toBe(3_600_000);
  });

  it('renders nothing without the fake (review=real)', async () => {
    await render(<ReviewTestControls fake={null} trigger={streakSource()} />);
    expect(screen.queryByTestId('review-requests')).toBeNull();
  });

  it('carries the release-guard marker', () => {
    expect(REVIEW_TEST_CONTROLS_KIND).toBe('FACEBREAK_REVIEW_TEST_CONTROLS');
  });
});
