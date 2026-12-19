// The share diagnostics (005 contracts/test-launch.md § Share diagnostics; tasks T018, T043).
import type { ShareTarget } from '@facebreak/core';
import { act, render, screen } from '@testing-library/react-native';

import { SHARE_FILES } from '../adapters/share/share-files';
import { FAKE_CACHE_ROOT, fakeFs } from '../adapters/still/fake-file-system';
import { InteractionCounter } from '../ui/app-services';
import { createShareServices } from '../ui/share/share-services';
import { createShareTestSetup } from './recording-share-target';
import { SHARE_FILES_POLL_MS, ShareTestDiagnostics } from './share-test-diagnostics';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../adapters/still/fake-file-system')>('../adapters/still/fake-file-system').fakeExpoFileSystem());

const system: ShareTarget = { share: () => Promise.resolve('completed') };
const text = (id: string) => screen.getByTestId(id).props.children as string;

describe('ShareTestDiagnostics', () => {
  beforeEach(() => {
    fakeFs.reset();
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('shows every diagnostic, starting empty', async () => {
    const services = createShareServices(createShareTestSetup(['complete'], system), new InteractionCounter());
    await render(<ShareTestDiagnostics services={services} />);
    expect(text('share-count')).toBe('0');
    expect(text('share-attachments')).toBe('images=0 texts=0');
    expect(text('share-outcome')).toBe('none');
    expect(text('share-files')).toBe('0');
    expect(text('share-frame-match')).toBe('n/a');
    expect(text('share-interactions')).toBe('0');
    expect(text('share-last-ms')).toBe('-');
  });

  it('follows the recorder, the interaction count and the share folder', async () => {
    let t = 0;
    const interactions = new InteractionCounter();
    const services = createShareServices(createShareTestSetup(['complete'], system, { now: () => t }), interactions);
    await render(<ShareTestDiagnostics services={services} />);
    const uri = SHARE_FILES.pathFor(1);
    await act(async () => {
      interactions.nonClassifierInteraction();
      services.environment.noteTap?.(null);
      fakeFs.files.set(uri, new Uint8Array([1]));
      t = 120;
      await services.environment.target.share({ fileUri: uri, mimeType: 'image/jpeg', chooserTitle: 'Send to…' });
    });
    expect(text('share-count')).toBe('1');
    expect(text('share-attachments')).toBe('images=1 texts=0');
    expect(text('share-outcome')).toBe('completed');
    expect(text('share-interactions')).toBe('1');
    expect(text('share-last-ms')).toBe('120');
    expect(text('share-files')).toBe('1');
    expect(uri.startsWith(FAKE_CACHE_ROOT)).toBe(true);
    fakeFs.files.delete(uri);
    await act(() => {
      jest.advanceTimersByTime(SHARE_FILES_POLL_MS);
    });
    expect(text('share-files')).toBe('0');
  });
});
