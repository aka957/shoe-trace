import { describe, expect, it } from 'vitest';
import { applyHomography, computeHomography, cornerPoints, isConvexQuad, keystoneMatrix3d } from './homography';
import { ZERO_CORNERS } from './transform';

describe('homography（4点台形補正）', () => {
  const src = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
    { x: 0, y: 50 },
  ];

  it('4隅が指定した点に写る', () => {
    const dst = [
      { x: 10, y: 5 },
      { x: 90, y: 0 },
      { x: 110, y: 60 },
      { x: -5, y: 45 },
    ];
    const H = computeHomography(src, dst)!;
    src.forEach((p, i) => {
      const q = applyHomography(H, p);
      expect(q.x).toBeCloseTo(dst[i].x, 6);
      expect(q.y).toBeCloseTo(dst[i].y, 6);
    });
  });

  it('補正なしは単位行列', () => {
    expect(keystoneMatrix3d(ZERO_CORNERS, 100, 50)).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)');
  });

  it('凸判定：自己交差する形は拒否', () => {
    expect(isConvexQuad(cornerPoints(ZERO_CORNERS, 100, 50))).toBe(true);
    const crossed = { ...ZERO_CORNERS, tl: { x: 1.5, y: 0 } };
    expect(isConvexQuad(cornerPoints(crossed, 100, 50))).toBe(false);
    expect(keystoneMatrix3d(crossed, 100, 50)).toBeNull();
  });

  it('サイズ 0 では null', () => {
    expect(keystoneMatrix3d(ZERO_CORNERS, 0, 10)).toBeNull();
  });
});
