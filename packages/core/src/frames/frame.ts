// Frame validation (data-model.md, Frame).
import type { Frame } from './frame-source.ts';

/**
 * Returns the rule violations of `frame`; empty when valid. `previous` is the frame the same
 * source emitted before this one, or undefined for the first frame.
 */
export function validateFrame(frame: Frame, previous?: Frame): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(frame.width) || frame.width <= 0) problems.push(`width must be an integer > 0 (got ${frame.width})`);
  if (!Number.isInteger(frame.height) || frame.height <= 0) {
    problems.push(`height must be an integer > 0 (got ${frame.height})`);
  }
  if (!(frame.data instanceof Uint8Array)) {
    problems.push('data must be a Uint8Array');
  } else if (frame.data.length !== frame.width * frame.height * 4) {
    problems.push(`data.length must be width*height*4 = ${frame.width * frame.height * 4} (got ${frame.data.length})`);
  }
  if (typeof frame.sourceId !== 'string' || frame.sourceId === '') problems.push('sourceId must be a non-empty string');
  if (!Number.isFinite(frame.timestampMs)) problems.push('timestampMs must be a finite number');

  const expectedSequence = previous ? previous.sequence + 1 : 0;
  if (frame.sequence !== expectedSequence) {
    problems.push(`sequence must be ${expectedSequence} (got ${frame.sequence})`);
  }
  if (previous && frame.timestampMs < previous.timestampMs) {
    problems.push(`timestampMs went backwards (${previous.timestampMs} -> ${frame.timestampMs})`);
  }
  if (previous && frame.sourceId !== previous.sourceId) {
    problems.push(`sourceId changed (${previous.sourceId} -> ${frame.sourceId})`);
  }
  return problems;
}

/** Validates the frames one source emitted, in order. */
export function validateFrameSequence(frames: readonly Frame[]): string[] {
  return frames.flatMap((frame, index) =>
    validateFrame(frame, index > 0 ? frames[index - 1] : undefined).map((p) => `frame ${index}: ${p}`),
  );
}
