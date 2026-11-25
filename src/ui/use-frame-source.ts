// Subscribes a component to a FrameSource: counts frames and reports the first error.
// A component that switches sources should be remounted (for example with `key={source.id}`).
import type { FrameSource, FrameSourceError } from '@facebreak/core';
import { isFrameSourceError } from '@facebreak/core';
import { useEffect, useState } from 'react';

export interface FrameSourceView {
  readonly frameCount: number;
  readonly error: FrameSourceError | undefined;
}

export function useFrameSource(source: FrameSource): FrameSourceView {
  const [frameCount, setFrameCount] = useState(0);
  const [error, setError] = useState<FrameSourceError | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = source.subscribe(() => setFrameCount((n) => n + 1));
    const offError = source.onError((e) => setError(e));
    source.start().catch((e: unknown) => {
      setError(
        isFrameSourceError(e) ? e : { code: 'camera-unavailable', message: e instanceof Error ? e.message : String(e) },
      );
    });
    return () => {
      unsubscribe();
      offError();
      void source.stop();
    };
  }, [source]);

  return { frameCount, error };
}
