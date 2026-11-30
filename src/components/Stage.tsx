import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { DesignLayer } from './DesignLayer';
import { useElementSize } from '../hooks/useElementSize';
import { dragTransform, pinchTransform, type Box } from '../lib/gestures';
import { contentBox, type FitMode } from '../lib/layout';
import type { BgRemovalOptions } from '../lib/backgroundRemoval';
import type { LoadedDesign } from '../lib/imageLoader';
import { setScale, type Corners, type DesignTransform, type Point } from '../lib/transform';

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  freezeCanvasRef: RefObject<HTMLCanvasElement | null>;
  /** 基準写真（位置合わせ用ゴースト）を描画する Canvas */
  refCanvasRef: RefObject<HTMLCanvasElement | null>;
  reference: ReferenceView | null;
  cameraLive: boolean;
  frozen: boolean;
  mirror: boolean;
  fit: FitMode;
  mediaSize: { width: number; height: number } | null;
  design: LoadedDesign | null;
  transform: DesignTransform;
  onTransformChange: (t: DesignTransform) => void;
  opacity: number;
  visible: boolean;
  locked: boolean;
  allowScale: boolean;
  bg: BgRemovalOptions & { enabled: boolean };
  keystoneEdit: boolean;
  onBoxChange?: (box: Box) => void;
  children?: ReactNode;
}

export interface ReferenceView {
  visible: boolean;
  /** 0〜100 */
  opacity: number;
  /** normal: 半透明で重ねる / difference: 差分（一致すると暗く、ズレると明るい） */
  blend: 'normal' | 'difference';
  mirror: boolean;
}

/**
 * カメラ映像（video 要素で直接表示）とデザイン画像を重ねる表示領域。
 * 1本指ドラッグで移動、2本指でピンチ（拡大縮小）・回転。
 * 画像の上だけでなくステージ全体で操作できるので、小さな画像でも指で隠れにくい。
 */
export function Stage({
  videoRef,
  freezeCanvasRef,
  refCanvasRef,
  reference,
  cameraLive,
  frozen,
  mirror,
  fit,
  mediaSize,
  design,
  transform,
  onTransformChange,
  opacity,
  visible,
  locked,
  allowScale,
  bg,
  keystoneEdit,
  onBoxChange,
  children,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(stageRef);
  const box = contentBox(size, mediaSize, fit);
  const [gesturing, setGesturing] = useState(false);

  const pointers = useRef(new Map<number, Point>());
  const baseline = useRef<{ t: DesignTransform; pts: Point[] } | null>(null);
  const tRef = useRef(transform);
  tRef.current = transform;
  const boxRef = useRef(box);
  boxRef.current = box;

  useEffect(() => {
    onBoxChange?.(box);
  }, [box.left, box.top, box.width, box.height]);

  const gesturesEnabled = !!design && !locked && !keystoneEdit;

  // 固定・画像解除時は進行中のジェスチャーを破棄
  useEffect(() => {
    if (!gesturesEnabled) {
      pointers.current.clear();
      baseline.current = null;
      setGesturing(false);
    }
  }, [gesturesEnabled]);

  const local = (e: React.PointerEvent | PointerEvent | WheelEvent): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const rebase = () => {
    const pts = [...pointers.current.values()];
    baseline.current = pts.length ? { t: tRef.current, pts } : null;
    setGesturing(pts.length > 0);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!gesturesEnabled) return;
    e.preventDefault();
    // 新しい操作の最初の指（isPrimary）なら、取りこぼした古いポインターを破棄する
    // （iOS で pointerup / pointercancel が届かなかった場合の保険）
    if (e.isPrimary) pointers.current.clear();
    stageRef.current?.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    rebase();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!gesturesEnabled || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    const b = baseline.current;
    if (!b) return;
    const pts = [...pointers.current.values()];
    let next: DesignTransform;
    if (pts.length === 1 || b.pts.length === 1) {
      next = dragTransform(b.t, b.pts[0], pts[0], boxRef.current);
    } else {
      next = pinchTransform(b.t, [b.pts[0], b.pts[1]], [pts[0], pts[1]], boxRef.current, {
        allowScale,
        allowRotate: true,
      });
    }
    tRef.current = next;
    onTransformChange(next);
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    rebase();
  };

  // PC での確認用：ホイールで拡大縮小（passive: false で登録しページズームを防止）
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!gesturesEnabled || !allowScale) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY / 500);
      onTransformChange(setScale(tRef.current, tRef.current.scale * factor));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [gesturesEnabled, allowScale, onTransformChange]);

  const mediaStyle: React.CSSProperties = {
    objectFit: fit,
    transform: mirror ? 'scaleX(-1)' : undefined,
  };

  return (
    <div
      ref={stageRef}
      className={`stage${gesturesEnabled ? ' is-interactive' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      data-testid="stage"
    >
      <video
        ref={videoRef}
        className="camera-video"
        style={{ ...mediaStyle, visibility: cameraLive && !frozen ? 'visible' : 'hidden' }}
        playsInline
        muted
        autoPlay
        disablePictureInPicture
        aria-label="カメラ映像"
      />
      <canvas
        ref={freezeCanvasRef}
        className="freeze-canvas"
        style={{ ...mediaStyle, visibility: frozen ? 'visible' : 'hidden' }}
        aria-label="静止画"
      />
      <canvas
        ref={refCanvasRef}
        className="reference-canvas"
        style={{
          objectFit: fit,
          transform: reference?.mirror ? 'scaleX(-1)' : undefined,
          visibility: reference?.visible ? 'visible' : 'hidden',
          opacity: reference?.blend === 'difference' ? 1 : (reference?.opacity ?? 0) / 100,
          mixBlendMode: reference?.blend === 'difference' ? 'difference' : 'normal',
        }}
        aria-label="基準写真"
        data-testid="reference-canvas"
      />
      {design && (
        <DesignLayer
          design={design}
          transform={transform}
          box={box}
          opacity={opacity}
          visible={visible}
          bg={bg}
          showOutline={gesturing && visible}
          keystoneEdit={keystoneEdit && !locked}
          onCornersChange={(c: Corners) => onTransformChange({ ...tRef.current, corners: c })}
        />
      )}
      {children}
    </div>
  );
}
