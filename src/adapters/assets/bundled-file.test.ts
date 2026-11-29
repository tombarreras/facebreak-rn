import { Asset } from 'expo-asset';

import { bundledFileUri } from './bundled-file';

jest.mock('expo-asset', () => ({ Asset: { fromModule: jest.fn() } }));
// eslint-disable-next-line @typescript-eslint/unbound-method -- a static jest.fn, called unbound by design
const mockFromModule = jest.mocked(Asset.fromModule);

interface FakeAsset {
  uri: string;
  localUri: string | null;
  downloaded: boolean;
  downloadAsync: jest.Mock;
}

function fakeAsset(init: Partial<FakeAsset>, downloadedTo: string): FakeAsset {
  const asset: FakeAsset = {
    uri: 'assets_x',
    localUri: null,
    downloaded: false,
    ...init,
    downloadAsync: jest.fn(() => {
      if (!asset.downloaded) {
        asset.localUri = downloadedTo;
        asset.downloaded = true;
      }
      return Promise.resolve(asset);
    }),
  };
  mockFromModule.mockReturnValue(asset as never);
  return asset;
}

describe('bundledFileUri', () => {
  it('copies a release-build image whose localUri is a bare resource name to a file URI', async () => {
    const asset = fakeAsset({ uri: 'fixtures_synthetic_gradient', localUri: 'fixtures_synthetic_gradient', downloaded: true }, 'file:///cache/a.png');
    await expect(bundledFileUri(7)).resolves.toBe('file:///cache/a.png');
    expect(asset.downloadAsync).toHaveBeenCalledTimes(1);
    expect(mockFromModule).toHaveBeenCalledWith(7);
  });

  it('downloads a release-build model (bare resource name, not yet downloaded) to a file URI', async () => {
    fakeAsset({ uri: 'assets_models_agemodel5' }, 'file:///cache/m.tflite');
    await expect(bundledFileUri(1)).resolves.toBe('file:///cache/m.tflite');
  });

  it('keeps an asset already downloaded to a scheme-qualified URI', async () => {
    const asset = fakeAsset({ uri: 'http://localhost:8081/a.png', localUri: 'file:///cache/b.png', downloaded: true }, 'file:///other');
    await expect(bundledFileUri(2)).resolves.toBe('file:///cache/b.png');
    expect(asset.localUri).toBe('file:///cache/b.png');
  });
});
