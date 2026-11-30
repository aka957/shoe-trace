import { describe, expect, it } from 'vitest';
import { contentBox, fitWithin } from './layout';

describe('layout', () => {
  it('contain：縦横比を維持して全体を表示', () => {
    const b = contentBox({ width: 400, height: 800 }, { width: 1920, height: 1080 }, 'contain');
    expect(b.width).toBeCloseTo(400);
    expect(b.height).toBeCloseTo(225);
    expect(b.top).toBeCloseTo((800 - 225) / 2);
    expect(b.width / b.height).toBeCloseTo(1920 / 1080);
  });

  it('cover：縦横比を維持して画面を覆う（引き伸ばさない）', () => {
    const b = contentBox({ width: 400, height: 800 }, { width: 1080, height: 1920 }, 'cover');
    expect(b.width / b.height).toBeCloseTo(1080 / 1920);
    expect(b.width).toBeGreaterThanOrEqual(400);
    expect(b.height).toBeGreaterThanOrEqual(800 - 1e-9);
  });

  it('映像がない場合はステージ全体', () => {
    expect(contentBox({ width: 300, height: 500 }, null, 'cover')).toEqual({ left: 0, top: 0, width: 300, height: 500 });
  });

  it('大きな画像は長辺 2048 に縮小、小さい画像は拡大しない', () => {
    expect(fitWithin(4032, 3024, 2048)).toEqual({ width: 2048, height: 1536 });
    expect(fitWithin(800, 600, 2048)).toEqual({ width: 800, height: 600 });
  });
});
