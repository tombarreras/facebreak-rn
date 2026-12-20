// The privacy notice screen (007 contracts/privacy.md § In-app screen; tasks T050, T115).
import { EN, PRIVACY_NOTICE } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PrivacyScreen } from './PrivacyScreen';

const CONFIG = { policyUrl: 'https://example.org/privacy/', contactEmail: 'someone@example.com' };

async function renderPrivacy(openUrl: (url: string) => Promise<unknown> = jest.fn(() => Promise.resolve(true))) {
  const onBack = jest.fn();
  await render(<PrivacyScreen messages={EN} config={CONFIG} onBack={onBack} openUrl={openUrl} />);
  return { onBack, openUrl };
}

describe('PrivacyScreen (007)', () => {
  it('renders every section in order under the privacy-notice root, each with a header', async () => {
    await renderPrivacy();
    expect(screen.getByTestId('privacy-notice')).toBeTruthy();
    const ids = screen.queryAllByTestId(/^privacy-section-/).map((node) => node.props.testID as string);
    expect(ids).toEqual(PRIVACY_NOTICE.map((section) => `privacy-section-${section.id}`));
    for (const section of PRIVACY_NOTICE) {
      expect(screen.getByRole('header', { name: EN(section.heading) })).toBeTruthy();
    }
    expect(screen.getByText(/never leave your device/)).toBeTruthy();
    expect(screen.getByText(/no advertising, no analytics and no tracking/)).toBeTruthy();
  });

  it('shows the contact email as text and opens a mailto: link', async () => {
    const { openUrl } = await renderPrivacy();
    expect(screen.getByText('Questions about privacy: someone@example.com')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('privacy-contact-email'));
    expect(openUrl).toHaveBeenCalledWith('mailto:someone@example.com');
  });

  it('View online opens the hosted policy URL (US3 AC2)', async () => {
    const { openUrl } = await renderPrivacy();
    await fireEvent.press(screen.getByTestId('privacy-view-online'));
    expect(openUrl).toHaveBeenCalledWith('https://example.org/privacy/');
  });

  it('ignores a failure to open the browser (edge case: no browser)', async () => {
    const rejecting = jest.fn(() => Promise.reject(new Error('no browser')));
    await renderPrivacy(rejecting);
    await fireEvent.press(screen.getByTestId('privacy-view-online'));
    await Promise.resolve();
    expect(rejecting).toHaveBeenCalledTimes(1);
  });

  it('ignores an opener that throws', async () => {
    const throwing = jest.fn(() => {
      throw new Error('no browser');
    });
    await renderPrivacy(throwing);
    await fireEvent.press(screen.getByTestId('privacy-view-online'));
    expect(throwing).toHaveBeenCalledTimes(1);
  });

  it('shows the last-updated date', async () => {
    await renderPrivacy();
    expect(screen.getByTestId('privacy-updated').props.children).toMatch(/^Last updated \d{4}-\d{2}-\d{2}$/);
  });

  it('privacy-back calls onBack (T115)', async () => {
    const { onBack } = await renderPrivacy();
    await fireEvent.press(screen.getByTestId('privacy-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('uses no fetch and no web view, so it works offline (SC-004)', () => {
    const source = readFileSync(join(__dirname, 'PrivacyScreen.tsx'), 'utf8');
    expect(source).not.toMatch(/\bfetch\(|WebView|react-native-webview|XMLHttpRequest/);
  });
});
