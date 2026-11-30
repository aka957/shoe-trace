import type { Box } from './gestures';

export type FitMode = 'cover' | 'contain';

/**
 * ステージ（表示領域）内で、縦横比を保ったまま映像が表示される矩形を求める。
 * video 要素の object-fit と同じ計算。映像を引き伸ばさない。
 */
export function contentBox(
  stage: { width: number; height: number },
  media: { width: number; height: number } | null,
  fit: FitMode,
): Box {
  if (!media || media.width <= 0 || media.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { left: 0, top: 0, width: stage.width, height: stage.height };
  }
  const s =
    fit === 'cover'
      ? Math.max(stage.width / media.width, stage.height / media.height)
      : Math.min(stage.width / media.width, stage.height / media.height);
  const width = media.width * s;
  const height = media.height * s;
  return { left: (stage.width - width) / 2, top: (stage.height - height) / 2, width, height };
}

/** 長辺が maxSide を超えないように縮小したサイズ（拡大はしない） */
export function fitWithin(w: number, h: number, maxSide: number): { width: number; height: number } {
  const long = Math.max(w, h);
  if (long <= maxSide) return { width: Math.round(w), height: Math.round(h) };
  const s = maxSide / long;
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}
