// The classifier picker on the live screen (002 task T064; FR-027 to FR-029, FR-031).
import type { EntitlementStatus } from '@facebreak/core';
import { CATALOGUE, lockedIds, premiumEntitlements } from '@facebreak/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { TEST_CATALOGUE, TEST_LOCKED } from '../../testing/test-catalogue';
import { LiveScreen } from './LiveScreen';
import { ageScores, emitFrame, liveHarness, settle } from './test-support/live-env';

async function press(testID: string) {
  await act(async () => {
    await fireEvent.press(screen.getByTestId(testID));
    await Promise.resolve();
  });
  await settle();
}

function testCatalogueHarness() {
  return liveHarness({ catalogue: TEST_CATALOGUE, entitlements: lockedIds([TEST_LOCKED.id]) });
}

describe('ClassifierPicker', () => {
  it('shows Age, selected by default, as an accessible button (US3 AC1)', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    const button = screen.getByTestId('classifier-picker');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Classifier, Age');
    expect(button.props.accessibilityHint).toBe('Opens the list of classifiers');
    expect(screen.getByText('Age')).toBeTruthy();
  });

  it('lists the catalogue as menu items with the selected state and the crown on locked premium entries (T079)', async () => {
    const h = testCatalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    const age = screen.getByTestId('classifier-option-age');
    expect(age.props.accessibilityRole).toBe('menuitem');
    expect(age.props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('classifier-option-test-top-label').props.accessibilityState).toEqual({ selected: false });
    const locked = screen.getByTestId('classifier-option-test-locked');
    expect(locked).toHaveTextContent(/^Test locked/);
    expect(locked).not.toHaveTextContent('*', { exact: false });
    expect(locked.props.accessibilityLabel).toBe('Test locked, premium');
    const crown = screen.getByTestId('classifier-option-test-locked-premium', { includeHiddenElements: true });
    // The row's label already says "premium"; the crown is not a separate element (research A-24).
    expect(crown.props.importantForAccessibility).toBe('no');
    expect(crown.props.accessibilityElementsHidden).toBe(true);
    expect(screen.queryByTestId('classifier-option-test-top-label-premium', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('classifier-option-age-premium', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByTestId('classifier-option-test-top-label').props.accessibilityLabel).toBe('Test top label');
  });

  it('the picker button label stays "Classifier, <name>" (research A-17)', async () => {
    const h = testCatalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
  });

  it('switches classifier: clears the result, resets the window and shows the new display (US3 AC2)', async () => {
    const h = testCatalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('Apparent age: 8');
    await press('classifier-picker');
    await press('classifier-option-test-top-label');
    expect(screen.queryByTestId('live-result')).toBeNull();
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Test top label');
    h.run.mockResolvedValue(ageScores('42'));
    await emitFrame(h.latest(), 100);
    expect(screen.getByTestId('live-result-line-0')).toHaveTextContent('42: 90%');
    // The source keeps running: a classifier change does not restart the camera.
    expect(h.sources).toHaveLength(1);
  });

  it('opens premium for a locked entry and keeps the current classifier (US3 AC3)', async () => {
    const h = testCatalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    await press('classifier-picker');
    await press('classifier-option-test-locked');
    expect(h.openPremium).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    expect(screen.getByTestId('live-result')).toBeTruthy();
    expect(screen.getByTestId('premium-requests')).toHaveTextContent('1');
  });

  it('choosing the current classifier changes nothing', async () => {
    const h = liveHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await emitFrame(h.latest(), 0);
    await press('classifier-picker');
    await press('classifier-option-age');
    expect(screen.getByTestId('live-result')).toBeTruthy();
    expect(h.loadModel).toHaveBeenCalledTimes(1);
  });
});

// 006 US3 (tasks T060): the default catalogue over the premium status.
describe('ClassifierPicker with the premium status (006 US3)', () => {
  const source = (status: EntitlementStatus) => ({ get: () => status, subscribe: () => () => undefined });

  it.each(['free', 'pending'] as const)('%s: Character Flaws carries the crown and "<name>, premium"; choosing it opens Premium with its ID and keeps Age (AC1)', async (status) => {
    const h = liveHarness({ entitlements: premiumEntitlements(source(status), CATALOGUE) });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    expect(screen.getByTestId('classifier-option-character-flaws').props.accessibilityLabel).toBe('Character Flaws, premium');
    expect(screen.getByTestId('classifier-option-character-flaws-premium', { includeHiddenElements: true })).toBeTruthy();
    await press('classifier-option-character-flaws');
    expect(h.openPremium).toHaveBeenCalledWith('character-flaws');
    expect(screen.getByTestId('classifier-picker').props.accessibilityLabel).toBe('Classifier, Age');
    expect(h.run).not.toHaveBeenCalledWith(expect.anything());
  });

  it('premium: no crown and no "premium" label (AC4)', async () => {
    const h = liveHarness({ entitlements: premiumEntitlements(source('premium'), CATALOGUE) });
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    expect(screen.getByTestId('classifier-option-character-flaws').props.accessibilityLabel).toBe('Character Flaws');
    expect(screen.queryByTestId('classifier-option-character-flaws-premium', { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByTestId('classifier-option-ancestry-premium', { includeHiddenElements: true })).toBeNull();
  });
});
