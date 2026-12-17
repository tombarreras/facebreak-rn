import { loadBundledModel } from './bundled-models';
import type { BundledModelDeps } from './bundled-models';

jest.mock('react-native-fast-tflite', () => ({ loadTensorflowModel: jest.fn() }));
jest.mock('expo-file-system', () => ({ File: jest.fn() }));
jest.mock('expo-asset', () => ({ Asset: { fromModule: jest.fn() } }));
jest.mock('@facebreak/core', () => ({ ...jest.requireActual<object>('@facebreak/core'), extractLabels: jest.fn(() => ['a', 'b']) }));

function deps(partial: Partial<BundledModelDeps> = {}): BundledModelDeps {
  return {
    assets: () => Promise.resolve({ AgeModel5: 7 }),
    fileUri: (id) => Promise.resolve(`file:///model-${id}.tflite`),
    readBytes: () => Promise.resolve(new Uint8Array([1])),
    load: jest.fn((name: string, labels: readonly string[]) => Promise.resolve({ name, labels, run: () => Promise.resolve({}) })),
    ...partial,
  };
}

describe('loadBundledModel', () => {
  it('loads the bundled file with the labels from its metadata', async () => {
    const d = deps();
    const runner = await loadBundledModel('AgeModel5', d);
    expect(runner.labels).toEqual(['a', 'b']);
    expect(d.load).toHaveBeenCalledWith('AgeModel5', ['a', 'b'], { url: 'file:///model-7.tflite' });
  });

  it('rejects when the model is not bundled', async () => {
    await expect(loadBundledModel('JawModel5', deps())).rejects.toThrow(/not bundled/);
  });
});
