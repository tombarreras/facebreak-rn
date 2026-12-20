// The share failure banner (005 FR-023, A-12; contracts/share-ui.md § Failure banner; tasks T065).
import { EN, messagesFor } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { SHARE_FAILED_VISIBLE_MS, ShareFailedBanner } from './ShareFailedBanner';

describe('ShareFailedBanner', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('shows nothing and announces nothing for notice 0', async () => {
    const view = await render(<ShareFailedBanner notice={0} messages={EN} />);
    expect(view.toJSON()).toBeNull();
    expect(announce).not.toHaveBeenCalled();
  });

  it('shows "Failed to share image" politely, without blocking touches, announced once, for 4 s', async () => {
    const view = await render(<ShareFailedBanner notice={1} messages={EN} />);
    const text = screen.getByTestId('share-failed');
    expect(text).toHaveTextContent('Failed to share image');
    expect(SHARE_FAILED_VISIBLE_MS).toBe(4000);
    const json = JSON.stringify(view.toJSON());
    expect(json).toContain('"pointerEvents":"none"');
    expect(json).toContain('"accessibilityLiveRegion":"polite"');
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Failed to share image');
    await view.rerender(<ShareFailedBanner notice={1} messages={EN} />);
    expect(announce).toHaveBeenCalledTimes(1);
    await act(() => {
      jest.advanceTimersByTime(SHARE_FAILED_VISIBLE_MS - 1);
    });
    expect(screen.getByTestId('share-failed')).toBeTruthy();
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByTestId('share-failed')).toBeNull();
  });

  it('each new failure shows and announces it again, restarting the 4 s', async () => {
    const view = await render(<ShareFailedBanner notice={1} messages={EN} />);
    expect(announce).toHaveBeenCalled();
    announce.mockClear();
    await act(() => {
      jest.advanceTimersByTime(3000);
    });
    await view.rerender(<ShareFailedBanner notice={2} messages={EN} />);
    expect(announce).toHaveBeenCalledTimes(1);
    await act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('share-failed')).toBeTruthy();
    await act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.queryByTestId('share-failed')).toBeNull();
  });
});

// 008 FR-024, US4 AC1 (tasks T087): the banner shows the catalogue text of the active locale only.
describe('ShareFailedBanner in Korean (008)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('renders the ko share.failed value and nothing of the error', async () => {
    const ko = messagesFor('ko');
    const view = await render(<ShareFailedBanner notice={1} messages={ko} />);
    expect(screen.getByTestId('share-failed')).toHaveTextContent(ko('share.failed'));
    expect(ko('share.failed')).not.toBe(EN('share.failed'));
    const json = JSON.stringify(view.toJSON());
    for (const fragment of ['java', 'IOException', 'boom', 'Error']) expect(json).not.toContain(fragment);
  });
});
