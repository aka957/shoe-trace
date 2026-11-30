import { clamp, MAX_SCALE, MIN_SCALE, normalizeAngle, type DesignTransform, type Point } from './transform';

/**
 * 1本指 / 2本指ジェスチャーから新しい配置を計算する純粋関数。
 * ジェスチャー開始時の状態と指の位置（ステージ座標 px）を基準にし、
 * 毎回「開始時からの差分」で計算するため誤差が蓄積しない。
 *
 * box: 映像コンテンツ枠（ステージ座標での左上位置と幅・高さ）
 */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function dragTransform(
  start: DesignTransform,
  from: Point,
  to: Point,
  box: Box,
): DesignTransform {
  if (box.width <= 0 || box.height <= 0) return start;
  return {
    ...start,
    x: start.x + (to.x - from.x) / box.width,
    y: start.y + (to.y - from.y) / box.height,
  };
}

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const angle = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export interface PinchOptions {
  allowScale: boolean;
  allowRotate: boolean;
}

/**
 * 2本指によるピンチ（拡大縮小）・回転・移動。
 * 2本指の中点を中心に拡大・回転するので、指の下の位置が自然に追従する。
 */
export function pinchTransform(
  start: DesignTransform,
  from: [Point, Point],
  to: [Point, Point],
  box: Box,
  opts: PinchOptions = { allowScale: true, allowRotate: true },
): DesignTransform {
  if (box.width <= 0 || box.height <= 0) return start;
  const d0 = dist(from[0], from[1]);
  const d1 = dist(to[0], to[1]);
  let ratio = opts.allowScale && d0 > 4 ? d1 / d0 : 1;
  const nextScale = clamp(start.scale * ratio, MIN_SCALE, MAX_SCALE);
  ratio = nextScale / start.scale;
  const dAngle = opts.allowRotate ? angle(to[0], to[1]) - angle(from[0], from[1]) : 0;

  const m0 = mid(from[0], from[1]);
  const m1 = mid(to[0], to[1]);
  // 画像中心（px, ステージ座標）
  const cx = box.left + box.width / 2 + start.x * box.width;
  const cy = box.top + box.height / 2 + start.y * box.height;
  // 中点 m0 を基準に中心を回転・拡大し、m1 へ平行移動
  const rad = (dAngle * Math.PI) / 180;
  const vx = cx - m0.x;
  const vy = cy - m0.y;
  const rx = (vx * Math.cos(rad) - vy * Math.sin(rad)) * ratio;
  const ry = (vx * Math.sin(rad) + vy * Math.cos(rad)) * ratio;
  const ncx = m1.x + rx;
  const ncy = m1.y + ry;
  return {
    ...start,
    x: (ncx - box.left - box.width / 2) / box.width,
    y: (ncy - box.top - box.height / 2) / box.height,
    scale: nextScale,
    rotation: normalizeAngle(start.rotation + dAngle),
  };
}

/**
 * 画面上の移動量（px）を、回転・反転された画像のローカル座標の割合に変換する。
 * 台形補正ハンドルのドラッグに使用。
 */
export function screenDeltaToLocal(
  dx: number,
  dy: number,
  t: Pick<DesignTransform, 'rotation' | 'flipX' | 'flipY'>,
  size: { width: number; height: number },
): Point {
  const rad = (-t.rotation * Math.PI) / 180;
  let lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  let ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  if (t.flipX) lx = -lx;
  if (t.flipY) ly = -ly;
  return {
    x: size.width > 0 ? lx / size.width : 0,
    y: size.height > 0 ? ly / size.height : 0,
  };
}
