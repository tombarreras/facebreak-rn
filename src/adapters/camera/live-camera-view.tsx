// The camera preview and frame output (002 research §3, §8). VisionCamera 5 draws the preview
// natively (mirrored for the front lens by its 'auto' mirror mode); the frame output converts each
// frame on the frame thread to an upright, unmirrored RGBA image whose longest side is 480 and hands
// the copy to CameraFrameSource. Covered through the FrameSource interface in Jest and by the manual
// reference-device check (A-17): a real camera never runs in automation (Principle V).
import type { Lens } from '@facebreak/core';
import { useCallback, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import type { Frame } from 'react-native-vision-camera';
import { Camera, useCameraDevice, useFrameOutput } from 'react-native-vision-camera';
import { createSynchronizable, scheduleOnRN } from 'react-native-worklets';

import type { CameraFrameSource, RgbaPixels } from './camera-frame-source';
import { cameraFrameToRgba, nextCameraFrameDue } from './camera-frame-source';

export interface LiveCameraViewProps {
  readonly source: CameraFrameSource;
  readonly lens: Lens;
  readonly active: boolean;
  readonly onError: (message: string) => void;
}

export function LiveCameraView({ source, lens, active, onError }: LiveCameraViewProps) {
  const device = useCameraDevice(lens) ?? undefined;
  const intervalMs = 1000 / source.fps;
  const maxSize = source.maxSize;
  const front = lens === 'front';
  // The only frame-rate gate (A-41): pushRgba does not throttle again on the JS thread.
  const dueMs = useMemo(() => createSynchronizable(0), []);
  const push = useCallback(
    (width: number, height: number, data: Uint8Array, capturedAtMs: number) => source.pushRgba({ width, height, data }, capturedAtMs),
    [source],
  );

  const onFrame = useCallback(
    (frame: Frame) => {
      'worklet';
      try {
        const now = Date.now();
        const due = nextCameraFrameDue(dueMs.getDirty(), now, intervalMs);
        if (due < 0) return;
        dueMs.setBlocking(due);
        // The front preview is mirrored; with physical rotation the buffer is mirrored too
        // (isMirrored false). Un-mirror it so the pipeline always sees the real image (FR-008).
        const pixels: RgbaPixels = cameraFrameToRgba(frame, maxSize, front && !frame.isMirrored);
        scheduleOnRN(push, pixels.width, pixels.height, pixels.data, now);
      } finally {
        frame.dispose();
      }
    },
    [dueMs, front, intervalMs, maxSize, push],
  );

  const frameOutput = useFrameOutput({
    pixelFormat: 'rgb',
    targetResolution: { width: 640, height: 480 },
    enablePhysicalBufferRotation: true,
    enablePreviewSizedOutputBuffers: true,
    onFrame,
  });

  if (!device) return null;
  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={active}
      outputs={[frameOutput]}
      resizeMode="cover"
      mirrorMode="auto"
      onError={(error) => onError(error.message)}
    />
  );
}
