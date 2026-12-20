// The face box (FR-022, FR-008; research §8, A-9): a black shadow copy, offset like native's
// setShadowLayer(5, -5, 5), under the coloured rounded box. The radius and shadow offset are device
// pixels, as native; the line width is in points (007 FR-010, A-6), the same look on every density.
import type { Lens, Rect, Size } from '@facebreak/core';
import { frameRectToView, isMirrored } from '@facebreak/core';
import { PixelRatio, StyleSheet, View } from 'react-native';

export const BOX_RADIUS_PX = 10;
const SHADOW_OFFSET_PX = { x: -5, y: 5 };

export interface FaceBoxOverlayProps {
  /** Crop rectangle in frame pixels, or null. */
  readonly box: Rect | null;
  readonly frameSize: Size | null;
  readonly viewSize: Size | null;
  readonly lens: Lens | null;
  readonly color: string;
  /** Line width in points (007 FR-010). */
  readonly widthPt: number;
  /** 004: the still screen's ID (`still-face-box`); default `face-box`. */
  readonly testID?: string;
  /** 004: maps the box to view points; default 002's cover mapping of the camera preview. */
  readonly toView?: (box: Rect, frameSize: Size, viewSize: Size) => Rect | null;
}

export function FaceBoxOverlay({ box, frameSize, viewSize, lens, color, widthPt, testID = 'face-box', toView }: FaceBoxOverlayProps) {
  if (!box || !frameSize || !viewSize) return null;
  const rect = toView ? toView(box, frameSize, viewSize) : frameRectToView(box, frameSize, viewSize, { fit: 'cover', mirrored: isMirrored(lens) });
  if (!rect) return null;
  const ratio = PixelRatio.get();
  const position = { left: rect.left, top: rect.top, width: rect.right - rect.left, height: rect.bottom - rect.top };
  const border = { borderWidth: widthPt, borderRadius: BOX_RADIUS_PX / ratio };
  return (
    <View testID={testID} collapsable={false} pointerEvents="none" style={[styles.box, position]}>
      <View
        testID="face-box-shadow"
        style={[StyleSheet.absoluteFill, styles.shadow, border, { transform: [{ translateX: SHADOW_OFFSET_PX.x / ratio }, { translateY: SHADOW_OFFSET_PX.y / ratio }] }]}
      />
      <View testID="face-box-line" style={[StyleSheet.absoluteFill, border, { borderColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute' },
  shadow: { borderColor: 'rgba(0,0,0,0.6)' },
});
