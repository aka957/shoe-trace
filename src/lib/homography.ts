import type { Corners, Point } from './transform';

/**
 * 幅 w・高さ h の矩形 (0,0)-(w,h) を任意の4点に写す射影変換を求め、
 * CSS の matrix3d() 文字列として返す（transform-origin: 0 0 で使用）。
 * 4点による台形補正に使う。外部ライブラリ不要。
 */

/** 8x8 連立一次方程式をガウスの消去法で解く */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** src の4点を dst の4点に写すホモグラフィ係数 [a,b,c,d,e,f,g,h]（i=1） */
export function computeHomography(src: Point[], dst: Point[]): number[] | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  return solve(A, b);
}

export function applyHomography(H: number[], p: Point): Point {
  const [a, b, c, d, e, f, g, h] = H;
  const w = g * p.x + h * p.y + 1;
  return { x: (a * p.x + b * p.y + c) / w, y: (d * p.x + e * p.y + f) / w };
}

/** 4隅のずれ（割合）から、表示用の実座標4点を求める */
export function cornerPoints(c: Corners, w: number, h: number): [Point, Point, Point, Point] {
  return [
    { x: c.tl.x * w, y: c.tl.y * h },
    { x: w + c.tr.x * w, y: c.tr.y * h },
    { x: w + c.br.x * w, y: h + c.br.y * h },
    { x: c.bl.x * w, y: h + c.bl.y * h },
  ];
}

/**
 * 4点が凸四角形（自己交差・裏返りなし）かを判定する。
 * 不正な形は表示が破綻するため、ハンドル操作時に拒否する。
 */
export function isConvexQuad(pts: Point[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % 4];
    const c = pts[(i + 2) % 4];
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < 1e-9) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

export function keystoneMatrix3d(c: Corners, w: number, h: number): string | null {
  if (w <= 0 || h <= 0) return null;
  const dst = cornerPoints(c, w, h);
  if (!isConvexQuad(dst)) return null;
  const src = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  const H = computeHomography(src, dst);
  if (!H) return null;
  const [a, b, cc, d, e, f, g, hh] = H;
  // CSS matrix3d は列優先 (column-major)
  const m = [a, d, 0, g, b, e, 0, hh, 0, 0, 1, 0, cc, f, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(10)).join(',')})`;
}
