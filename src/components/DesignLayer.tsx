import { memo, useEffect, useRef, useState } from 'react';
import { removeBackground, type BgRemovalOptions } from '../lib/backgroundRemoval';
import type { LoadedDesign } from '../lib/imageLoader';
import type { Box } from '../lib/gestures';
import { screenDeltaToLocal } from '../lib/gestures';
import { cornerPoints, isConvexQuad, keystoneMatrix3d } from '../lib/homography';
import { displaySize, type Corners, type DesignTransform, type Point } from '../lib/transform';

interface Props {
  design: LoadedDesign;
  transform: DesignTransform;
  box: Box;
  opacity: number;
  visible: boolean;
  bg: BgRemovalOptions & { enabled: boolean };
  showOutline: boolean;
  keystoneEdit: boolean;
  onCornersChange: (c: Corners) => void;
}

/**
 * 画像ピクセルを Canvas に描画する部分。背景除去の設定・画像が変わった時だけ処理し、
 * 毎フレームの画像処理は行わない（移動・拡大・回転は CSS Transform で行う）。
 */
const DesignCanvas = memo(function DesignCanvas({
  design,
  bg,
  style,
}: {
  design: LoadedDesign;
  bg: Props['bg'];
  style: React.CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const bufferRef = useRef<ImageData | null>(null);
  const { enabled, mode, threshold, softness } = bg;

  // 画像の差し替え・アンマウント時に Canvas のメモリを解放
  useEffect(() => {
    const c = ref.current;
    return () => {
      bufferRef.current = null;
      if (c) {
        c.width = 0;
        c.height = 0;
      }
    };
  }, [design]);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    // 連続したスライダー操作でも 1フレームに1回だけ処理する
    const raf = requestAnimationFrame(() => {
      if (c.width !== design.width || c.height !== design.height) {
        c.width = design.width;
        c.height = design.height;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      if (!enabled) {
        ctx.putImageData(design.pixels, 0, 0);
        return;
      }
      let buf = bufferRef.current;
      if (!buf || buf.width !== design.width || buf.height !== design.height) {
        buf = new ImageData(design.width, design.height);
        bufferRef.current = buf;
      }
      removeBackground(design.pixels.data, buf.data, { mode, threshold, softness });
      ctx.putImageData(buf, 0, 0);
    });
    return () => cancelAnimationFrame(raf);
  }, [design, enabled, mode, threshold, softness]);

  return <canvas ref={ref} className="design-canvas" style={style} data-testid="design-canvas" />;
});

export function DesignLayer({
  design,
  transform: t,
  box,
  opacity,
  visible,
  bg,
  showOutline,
  keystoneEdit,
  onCornersChange,
}: Props) {
  const { width: w, height: h } = displaySize(t, box, design);
  const cx = box.left + box.width / 2 + t.x * box.width;
  const cy = box.top + box.height / 2 + t.y * box.height;
  const matrix = keystoneMatrix3d(t.corners, w, h);
  const pts = cornerPoints(t.corners, w, h);
  const [dragging, setDragging] = useState<keyof Corners | null>(null);
  const dragRef = useRef<{ key: keyof Corners; start: Point; corners: Corners; id: number } | null>(null);

  const wrapperStyle: React.CSSProperties = {
    width: w,
    height: h,
    transform: `translate3d(${cx - w / 2}px, ${cy - h / 2}px, 0) rotate(${t.rotation}deg) scale(${t.flipX ? -1 : 1}, ${t.flipY ? -1 : 1})`,
  };
  const canvasStyle: React.CSSProperties = {
    width: w,
    height: h,
    opacity: opacity / 100,
    visibility: visible ? 'visible' : 'hidden',
    transform: matrix ?? undefined,
  };

  const keys: (keyof Corners)[] = ['tl', 'tr', 'br', 'bl'];

  const onHandleDown = (key: keyof Corners) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    dragRef.current = { key, start: { x: e.clientX, y: e.clientY }, corners: t.corners, id: e.pointerId };
    setDragging(key);
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || d.id !== e.pointerId) return;
    e.stopPropagation();
    const local = screenDeltaToLocal(e.clientX - d.start.x, e.clientY - d.start.y, t, { width: w, height: h });
    const base = d.corners[d.key];
    const next: Corners = { ...d.corners, [d.key]: { x: base.x + local.x, y: base.y + local.y } };
    // 裏返り・自己交差する形は拒否
    if (isConvexQuad(cornerPoints(next, w, h))) onCornersChange(next);
  };
  const onHandleUp = (e: React.PointerEvent) => {
    if (dragRef.current?.id !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    setDragging(null);
  };

  return (
    <div className="design-wrapper" style={wrapperStyle}>
      <DesignCanvas design={design} bg={bg} style={canvasStyle} />
      {(showOutline || keystoneEdit) && (
        <svg className="design-outline" width={w} height={h} aria-hidden="true">
          <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />
        </svg>
      )}
      {keystoneEdit &&
        keys.map((k, i) => (
          <div
            key={k}
            className={`keystone-handle${dragging === k ? ' is-dragging' : ''}`}
            style={{ transform: `translate3d(${pts[i].x}px, ${pts[i].y}px, 0)` }}
            onPointerDown={onHandleDown(k)}
            onPointerMove={onHandleMove}
            onPointerUp={onHandleUp}
            onPointerCancel={onHandleUp}
            aria-label={`台形補正ハンドル（${['左上', '右上', '右下', '左下'][i]}）`}
          />
        ))}
    </div>
  );
}
