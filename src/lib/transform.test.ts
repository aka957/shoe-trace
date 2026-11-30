import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TRANSFORM,
  MAX_SCALE,
  MIN_SCALE,
  displaySize,
  hasKeystone,
  normalizeAngle,
  nudge,
  resetPosition,
  resetRotation,
  resetShape,
  resetSize,
  setRotation,
  setScale,
  setStretch,
} from './transform';

describe('transform', () => {
  it('角度を -180〜180 に正規化する', () => {
    expect(normalizeAngle(0)).toBe(0);
    expect(normalizeAngle(190)).toBe(-170);
    expect(normalizeAngle(-190)).toBe(170);
    expect(normalizeAngle(360)).toBe(0);
    expect(normalizeAngle(180)).toBe(180);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(450)).toBe(90);
  });

  it('90度ボタンを4回押すと元に戻る', () => {
    let t = DEFAULT_TRANSFORM;
    for (let i = 0; i < 4; i++) t = setRotation(t, t.rotation + 90);
    expect(t.rotation).toBe(0);
  });

  it('サイズは範囲内に制限される', () => {
    expect(setScale(DEFAULT_TRANSFORM, 100).scale).toBe(MAX_SCALE);
    expect(setScale(DEFAULT_TRANSFORM, 0).scale).toBe(MIN_SCALE);
  });

  it('1px 単位の移動が正規化座標に変換される', () => {
    const box = { width: 400, height: 800 };
    const t = nudge(DEFAULT_TRANSFORM, 1, -1, box);
    expect(t.x * box.width).toBeCloseTo(1);
    expect(t.y * box.height).toBeCloseTo(-1);
  });

  it('枠サイズが変わっても映像上の位置は維持される（全画面切替でずれない）', () => {
    const t = nudge(DEFAULT_TRANSFORM, 40, 20, { width: 400, height: 300 });
    // 400x300 の枠で中心から (40,20) → 800x600 の枠では (80,40)
    expect(t.x * 800).toBeCloseTo(80);
    expect(t.y * 600).toBeCloseTo(40);
  });

  it('各種リセット', () => {
    const t = {
      ...DEFAULT_TRANSFORM,
      x: 0.3,
      y: -0.2,
      scale: 2,
      rotation: 45,
      stretchX: 1.5,
      stretchY: 0.5,
      corners: { ...DEFAULT_TRANSFORM.corners, tl: { x: 0.1, y: 0.1 } },
    };
    expect(resetPosition(t)).toMatchObject({ x: 0, y: 0, rotation: 45 });
    expect(resetRotation(t)).toMatchObject({ rotation: 0, x: 0.3 });
    expect(resetSize(t)).toMatchObject({ scale: DEFAULT_TRANSFORM.scale, stretchX: 1, stretchY: 1 });
    const s = resetShape(t);
    expect(s.stretchX).toBe(1);
    expect(hasKeystone(s.corners)).toBe(false);
    expect(hasKeystone(t.corners)).toBe(true);
  });

  it('横方向のみ・縦方向のみの伸縮', () => {
    const t = setStretch(setStretch(DEFAULT_TRANSFORM, 'x', 2), 'y', 0.5);
    const size = displaySize({ ...t, scale: 0.5 }, { width: 400, height: 300 }, { width: 100, height: 50 });
    expect(size.width).toBeCloseTo(400);
    expect(size.height).toBeCloseTo(50);
    expect(setStretch(DEFAULT_TRANSFORM, 'x', 99).stretchX).toBe(5);
  });

  it('表示サイズは画像の縦横比を維持する', () => {
    const size = displaySize(DEFAULT_TRANSFORM, { width: 1000, height: 500 }, { width: 200, height: 100 });
    expect(size.width / size.height).toBeCloseTo(2);
  });
});
