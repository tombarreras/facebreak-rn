// The still image with zoom and pan (004 contracts/still-screen.md § Layout, § Gestures; research
// §5; FR-014 to FR-016). The image is laid out at its fit-centred size and moved on the UI thread by
// translate + scale about its centre; one `gesture-ended` with the final viewport is reported when the
// last finger lifts. Decisions (clamping, when to classify) stay in the core reducer.
import type { Size, StillImage, Viewport } from '@facebreak/core';
import { fitScale } from '@facebreak/core';
import { useEffect, useMemo } from 'react';
import { Image, StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { pinchStepWorklet } from './pinch-worklet';

export interface StillImageViewProps {
  readonly image: StillImage;
  readonly viewSize: Size;
  /** The store's viewport: shared values are reset from it (new image, presets, relayout). */
  readonly viewport: Viewport;
  readonly onGestureStart: () => void;
  readonly onGestureEnd: (viewport: Viewport) => void;
}

/** The fit-centred layout of the image in the view (pt), before the viewport transform. */
export function fitLayout(image: Size, view: Size): { left: number; top: number; width: number; height: number } {
  const scale = fitScale(image, view);
  const width = image.width * scale;
  const height = image.height * scale;
  return { left: (view.width - width) / 2, top: (view.height - height) / 2, width, height };
}

export function StillImageView({ image, viewSize, viewport, onGestureStart, onGestureEnd }: StillImageViewProps) {
  const zoom = useSharedValue(viewport.zoom);
  const panX = useSharedValue(viewport.panX);
  const panY = useSharedValue(viewport.panY);
  /** Gestures begun and not yet finalized (pinch and pan run together). */
  const active = useSharedValue(0);
  const previousScale = useSharedValue(1);

  useEffect(() => {
    zoom.set(viewport.zoom);
    panX.set(viewport.panX);
    panY.set(viewport.panY);
  }, [viewport, zoom, panX, panY]);

  const gesture = useMemo(() => {
    const begin = () => {
      'worklet';
      active.set(active.get() + 1);
      if (active.get() === 1) runOnJS(onGestureStart)();
    };
    const finalize = () => {
      'worklet';
      active.set(Math.max(0, active.get() - 1));
      if (active.get() === 0) runOnJS(onGestureEnd)({ zoom: zoom.get(), panX: panX.get(), panY: panY.get() });
    };
    const pinch = Gesture.Pinch()
      .withTestId('still-pinch')
      .onBegin(() => {
        'worklet';
        previousScale.set(1);
        begin();
      })
      .onUpdate((e) => {
        'worklet';
        const previous = previousScale.get();
        const ratio = previous > 0 ? e.scale / previous : 1;
        previousScale.set(e.scale);
        zoom.set(pinchStepWorklet(zoom.get(), ratio));
      })
      .onFinalize(finalize);
    const pan = Gesture.Pan()
      .withTestId('still-pan')
      .minPointers(1)
      .maxPointers(2)
      .onBegin(begin)
      .onChange((e) => {
        'worklet';
        panX.set(panX.get() + e.changeX);
        panY.set(panY.get() + e.changeY);
      })
      .onFinalize(finalize);
    return Gesture.Simultaneous(pinch, pan);
  }, [active, previousScale, zoom, panX, panY, onGestureStart, onGestureEnd]);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: panX.get() }, { translateY: panY.get() }, { scale: zoom.get() }],
  }));
  const layout = fitLayout(image, viewSize);

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View testID="still-gesture-area" style={StyleSheet.absoluteFill} collapsable={false}>
        <Animated.View style={[styles.image, layout, animated]} pointerEvents="none">
          <Image testID="still-image" source={{ uri: image.path }} resizeMode="stretch" accessible={false} style={StyleSheet.absoluteFill} />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  image: { position: 'absolute' },
});
