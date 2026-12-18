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
