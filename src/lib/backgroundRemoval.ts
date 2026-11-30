/**
 * 簡易背景除去（端末内処理・AI不使用）。
 * 白背景 / 黒背景に近い色を透明化する。元画像の透明度（既存の透明部分）は維持する。
 */
export type BgMode = 'white' | 'black';

export interface BgRemovalOptions {
  mode: BgMode;
  /** 0〜100。大きいほど広い範囲の色を透明にする */
  threshold: number;
  /** 0〜100。境界をなめらかにする幅 */
  softness: number;
}

export const DEFAULT_BG_OPTIONS: BgRemovalOptions = { mode: 'white', threshold: 20, softness: 10 };

/**
 * src (RGBA) を処理して dst に書き込む。src と dst は同じ長さ。src は変更しない。
 */
export function removeBackground(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  opts: BgRemovalOptions,
): void {
  const tol = (Math.min(100, Math.max(0, opts.threshold)) / 100) * 255;
  const soft = (Math.min(100, Math.max(0, opts.softness)) / 100) * 128;
  const white = opts.mode === 'white';
  for (let i = 0; i < src.length; i += 4) {
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];
    const a = src[i + 3];
    dst[i] = r;
    dst[i + 1] = g;
    dst[i + 2] = b;
    // 背景色からの距離：白なら (255 - 最小チャンネル)、黒なら最大チャンネル
    const d = white ? 255 - Math.min(r, g, b) : Math.max(r, g, b);
    let keep: number;
    if (d <= tol) keep = 0;
    else if (soft > 0 && d < tol + soft) keep = (d - tol) / soft;
    else keep = 1;
    dst[i + 3] = Math.round(a * keep);
  }
}
