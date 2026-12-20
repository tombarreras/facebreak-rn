// The face box (002 task T026; FR-022, FR-008).
import { frameRectToView } from '@facebreak/core';
import { render, screen } from '@testing-library/react-native';
import { PixelRatio, StyleSheet } from 'react-native';

import { BOX_RADIUS_PX, FaceBoxOverlay } from './FaceBoxOverlay';

const frame = { width: 100, height: 80 };
const view = { width: 200, height: 160 };
const box = { left: 10, top: 10, right: 40, bottom: 50 };

describe('FaceBoxOverlay', () => {
  it('draws nothing without a box or sizes', async () => {
    await render(<FaceBoxOverlay box={null} frameSize={frame} viewSize={view} lens="front" color="#00FF00" widthPt={6} />);
    expect(screen.queryByTestId('face-box')).toBeNull();
    await render(<FaceBoxOverlay box={box} frameSize={frame} viewSize={null} lens="front" color="#00FF00" widthPt={6} />);
    expect(screen.queryByTestId('face-box')).toBeNull();
  });

  it.each([
    ['front', true],
    ['back', false],
  ] as const)('places the box in view coordinates on the %s lens (mirrored: %s)', async (lens, mirrored) => {
    await render(<FaceBoxOverlay box={box} frameSize={frame} viewSize={view} lens={lens} color="#00FF00" widthPt={6} />);
    const r = frameRectToView(box, frame, view, { fit: 'cover', mirrored });
    if (!r) throw new Error('expected a visible rectangle');
    expect(StyleSheet.flatten(screen.getByTestId('face-box').props.style as object)).toMatchObject({
      position: 'absolute',
      left: r.left,
      top: r.top,
      width: r.right - r.left,
      height: r.bottom - r.top,
    });
  });

  // 007 FR-010, A-6 (spec change): the width is in points, drawn as given; the radius stays device px.
  it('uses the colour and the width in points, with a black shadow copy under it', async () => {
    await render(<FaceBoxOverlay box={box} frameSize={frame} viewSize={view} lens="back" color="#FF0000" widthPt={6} />);
    const ratio = PixelRatio.get();
    const line = StyleSheet.flatten(screen.getByTestId('face-box-line').props.style as object);
    expect(line).toMatchObject({ borderColor: '#FF0000', borderWidth: 6, borderRadius: BOX_RADIUS_PX / ratio });
    const shadow = StyleSheet.flatten(screen.getByTestId('face-box-shadow').props.style as object) as { borderColor: string };
    expect(shadow.borderColor).toBe('rgba(0,0,0,0.6)');
    expect(screen.getByTestId('face-box').props.collapsable).toBe(false);
  });
});
