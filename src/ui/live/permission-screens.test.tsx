// Permission flow on the live screen (002 tasks T051; FR-002 to FR-006).
import { EN, messagesFor } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AppStateStatus } from 'react-native';
import { AppState } from 'react-native';

import { LiveScreen } from './LiveScreen';
import { PermissionScreens } from './PermissionScreens';
import { liveHarness, settle } from './test-support/live-env';

// AppState is mocked by jest-expo; each test gets a listener the test can call.
let appStateListener: ((state: AppStateStatus) => void) | undefined;
beforeEach(() => {
  appStateListener = undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, l) => {
    appStateListener = l;
    return { remove: () => undefined };
  });
});
afterEach(() => jest.restoreAllMocks());

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
    await Promise.resolve();
  });
  await settle();
}

describe('LiveScreen permission flow', () => {
  it('explains first and asks only after Continue; granting starts the preview (US2 AC1)', async () => {
    const h = liveHarness({
      permission: { status: 'not-determined', answer: 'grant' },
    });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByText(EN('permission.explain.title'))).toBeTruthy();
    expect(screen.getByTestId('permission-explanation')).toHaveTextContent(EN('permission.explain.body'));
    expect(h.permission.requests).toBe(0);
    expect(h.sources).toHaveLength(0);
    await press('permission-continue');
    expect(h.permission.requests).toBe(1);
    expect(screen.queryByTestId('permission-explanation')).toBeNull();
    expect(h.latest().state).toBe('running');
  });

  it('shows the denied screen after a refusal; Ask again asks once more (US2 AC2)', async () => {
    const h = liveHarness({
      permission: { status: 'not-determined', answer: 'deny' },
    });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('permission-continue');
    expect(screen.getByTestId('permission-denied')).toHaveTextContent(EN('permission.denied.body'));
    expect(screen.getByTestId('permission-denied')).not.toHaveTextContent(EN('permission.denied.gallery'), { exact: false });
    expect(h.sources).toHaveLength(0);
    h.permission.answer = 'grant';
    await press('permission-ask-again');
    expect(h.permission.requests).toBe(2);
    expect(h.latest().state).toBe('running');
  });

  it('opens the settings when the permission is permanently refused, and re-checks on return (US2 AC3)', async () => {
    const h = liveHarness({ permission: { status: 'denied' } });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('permission-blocked')).toHaveTextContent(EN('permission.blocked.body'), { exact: false });
    await press('permission-open-settings');
    expect(h.permission.settingsOpened).toBe(1);
    expect(h.permission.requests).toBe(0);
  });

  it('starts the camera when the user allowed access in Settings and comes back (US2 AC3, SC-004)', async () => {
    const h = liveHarness({ permission: { status: 'denied' } });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('permission-open-settings');
    await act(async () => {
      appStateListener?.('background');
      await Promise.resolve();
    });
    h.permission.status = 'authorized';
    await act(async () => {
      appStateListener?.('active');
      await Promise.resolve();
    });
    await settle();
    expect(screen.queryByTestId('permission-blocked')).toBeNull();
    expect(h.latest().state).toBe('running');
    expect(h.sources).toHaveLength(1);
    expect(h.permission.requests).toBe(0);
  });

  it('goes straight to the denied screen when the platform says it was refused before (A-7)', async () => {
    const h = liveHarness({
      permission: { status: 'not-determined' },
      previouslyRefused: true,
    });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('permission-denied')).toBeTruthy();
    expect(h.permission.requests).toBe(0);
  });

  it('never asks when access is already granted (US2 AC4)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(h.permission.requests).toBe(0);
    expect(screen.queryByTestId('permission-explanation')).toBeNull();
    expect(h.latest().state).toBe('running');
  });

  it('mentions the gallery only once the gallery feature is built (A-14)', async () => {
    const h = liveHarness({
      permission: { status: 'denied' },
      built: new Set(['gallery']),
    });
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('permission-blocked')).toHaveTextContent(EN('permission.denied.gallery'), { exact: false });
  });
});

describe('PermissionScreens', () => {
  const noop = () => undefined;
  it('renders nothing outside the permission modes', async () => {
    await render(<PermissionScreens mode="live" requestingFromExplanation={false} galleryBuilt={false} messages={EN} onContinue={noop} onAskAgain={noop} onOpenSettings={noop} />);
    expect(screen.queryByTestId('permission-explanation')).toBeNull();
    expect(screen.queryByTestId('permission-denied')).toBeNull();
    expect(screen.queryByTestId('permission-blocked')).toBeNull();
  });

  it('keeps the denied screen, disabled, while the prompt opened from it is showing', async () => {
    await render(<PermissionScreens mode="requesting" requestingFromExplanation={false} galleryBuilt={false} messages={EN} onContinue={noop} onAskAgain={noop} onOpenSettings={noop} />);
    expect(screen.getByTestId('permission-ask-again')).toBeDisabled();
  });
});

// 008 FR-022 (T070): one translated sentence per state, never two messages joined in code.
describe('PermissionScreens with the gallery (008)', () => {
  const noop = () => undefined;
  it.each(['en', 'pt'] as const)('the denied and blocked messages are single keys in %s', async (tag) => {
    const messages = messagesFor(tag);
    const view = await render(<PermissionScreens mode="denied" requestingFromExplanation={false} galleryBuilt messages={messages} onContinue={noop} onAskAgain={noop} onOpenSettings={noop} />);
    expect(screen.getByTestId('permission-denied')).toHaveTextContent(messages('permission.denied.bodyWithGallery'));
    await view.rerender(<PermissionScreens mode="permanently-denied" requestingFromExplanation={false} galleryBuilt messages={messages} onContinue={noop} onAskAgain={noop} onOpenSettings={noop} />);
    expect(screen.getByTestId('permission-blocked')).toHaveTextContent(messages('permission.blocked.bodyWithGallery'));
  });
});

// 008 FR-024, US4 AC1-2 (tasks T087): a failing permission request shows the ko catalogue text;
// the exception text goes to the local developer log only.
describe('permission request failure in Korean (008)', () => {
  it('shows the ko denied message and no part of the error', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ko = messagesFor('ko');
    const h = liveHarness({ permission: { status: 'not-determined' } });
    const env = { ...h.env, messages: ko, permissions: { ...h.env.permissions, request: () => Promise.reject(new Error('java.io.IOException: boom')) } };
    const view = await render(<LiveScreen env={env} />);
    await settle();
    await press('permission-continue');
    expect(screen.getByTestId('permission-denied')).toHaveTextContent(ko('permission.denied.body'), { exact: false });
    const json = JSON.stringify(view.toJSON());
    for (const fragment of ['java', 'IOException', 'boom']) expect(json).not.toContain(fragment);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('java.io.IOException: boom'))).toBe(true);
  });
});
