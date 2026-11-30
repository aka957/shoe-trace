import { describe, expect, it } from 'vitest';
import { dragTransform, pinchTransform, screenDeltaToLocal } from './gestures';
import { DEFAULT_TRANSFORM } from './transform';

const box = { left: 0, top: 0, width: 400, height: 400 };

describe('gestures', () => {
  it('1本指ドラッグで移動', () => {
    const t = dragTransform(DEFAULT_TRANSFORM, { x: 100, y: 100 }, { x: 140, y: 80 }, box);
    expect(t.x * 400).toBeCloseTo(40);
    expect(t.y * 400).toBeCloseTo(-20);
  });

  it('ピンチアウトで2倍に拡大（中心で操作した場合位置は不変）', () => {
    const t = pinchTransform(
      DEFAULT_TRANSFORM,
      [{ x: 150, y: 200 }, { x: 250, y: 200 }],
      [{ x: 100, y: 200 }, { x: 300, y: 200 }],
      box,
    );
    expect(t.scale).toBeCloseTo(DEFAULT_TRANSFORM.scale * 2);
    expect(t.x).toBeCloseTo(0);
    expect(t.y).toBeCloseTo(0);
    expect(t.rotation).toBeCloseTo(0);
  });

  it('2本指で90度回転', () => {
    const t = pinchTransform(
      DEFAULT_TRANSFORM,
      [{ x: 150, y: 200 }, { x: 250, y: 200 }],
      [{ x: 200, y: 150 }, { x: 200, y: 250 }],
      box,
    );
    expect(t.rotation).toBeCloseTo(90);
    expect(t.scale).toBeCloseTo(DEFAULT_TRANSFORM.scale);
  });

  it('中心から離れた位置でのピンチは指の中点を基準に拡大する', () => {
    // 画像中心 (200,200)。中点 (300,200) を基準に 2倍 → 中心は (100,200)
    const t = pinchTransform(
      DEFAULT_TRANSFORM,
      [{ x: 290, y: 200 }, { x: 310, y: 200 }],
      [{ x: 280, y: 200 }, { x: 320, y: 200 }],
      box,
    );
    expect(t.x * 400).toBeCloseTo(-100);
  });

  it('拡大を無効にしたピンチでは回転のみ', () => {
    const t = pinchTransform(
      DEFAULT_TRANSFORM,
      [{ x: 150, y: 200 }, { x: 250, y: 200 }],
      [{ x: 100, y: 200 }, { x: 300, y: 200 }],
      box,
      { allowScale: false, allowRotate: true },
    );
    expect(t.scale).toBe(DEFAULT_TRANSFORM.scale);
  });

  it('画面の移動量を回転・反転を考慮したローカル座標に変換', () => {
    const size = { width: 100, height: 100 };
    const a = screenDeltaToLocal(10, 0, { rotation: 90, flipX: false, flipY: false }, size);
    expect(a.x).toBeCloseTo(0);
    expect(a.y).toBeCloseTo(-0.1);
    const b = screenDeltaToLocal(10, 0, { rotation: 0, flipX: true, flipY: false }, size);
    expect(b.x).toBeCloseTo(-0.1);
  });
});
