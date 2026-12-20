// One licence entry (007 contracts/settings-ui.md § Licenses list; T078, T115; FR-054).
import type { LicenceEntry } from '@facebreak/core';
import { EN } from '@facebreak/core';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { LicenseDetailScreen } from './LicenseDetailScreen';

const MIT: LicenceEntry = { id: 'npm:react-native@0.88.1', source: 'npm', name: 'react-native', version: '0.88.1', licence: 'MIT', text: 'MIT License\n\nCopyright (c) Meta', url: 'https://reactnative.dev' };
const NO_URL: LicenceEntry = { ...MIT, id: 'ios:x@1', source: 'ios', name: 'X', version: '1', url: null };

async function renderDetail(entry: LicenceEntry | undefined, openUrl = jest.fn(() => Promise.resolve(true))) {
  const onBack = jest.fn();
  await render(<LicenseDetailScreen entry={entry} messages={EN} onBack={onBack} openUrl={openUrl} />);
  return { onBack, openUrl };
}

describe('LicenseDetailScreen (007)', () => {
  it('shows name, version, licence and the full selectable text', async () => {
    await renderDetail(MIT);
    expect(screen.getByTestId('license-detail-name').props.children).toBe('react-native');
    expect(screen.getByTestId('license-detail-version').props.children).toBe('Version 0.88.1');
    expect(screen.getByTestId('license-detail-licence').props.children).toBe('MIT');
    const text = screen.getByTestId('license-detail-text');
    expect(text.props.children).toBe('MIT License\n\nCopyright (c) Meta');
    expect(text.props.selectable).toBe(true);
  });

  it('the link opens the URL in the browser', async () => {
    const { openUrl } = await renderDetail(MIT);
    await fireEvent.press(screen.getByTestId('license-detail-link'));
    expect(openUrl).toHaveBeenCalledWith('https://reactnative.dev');
  });

  it('has no link when the entry has no URL', async () => {
    await renderDetail(NO_URL);
    expect(screen.queryByTestId('license-detail-link')).toBeNull();
  });

  it('license-back calls onBack (T115)', async () => {
    const { onBack } = await renderDetail(MIT);
    await fireEvent.press(screen.getByTestId('license-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('an unknown ID shows only the header', async () => {
    await renderDetail(undefined);
    expect(screen.getByTestId('license-back')).toBeTruthy();
    expect(screen.queryByTestId('license-detail-text')).toBeNull();
  });
});
