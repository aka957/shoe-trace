/**
 * デザイン画像の配置状態。
 *
 * 座標系は「映像コンテンツ枠」（カメラ映像が実際に表示されている矩形）に対する正規化座標。
 * - x, y: 枠中心からのオフセット（枠の幅・高さに対する割合）
 * - scale: 画像の表示幅（枠の幅に対する割合）
 * こうすることで、全画面切り替えや画面回転で表示サイズが変わっても、
 * 映像上のデザインの位置・大きさがずれない。
 */
export interface Point {
  x: number;
  y: number;
}

export interface Corners {
  tl: Point;
  tr: Point;
  br: Point;
  bl: Point;
}

export interface DesignTransform {
  x: number;
  y: number;
  scale: number;
  /** 度数法。時計回りが正 */
  rotation: number;
  /** 横方向のみの伸縮（1 = 等倍） */
  stretchX: number;
  /** 縦方向のみの伸縮（1 = 等倍） */
  stretchY: number;
  flipX: boolean;
  flipY: boolean;
  /**
   * 台形補正：4隅のずれ量（画像表示サイズに対する割合）。
   * すべて 0 なら補正なし。
   */
  corners: Corners;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 8;
export const MIN_STRETCH = 0.2;
export const MAX_STRETCH = 5;
export const DEFAULT_SCALE = 0.6;

export const ZERO_CORNERS: Corners = {
  tl: { x: 0, y: 0 },
  tr: { x: 0, y: 0 },
  br: { x: 0, y: 0 },
  bl: { x: 0, y: 0 },
};

export const DEFAULT_TRANSFORM: DesignTransform = {
  x: 0,
  y: 0,
  scale: DEFAULT_SCALE,
  rotation: 0,
  stretchX: 1,
  stretchY: 1,
  flipX: false,
  flipY: false,
  corners: ZERO_CORNERS,
};

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** 角度を -180 < deg <= 180 に正規化 */
export function normalizeAngle(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  // -0 を 0 に
  return a === 0 ? 0 : a;
}

export function setScale(t: DesignTransform, scale: number): DesignTransform {
  return { ...t, scale: clamp(scale, MIN_SCALE, MAX_SCALE) };
}

export function setRotation(t: DesignTransform, rotation: number): DesignTransform {
  return { ...t, rotation: normalizeAngle(rotation) };
}

export function setStretch(t: DesignTransform, axis: 'x' | 'y', value: number): DesignTransform {
  const v = clamp(value, MIN_STRETCH, MAX_STRETCH);
  return axis === 'x' ? { ...t, stretchX: v } : { ...t, stretchY: v };
}

/** 画面上のピクセル移動量を正規化座標で加算する */
export function nudge(
  t: DesignTransform,
  dxPx: number,
  dyPx: number,
  box: { width: number; height: number },
): DesignTransform {
  if (box.width <= 0 || box.height <= 0) return t;
  return { ...t, x: t.x + dxPx / box.width, y: t.y + dyPx / box.height };
}

export function resetPosition(t: DesignTransform): DesignTransform {
  return { ...t, x: 0, y: 0 };
}

export function resetSize(t: DesignTransform): DesignTransform {
  return { ...t, scale: DEFAULT_SCALE, stretchX: 1, stretchY: 1 };
}

export function resetRotation(t: DesignTransform): DesignTransform {
  return { ...t, rotation: 0 };
}

export function resetShape(t: DesignTransform): DesignTransform {
  return { ...t, stretchX: 1, stretchY: 1, corners: ZERO_CORNERS };
}

export function hasKeystone(c: Corners): boolean {
  return [c.tl, c.tr, c.br, c.bl].some((p) => p.x !== 0 || p.y !== 0);
}

/** 画像の表示サイズ（px）を求める */
export function displaySize(
  t: DesignTransform,
  box: { width: number; height: number },
  image: { width: number; height: number },
): { width: number; height: number } {
  const baseW = t.scale * box.width;
  const aspect = image.width > 0 ? image.height / image.width : 1;
  return { width: baseW * t.stretchX, height: baseW * aspect * t.stretchY };
}
