import { describe, expect, it } from 'vitest';
import { removeBackground } from './backgroundRemoval';

const px = (...rgba: number[][]) => new Uint8ClampedArray(rgba.flat());

describe('背景除去', () => {
  it('白背景を透明化し、濃い色は残す', () => {
    const src = px([255, 255, 255, 255], [250, 252, 251, 255], [20, 20, 20, 255], [200, 30, 30, 255]);
    const dst = new Uint8ClampedArray(src.length);
    removeBackground(src, dst, { mode: 'white', threshold: 10, softness: 0 });
    expect(dst[3]).toBe(0);
    expect(dst[7]).toBe(0);
    expect(dst[11]).toBe(255);
    expect(dst[15]).toBe(255);
    // 色は変更しない
    expect([...dst.slice(8, 11)]).toEqual([20, 20, 20]);
  });

  it('黒背景を透明化する', () => {
    const src = px([0, 0, 0, 255], [10, 5, 8, 255], [255, 255, 255, 255]);
    const dst = new Uint8ClampedArray(src.length);
    removeBackground(src, dst, { mode: 'black', threshold: 10, softness: 0 });
    expect(dst[3]).toBe(0);
    expect(dst[7]).toBe(0);
    expect(dst[11]).toBe(255);
  });

  it('既存の透明部分（半透明含む）を維持する', () => {
    const src = px([20, 20, 20, 0], [20, 20, 20, 128]);
    const dst = new Uint8ClampedArray(src.length);
    removeBackground(src, dst, { mode: 'white', threshold: 10, softness: 0 });
    expect(dst[3]).toBe(0);
    expect(dst[7]).toBe(128);
  });

  it('しきい値 0 ではほぼ何も消さない／境界はなめらかに', () => {
    const src = px([254, 254, 254, 255], [255, 255, 255, 255]);
    const dst = new Uint8ClampedArray(src.length);
    removeBackground(src, dst, { mode: 'white', threshold: 0, softness: 0 });
    expect(dst[3]).toBe(255);
    expect(dst[7]).toBe(0);
    removeBackground(px([230, 230, 230, 255]), dst, { mode: 'white', threshold: 5, softness: 20 });
    expect(dst[3]).toBeGreaterThan(0);
    expect(dst[3]).toBeLessThan(255);
  });

  it('元データを変更しない（元画像へ復元できる）', () => {
    const src = px([255, 255, 255, 255]);
    const copy = new Uint8ClampedArray(src);
    removeBackground(src, new Uint8ClampedArray(4), { mode: 'white', threshold: 50, softness: 10 });
    expect(src).toEqual(copy);
  });
});
