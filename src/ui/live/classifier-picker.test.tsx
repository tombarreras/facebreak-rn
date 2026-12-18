// The classifier picker on the live screen (002 task T064; FR-027 to FR-029, FR-031).
import { lockedIds } from '@facebreak/core';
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

  it('lists the catalogue as menu items with the selected state and the premium marker on locked entries', async () => {
    const h = testCatalogueHarness();
    await render(<LiveScreen env={h.env} />);
    await settle();
    await press('classifier-picker');
    const age = screen.getByTestId('classifier-option-age');
    expect(age.props.accessibilityRole).toBe('menuitem');
    expect(age.props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByTestId('classifier-option-test-top-label').props.accessibilityState).toEqual({ selected: false });
    expect(screen.getByTestId('classifier-option-test-locked')).toHaveTextContent('* Test locked');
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
