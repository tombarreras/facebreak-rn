// The test-only diagnostics strip and its production stub (002 task T027; FR-040, A-20).
import { EMPTY_METRICS } from '@facebreak/core';
import { render, screen } from '@testing-library/react-native';

import * as stub from '../testing-stub/test-diagnostics';
import { TEST_DIAGNOSTICS_KIND, TestDiagnostics } from './test-diagnostics';

describe('TestDiagnostics', () => {
  it('shows the source, frame count, lens, premium requests and metrics', async () => {
    await render(
      <TestDiagnostics sourceId="fake:adult-1" frameCount={12} lens="front" premiumRequests={2} metrics={{ ...EMPTY_METRICS, firstResultMs: 412.4, resultsPerSecond: 4.96 }} />,
    );
    expect(screen.getByTestId('frame-source-id')).toHaveTextContent('fake:adult-1');
    expect(screen.getByTestId('frame-count')).toHaveTextContent('12');
    expect(screen.getByTestId('active-lens')).toHaveTextContent('front');
    expect(screen.getByTestId('premium-requests')).toHaveTextContent('2');
    expect(screen.getByTestId('first-result-ms')).toHaveTextContent('412');
    expect(screen.getByTestId('results-per-second')).toHaveTextContent('5.0');
  });

  it('shows "-" before the first result and "none" without a lens', async () => {
    await render(<TestDiagnostics sourceId="x" frameCount={0} lens={null} premiumRequests={0} metrics={EMPTY_METRICS} />);
    expect(screen.getByTestId('first-result-ms')).toHaveTextContent('-');
    expect(screen.getByTestId('active-lens')).toHaveTextContent('none');
  });

  it('shows the resolved language (008 contracts/test-launch.md)', async () => {
    await render(<TestDiagnostics sourceId="x" frameCount={0} lens={null} premiumRequests={0} metrics={EMPTY_METRICS} localization={{ tag: 'ar', direction: 'rtl', genderedLocale: true }} />);
    expect(screen.getByTestId('locale-info')).toHaveTextContent('locale=ar dir=rtl gendered=true');
  });

  it('carries the release-guard marker', () => {
    expect(TEST_DIAGNOSTICS_KIND).toBe('FACEBREAK_TEST_DIAGNOSTICS');
  });
});

describe('TestDiagnostics production stub', () => {
  it('renders nothing and has no test marker', async () => {
    await render(<stub.TestDiagnostics sourceId="x" frameCount={1} lens="back" premiumRequests={0} metrics={EMPTY_METRICS} />);
    expect(screen.queryByTestId('frame-source-id')).toBeNull();
    expect(stub.TEST_DIAGNOSTICS_KIND).not.toMatch(/^FACEBREAK_/);
  });
});

// 007 A-24 (tasks T029, T041, T067).
describe('TestDiagnostics settings fields (007)', () => {
  it('shows overlay-style, detector-mode and averaging-window-s from the settings in use and updates on change', async () => {
    const { DEFAULT_LIVE_SETTINGS } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    const view = await render(<TestDiagnostics sourceId="x" frameCount={0} lens={null} premiumRequests={0} metrics={EMPTY_METRICS} settings={DEFAULT_LIVE_SETTINGS} />);
    expect(screen.getByTestId('overlay-style')).toHaveTextContent('color=green width=5 text=white size=medium');
    expect(screen.getByTestId('detector-mode')).toHaveTextContent('fast');
    expect(screen.getByTestId('averaging-window-s')).toHaveTextContent('5');
    const changed = { ...DEFAULT_LIVE_SETTINGS, boxColor: '#FF0000', boxWidthPt: 10, textColor: '#FFFF00', fontScale: 1.5, performanceMode: 'accurate' as const, analysisTimeS: 10 };
    await view.rerender(<TestDiagnostics sourceId="x" frameCount={0} lens={null} premiumRequests={0} metrics={EMPTY_METRICS} settings={changed} />);
    expect(screen.getByTestId('overlay-style')).toHaveTextContent('color=red width=10 text=yellow size=veryLarge');
    expect(screen.getByTestId('detector-mode')).toHaveTextContent('accurate');
    expect(screen.getByTestId('averaging-window-s')).toHaveTextContent('10');
  });

  it('the production stub renders none of them', async () => {
    const { DEFAULT_LIVE_SETTINGS } = jest.requireActual<typeof import('@facebreak/core')>('@facebreak/core');
    await render(<stub.TestDiagnostics sourceId="x" frameCount={1} lens="back" premiumRequests={0} metrics={EMPTY_METRICS} settings={DEFAULT_LIVE_SETTINGS} />);
    for (const id of ['overlay-style', 'detector-mode', 'averaging-window-s']) expect(screen.queryByTestId(id)).toBeNull();
  });
});
