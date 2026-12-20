// TFLite adapter (research §5.6): runs a bundled uint8 model with react-native-fast-tflite on the
// CPU with no delegate, and maps the output to { label: score } in label order.
import type { ModelSource, TensorflowModel } from 'react-native-fast-tflite';
import { loadTensorflowModel } from 'react-native-fast-tflite';

import { bundledFileUri } from '../assets/bundled-file';

/**
 * Output dequantization. react-native-fast-tflite does not expose tensor quantization parameters,
 * so the uint8 softmax outputs of the shipped models are read with the standard TFLite uint8
 * softmax quantization, scale 1/256 and zero point 0 (research A-36).
 */
export const OUTPUT_SCALE = 1 / 256;
export const OUTPUT_ZERO_POINT = 0;

export interface ModelRunner {
  readonly name: string;
  readonly labels: readonly string[];
  /** Runs one [1, 224, 224, 3] uint8 input and returns every label's score (0-1), in label order. */
  run(input: Uint8Array): Promise<Record<string, number>>;
}

export class ModelRunnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelRunnerError';
  }
}

function elementCount(shape: readonly number[]): number {
  return shape.reduce((a, b) => a * Math.max(1, b), 1);
}

export function wrapModel(name: string, labels: readonly string[], model: TensorflowModel): ModelRunner {
  const output = model.outputs[0];
  if (!output) throw new ModelRunnerError(`${name}: the model has no output tensor`);
  if (output.dataType !== 'uint8') throw new ModelRunnerError(`${name}: expected a uint8 output, got ${output.dataType}`);
  const count = elementCount(output.shape);
  if (count !== labels.length) {
    throw new ModelRunnerError(`${name}: the output has ${count} values but there are ${labels.length} labels`);
  }
  // A TFLite interpreter is not thread-safe, and model.run() invokes it on a native worker thread:
  // two overlapping calls (the live and still screens share one model) crash the process in
  // TfLiteInterpreterInvoke. Runs on one model are therefore chained, one at a time.
  let last: Promise<unknown> = Promise.resolve();
  const invoke = (buffer: ArrayBuffer): Promise<ArrayBuffer[]> => {
    const next = last.then(() => model.run([buffer]));
    last = next.catch(() => undefined);
    return next;
  };
  return {
    name,
    labels,
    run: async (input) => {
      const buffer = input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength) as ArrayBuffer;
      const [raw] = await invoke(buffer);
      if (!raw) throw new ModelRunnerError(`${name}: the model returned no output`);
      const values = new Uint8Array(raw);
      if (values.length !== labels.length) {
        throw new ModelRunnerError(`${name}: the output has ${values.length} values but there are ${labels.length} labels`);
      }
      const scores: Record<string, number> = {};
      labels.forEach((label, i) => {
        scores[label] = ((values[i] ?? 0) - OUTPUT_ZERO_POINT) * OUTPUT_SCALE;
      });
      return scores;
    },
  };
}

/**
 * Loads a bundled model on the CPU (no delegates, research §5.6). A `require()`d model is first
 * resolved to a file URI: in release builds it is a bare resource name the loader cannot open.
 */
export async function loadModelRunner(name: string, labels: readonly string[], source: ModelSource): Promise<ModelRunner> {
  const resolved = typeof source === 'number' ? { url: await bundledFileUri(source) } : source;
  const model = await loadTensorflowModel(resolved, []);
  return wrapModel(name, labels, model);
}
