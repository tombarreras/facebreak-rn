// The camera-screen premium notice (006 contracts/premium-ui.md § Camera-screen notice; tasks T068).
import type { MainNotice } from '@facebreak/core';
import { EN, messagesFor } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { PremiumNoticeSource } from './PremiumNoticeBanner';
import { noticeText, PREMIUM_NOTICE_VISIBLE_MS, PremiumNoticeBanner } from './PremiumNoticeBanner';

function queue(initial: MainNotice[] = []): PremiumNoticeSource & { push(notice: MainNotice): void } {
  const notices = [...initial];
  const listeners = new Set<() => void>();
  return {
    consumeNotice: () => notices.shift() ?? null,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    push(notice) {
      notices.push(notice);
      for (const listener of [...listeners]) listener();
    },
  };
}

const text = (id: string) => screen.getByTestId(id).props.children as string;

let announce: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers();
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => {
  announce.mockRestore();
  jest.useRealTimers();
});

describe('PremiumNoticeBanner (FR-009, FR-010, A-16, A-17)', () => {
  it('pending-failed: the pending failed message', async () => {
    await render(<PremiumNoticeBanner source={queue([{ kind: 'pending-failed' }])} focused messages={EN} />);
    expect(text('premium-notice-pending-failed')).toBe(EN('premium.pending.failed'));
    expect(screen.getByTestId('premium-notice').props.accessibilityLiveRegion).toBe('polite');
  });

  it('lost: the lost message', async () => {
    await render(<PremiumNoticeBanner source={queue([{ kind: 'lost', switched: false }])} focused messages={EN} />);
    expect(text('premium-notice-lost')).toBe(EN('premium.lost'));
  });

  it('lost with switched: the switched message naming Age', async () => {
    await render(<PremiumNoticeBanner source={queue([{ kind: 'lost', switched: true }])} focused messages={EN} />);
    expect(text('premium-notice-lost-switched')).toBe('Premium is no longer active on this store account, so FaceBreak switched to Age.');
    expect(noticeText({ kind: 'lost', switched: true }, EN)).not.toContain('{classifier}');
  });

  it('a notice arriving while focused shows; it is removed after 4 s and announced once', async () => {
    const source = queue();
    await render(<PremiumNoticeBanner source={source} focused messages={EN} />);
    expect(screen.queryByTestId('premium-notice')).toBeNull();
    await act(() => {
      source.push({ kind: 'pending-failed' });
    });
    expect(screen.getByTestId('premium-notice-pending-failed')).toBeTruthy();
    expect(announce).toHaveBeenCalledTimes(1);
    await act(() => {
      jest.advanceTimersByTime(PREMIUM_NOTICE_VISIBLE_MS - 1);
    });
    expect(screen.getByTestId('premium-notice')).toBeTruthy();
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('premium-notice')).toBeNull();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('takes nothing while not focused; a notice consumed on one screen is not shown on the other (A-17)', async () => {
    const source = queue([{ kind: 'lost', switched: false }]);
    const view = await render(
      <>
        <PremiumNoticeBanner source={source} focused={false} messages={EN} />
        <PremiumNoticeBanner source={source} focused={false} messages={EN} />
      </>,
    );
    expect(screen.queryByTestId('premium-notice')).toBeNull();
    await view.rerender(
      <>
        <PremiumNoticeBanner source={source} focused messages={EN} />
        <PremiumNoticeBanner source={source} focused={false} messages={EN} />
      </>,
    );
    expect(screen.getAllByTestId('premium-notice')).toHaveLength(1);
    await view.rerender(
      <>
        <PremiumNoticeBanner source={source} focused messages={EN} />
        <PremiumNoticeBanner source={source} focused messages={EN} />
      </>,
    );
    expect(screen.getAllByTestId('premium-notice')).toHaveLength(1);
  });

  it('renders nothing without a source', async () => {
    await render(<PremiumNoticeBanner source={null} focused messages={EN} />);
    expect(screen.queryByTestId('premium-notice')).toBeNull();
  });
});

// 008 FR-024, US4 AC1 (tasks T087): each notice is the active locale's catalogue text, with the
// classifier name substituted as a parameter (no English, no raw placeholder).
describe('PremiumNoticeBanner in Korean (008)', () => {
  const ko = messagesFor('ko');
  it.each<[MainNotice, string, string]>([
    [{ kind: 'pending-failed' }, 'premium-notice-pending-failed', ko('premium.pending.failed')],
    [{ kind: 'lost', switched: false }, 'premium-notice-lost', ko('premium.lost')],
    [{ kind: 'lost', switched: true }, 'premium-notice-lost-switched', ko('premium.lost.switched', { classifier: ko('classifier.age') })],
  ])('%j renders the ko catalogue value', async (notice, id, expected) => {
    await render(<PremiumNoticeBanner source={queue([notice])} focused messages={ko} />);
    expect(text(id)).toBe(expected);
    expect(text(id)).not.toContain('{classifier}');
  });
});
