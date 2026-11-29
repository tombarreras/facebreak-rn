import { loadTensorflowModel } from 'react-native-fast-tflite';

import { loadModelRunner, ModelRunnerError, OUTPUT_SCALE } from './tflite-runner';

jest.mock('react-native-fast-tflite', () => ({ loadTensorflowModel: jest.fn() }));
jest.mock('../assets/bundled-file', () => ({ bundledFileUri: (id: number) => Promise.resolve(`file:///cache/model-${id}.tflite`) }));
const mockLoad = jest.mocked(loadTensorflowModel);

function fakeModel(outputShape: number[], outputValues: number[], dataType = 'uint8') {
  const run = jest.fn((inputs: ArrayBuffer[]) => {
    void inputs;
    return Promise.resolve([Uint8Array.from(outputValues).buffer]);
  });
  return {
    run,
    model: {
      delegates: [],
      inputs: [{ name: 'input', dataType: 'uint8', shape: [1, 224, 224, 3] }],
      outputs: [{ name: 'output', dataType, shape: outputShape }],
      run,
      runSync: jest.fn(),
    },
  };
}

describe('tflite-runner', () => {
  beforeEach(() => mockLoad.mockReset());

  it('loads a bundled asset from its file URI on the CPU with no delegate', async () => {
    const { model } = fakeModel([1, 2], [0, 0]);
    mockLoad.mockResolvedValue(model as never);
    await loadModelRunner('GenderModel2', ['Female', 'Male'], 42);
    expect(mockLoad).toHaveBeenCalledWith({ url: 'file:///cache/model-42.tflite' }, []);
  });

  it('passes a { url } source through unchanged', async () => {
    mockLoad.mockResolvedValue(fakeModel([1, 2], [0, 0]).model as never);
    await loadModelRunner('X', ['a', 'b'], { url: 'file:///x.tflite' });
    expect(mockLoad).toHaveBeenCalledWith({ url: 'file:///x.tflite' }, []);
  });

  it('runs a uint8 input and maps the dequantized output to labels in label order', async () => {
    const { model, run } = fakeModel([1, 3], [0, 128, 255]);
    mockLoad.mockResolvedValue(model as never);
    const runner = await loadModelRunner('X', ['a', 'b', 'c'], 1);
    const input = new Uint8Array(224 * 224 * 3).fill(7);
    const scores = await runner.run(input);
    expect(Object.keys(scores)).toEqual(['a', 'b', 'c']);
    expect(scores).toEqual({ a: 0, b: 128 * OUTPUT_SCALE, c: 255 * OUTPUT_SCALE });
    expect(scores.c).toBeLessThanOrEqual(1);
    const sent = run.mock.calls[0]?.[0][0];
    expect(new Uint8Array(sent ?? new ArrayBuffer(0)).length).toBe(224 * 224 * 3);
  });

  it('fails clearly when the output size differs from the label count', async () => {
    mockLoad.mockResolvedValue(fakeModel([1, 4], [0, 0, 0, 0]).model as never);
    await expect(loadModelRunner('JawModel5', ['a', 'b', 'c'], 1)).rejects.toThrow(ModelRunnerError);
    mockLoad.mockResolvedValue(fakeModel([1, 4], [0, 0, 0, 0]).model as never);
    await expect(loadModelRunner('JawModel5', ['a', 'b', 'c'], 1)).rejects.toThrow(/4 values but there are 3 labels/);
  });

  it('rejects a model whose output is not uint8', async () => {
    mockLoad.mockResolvedValue(fakeModel([1, 2], [0, 0], 'float32').model as never);
    await expect(loadModelRunner('X', ['a', 'b'], 1)).rejects.toThrow(/expected a uint8 output/);
  });
});
