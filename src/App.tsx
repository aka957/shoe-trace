import { useCallback, useEffect, useRef, useState } from 'react';
import { Stage } from './components/Stage';
import { Icon, type IconName } from './components/Icon';
import { Sheet } from './components/Controls';
import { CameraErrorGuide, FocusGuide, InstallGuide, isStandalone, WakeLockGuide } from './components/Guides';
import {
  BgPanel,
  CameraPanel,
  FlipPanel,
  OpacityPanel,
  PositionPanel,
  ReferencePanel,
  RotatePanel,
  SettingsPanel,
  ShapePanel,
  SizePanel,
} from './components/Panels';
import { useCamera, type Facing, type Resolution } from './hooks/useCamera';
import { useWakeLock, type WakeLockStatus } from './hooks/useWakeLock';
import { useTraceMode } from './hooks/useTraceMode';
import { DEFAULT_BG_OPTIONS, type BgMode } from './lib/backgroundRemoval';
import { ACCEPT_TYPES, drawFileToCanvas, ImageLoadError, loadDesignFile, type LoadedDesign } from './lib/imageLoader';
import type { FitMode } from './lib/layout';
import type { Box } from './lib/gestures';
import {
  DEFAULT_TRANSFORM,
  nudge,
  resetPosition,
  resetRotation,
  resetShape,
  resetSize,
  setRotation,
  setScale,
  setStretch,
  ZERO_CORNERS,
  type DesignTransform,
} from './lib/transform';

type PanelId =
  | 'camera'
  | 'opacity'
  | 'position'
  | 'size'
  | 'rotate'
  | 'flip'
  | 'bg'
  | 'shape'
  | 'reference'
  | 'settings';
type SheetId = 'cameraError' | 'wake' | 'install' | 'focus' | null;

const PANEL_TITLES: Record<PanelId, string> = {
  camera: 'カメラ',
  opacity: '透明度',
  position: '位置',
  size: 'サイズ',
  rotate: '回転',
  flip: '反転',
  bg: '背景除去',
  shape: '形状（曲面・台形補正）',
  reference: '基準写真（位置合わせ）',
  settings: '設定',
};

const WAKE_CHIP: Record<WakeLockStatus, { text: string; tone: 'ok' | 'warn' | 'muted' }> = {
  unsupported: { text: '画面維持 非対応', tone: 'warn' },
  off: { text: '画面維持 OFF', tone: 'muted' },
  idle: { text: '画面維持 待機', tone: 'muted' },
  pending: { text: '画面維持 開始中', tone: 'muted' },
  active: { text: '画面維持中', tone: 'ok' },
  released: { text: '画面維持 解除', tone: 'warn' },
  error: { text: '画面維持 失敗', tone: 'warn' },
};

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const freezeCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const refCanvasRef = useRef<HTMLCanvasElement>(null);
  const refFileInputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<Box>({ left: 0, top: 0, width: 0, height: 0 });

  const camera = useCamera(videoRef);
  const wake = useWakeLock(true);
  const trace = useTraceMode();

  const [design, setDesign] = useState<LoadedDesign | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [transform, setTransform] = useState<DesignTransform>(DEFAULT_TRANSFORM);
  const [opacity, setOpacity] = useState(50);
  const [visible, setVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [bgEnabled, setBgEnabled] = useState(false);
  const [bgMode, setBgMode] = useState<BgMode>(DEFAULT_BG_OPTIONS.mode);
  const [bgThreshold, setBgThreshold] = useState(DEFAULT_BG_OPTIONS.threshold);
  const [bgSoftness, setBgSoftness] = useState(DEFAULT_BG_OPTIONS.softness);
  const [aspectLock, setAspectLock] = useState(true);
  const [keystoneEdit, setKeystoneEdit] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [frozenSize, setFrozenSize] = useState<{ width: number; height: number } | null>(null);
  // 基準写真（位置合わせ用ゴースト）。画素は Canvas（メモリ）にのみ保持
  const [refInfo, setRefInfo] = useState<{ mirror: boolean } | null>(null);
  const [refVisible, setRefVisible] = useState(true);
  const [refOpacity, setRefOpacity] = useState(40);
  const [refBlend, setRefBlend] = useState<'normal' | 'difference'>('normal');
  const [panel, setPanel] = useState<PanelId | null>(null);
  const [sheet, setSheet] = useState<SheetId>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [resolution, setResolution] = useState<Resolution>('high');
  const [fit, setFit] = useState<FitMode>('cover');
  const [mirrorFront, setMirrorFront] = useState(true);
  const [focusWithLock, setFocusWithLock] = useState(true);
  const wakeWarnedRef = useRef(false);

  const cameraLive = camera.status === 'live';
  const mediaSize = frozen ? frozenSize : cameraLive ? camera.videoSize : null;
  const hasImage = !!design;

  // ---- トースト ----
  const showToast = useCallback((msg: string) => setToast(msg), []);
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // ---- 画面維持 ----
  // 取得失敗・非対応時は一度だけ代替手段を案内
  useEffect(() => {
    if (wakeWarnedRef.current) return;
    if ((wake.status === 'error' || wake.status === 'unsupported') && cameraLive) {
      wakeWarnedRef.current = true;
      setSheet((s) => s ?? 'wake');
    }
  }, [wake.status, cameraLive]);

  // 画面タップ（ユーザー操作）を起点に、解除された画面維持を再取得
  const { enabled: wakeEnabled, status: wakeStatus, request: requestWake } = wake;
  useEffect(() => {
    if (!wakeEnabled || (wakeStatus !== 'released' && wakeStatus !== 'idle')) return;
    const onDown = () => void requestWake();
    window.addEventListener('pointerdown', onDown, { capture: true });
    return () => window.removeEventListener('pointerdown', onDown, { capture: true });
  }, [wakeEnabled, wakeStatus, requestWake]);

  // ---- カメラ ----
  const startCamera = useCallback(
    (facing?: Facing) => {
      // ユーザー操作の中で画面維持を要求する（Safari ではユーザー操作が必要な場合がある）
      if (wake.enabled) void wake.request();
      setFrozen(false);
      void camera.start(facing ?? camera.facing, resolution);
    },
    [camera, resolution, wake],
  );

  const unfreeze = useCallback(() => {
    setFrozen(false);
    setFrozenSize(null);
    const c = freezeCanvasRef.current;
    if (c) {
      c.width = 0;
      c.height = 0;
    }
  }, []);

  const stopCamera = useCallback(() => {
    unfreeze();
    camera.stop();
  }, [camera, unfreeze]);

  useEffect(() => {
    if (camera.error) setSheet('cameraError');
  }, [camera.error]);

  useEffect(() => {
    if (!cameraLive && frozen) unfreeze();
  }, [cameraLive, frozen, unfreeze]);

  // アプリに戻った時、iOS が一時停止した映像を再開
  useEffect(() => {
    const onVis = () => {
      const v = videoRef.current;
      if (document.visibilityState === 'visible' && v && v.srcObject && !frozen && v.paused) {
        void v.play().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [frozen]);

  // 解像度変更時は再起動
  const changeResolution = (r: Resolution) => {
    setResolution(r);
    if (cameraLive) {
      setFrozen(false);
      void camera.start(camera.facing, r);
    }
  };

  // ---- 一時停止（静止画） ----
  const toggleFreeze = () => {
    if (frozen) {
      unfreeze();
      void videoRef.current?.play().catch(() => undefined);
      return;
    }
    const v = videoRef.current;
    const c = freezeCanvasRef.current;
    if (!v || !c || !cameraLive || !v.videoWidth) {
      showToast('カメラを起動すると一時停止できます');
      return;
    }
    // 静止画はメモリ上の Canvas にのみ描画（保存・送信しない）
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
    setFrozenSize({ width: c.width, height: c.height });
    setFrozen(true);
    v.pause();
  };

  // ---- 画像読み込み ----
  const openFilePicker = () => fileInputRef.current?.click();
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // 同じファイルを再選択できるように
    if (!file) return;
    setLoadingImage(true);
    try {
      const d = await loadDesignFile(file);
      setDesign(d);
      setTransform(DEFAULT_TRANSFORM);
      setVisible(true);
      setLocked(false);
      setKeystoneEdit(false);
      setBgEnabled(false);
      showToast(
        d.width !== d.originalWidth
          ? `画像を読み込みました（${d.originalWidth}×${d.originalHeight} → ${d.width}×${d.height} に縮小）`
          : '画像を読み込みました',
      );
    } catch (err) {
      showToast(err instanceof ImageLoadError ? err.message : '画像を読み込めませんでした。');
    } finally {
      setLoadingImage(false);
    }
  };

  // ---- 基準写真 ----
  const captureReference = () => {
    const v = videoRef.current;
    const c = refCanvasRef.current;
    if (!v || !c || !cameraLive || !v.videoWidth) {
      showToast('カメラを起動すると基準写真を撮影できます');
      return;
    }
    // 静止中は表示中の静止画、それ以外は現在のライブ映像を撮影
    const src: CanvasImageSource = frozen && freezeCanvasRef.current?.width ? freezeCanvasRef.current : v;
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(src, 0, 0, c.width, c.height);
    setRefInfo({ mirror: camera.facing === 'user' && mirrorFront });
    setRefVisible(true);
    showToast('基準写真を撮影しました（端末内のみ・保存なし）');
  };

  const onReferenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const c = refCanvasRef.current;
    if (!file || !c) return;
    try {
      await drawFileToCanvas(file, c);
      setRefInfo({ mirror: false });
      setRefVisible(true);
      showToast('基準写真を読み込みました');
    } catch (err) {
      showToast(err instanceof ImageLoadError ? err.message : '画像を読み込めませんでした。');
    }
  };

  const clearReference = () => {
    const c = refCanvasRef.current;
    if (c) {
      c.width = 0;
      c.height = 0;
    }
    setRefInfo(null);
  };

  const clearImage = () => {
    setDesign(null);
    setKeystoneEdit(false);
    setLocked(false);
  };

  // ---- 変形（固定中は無効） ----
  const update = useCallback(
    (fn: (t: DesignTransform) => DesignTransform) => {
      if (locked) return;
      setTransform((t) => fn(t));
    },
    [locked],
  );
  const onGestureChange = useCallback((t: DesignTransform) => !locked && setTransform(t), [locked]);

  const resetAll = () => {
    setTransform(DEFAULT_TRANSFORM);
    setOpacity(50);
    setVisible(true);
    setLocked(false);
    setBgEnabled(false);
    setBgMode(DEFAULT_BG_OPTIONS.mode);
    setBgThreshold(DEFAULT_BG_OPTIONS.threshold);
    setBgSoftness(DEFAULT_BG_OPTIONS.softness);
    setAspectLock(true);
    setKeystoneEdit(false);
    showToast('すべての設定をリセットしました');
  };

  // ---- ピント固定 ----
  const applyFocusLock = useCallback(
    async (on: boolean, silent = false) => {
      if (!on) {
        const restored = await camera.unlockFocus();
        if (!silent) {
          showToast(
            restored
              ? 'ピント固定を解除しました'
              : 'オートフォーカスに戻らない場合は、カメラを停止して再起動してください',
          );
        }
        return;
      }
      const r = await camera.lockFocus();
      if (silent) return;
      if (r === 'locked') showToast('ピントを固定しました');
      else if (r === 'unsupported') showToast('この端末・ブラウザはピント固定に非対応です（カメラパネルにコツを表示）');
      else if (r === 'failed') showToast('ピントを固定できませんでした');
    },
    [camera, showToast],
  );

  const toggleLock = () => {
    const next = !locked;
    setLocked(next);
    if (next) setKeystoneEdit(false);
    if (focusWithLock && cameraLive) {
      if (next) void applyFocusLock(true);
      else if (camera.focusLocked) void applyFocusLock(false);
    }
  };

  // 位置固定中にカメラが再起動した場合（解像度変更・復帰など）はピント固定をかけ直す
  const lockedRef = useRef(locked);
  lockedRef.current = locked;
  useEffect(() => {
    if (cameraLive && lockedRef.current && focusWithLock) void applyFocusLock(true, true);
    // カメラが起動した時だけ実行する
  }, [cameraLive]);

  const togglePanel = (id: PanelId) => setPanel((p) => (p === id ? null : id));

  // ---- ツールバー ----
  interface Tool {
    id: string;
    icon: IconName;
    label: string;
    onClick: () => void;
    active?: boolean;
    disabled?: boolean;
    badge?: boolean;
  }
  const tools: Tool[] = [
    {
      id: 'camera',
      icon: cameraLive ? 'camera' : 'cameraOff',
      label: cameraLive ? 'カメラ' : 'カメラ起動',
      onClick: () => {
        if (!cameraLive && camera.status !== 'starting') startCamera();
        togglePanel('camera');
      },
      active: panel === 'camera',
      badge: cameraLive,
    },
    { id: 'image', icon: 'image', label: loadingImage ? '読込中…' : '画像', onClick: openFilePicker },
    {
      id: 'visible',
      icon: visible ? 'eye' : 'eyeOff',
      label: visible ? '表示中' : '非表示',
      onClick: () => setVisible((v) => !v),
      active: !visible,
      disabled: !hasImage,
    },
    { id: 'opacity', icon: 'opacity', label: '透明度', onClick: () => togglePanel('opacity'), active: panel === 'opacity' },
    { id: 'position', icon: 'move', label: '位置', onClick: () => togglePanel('position'), active: panel === 'position' },
    { id: 'size', icon: 'size', label: 'サイズ', onClick: () => togglePanel('size'), active: panel === 'size' },
    { id: 'rotate', icon: 'rotate', label: '回転', onClick: () => togglePanel('rotate'), active: panel === 'rotate' },
    { id: 'flip', icon: 'flip', label: '反転', onClick: () => togglePanel('flip'), active: panel === 'flip' },
    { id: 'bg', icon: 'bg', label: '背景除去', onClick: () => togglePanel('bg'), active: panel === 'bg', badge: bgEnabled },
    { id: 'shape', icon: 'shape', label: '形状', onClick: () => togglePanel('shape'), active: panel === 'shape' },
    {
      id: 'lock',
      icon: locked ? 'lock' : 'unlock',
      label: locked ? '固定中' : '位置固定',
      onClick: toggleLock,
      active: locked,
      disabled: !hasImage,
    },
    {
      id: 'freeze',
      icon: frozen ? 'play' : 'pause',
      label: frozen ? 'ライブへ' : '一時停止',
      onClick: toggleFreeze,
      active: frozen,
      disabled: !cameraLive,
    },
    {
      id: 'reference',
      icon: 'layers',
      label: '基準写真',
      onClick: () => togglePanel('reference'),
      active: panel === 'reference',
      badge: !!refInfo && refVisible,
    },
    { id: 'fullscreen', icon: 'fullscreen', label: '全画面', onClick: () => void trace.enter() },
    { id: 'settings', icon: 'settings', label: '設定', onClick: () => togglePanel('settings'), active: panel === 'settings' },
  ];

  const renderPanel = () => {
    switch (panel) {
      case 'camera':
        return (
          <CameraPanel
            status={camera.status}
            facing={camera.facing}
            caps={camera.caps}
            settings={camera.settings}
            onStart={() => startCamera()}
            onStop={stopCamera}
            onSwitch={() => startCamera(camera.facing === 'environment' ? 'user' : 'environment')}
            onZoom={(v) => void camera.setZoom(v)}
            onTorch={(v) => void camera.setTorch(v)}
            onFocusMode={(m) => void camera.setFocusMode(m)}
            onFocusDistance={(v) => void camera.setFocusDistance(v)}
            focusLocked={camera.focusLocked}
            onFocusLock={(v) => void applyFocusLock(v)}
            onShowFocusGuide={() => setSheet('focus')}
          />
        );
      case 'opacity':
        return (
          <OpacityPanel opacity={opacity} visible={visible} onOpacity={setOpacity} onToggleVisible={() => setVisible((v) => !v)} />
        );
      case 'position':
        return (
          <PositionPanel
            hasImage={hasImage}
            locked={locked}
            onNudge={(dx, dy) => update((t) => nudge(t, dx, dy, boxRef.current))}
            onReset={() => update(resetPosition)}
          />
        );
      case 'size':
        return (
          <SizePanel
            hasImage={hasImage}
            locked={locked}
            transform={transform}
            onScale={(v) => update((t) => setScale(t, v))}
            onReset={() => update(resetSize)}
          />
        );
      case 'rotate':
        return (
          <RotatePanel
            hasImage={hasImage}
            locked={locked}
            rotation={transform.rotation}
            onRotation={(deg) => update((t) => setRotation(t, deg))}
            onReset={() => update(resetRotation)}
          />
        );
      case 'flip':
        return (
          <FlipPanel
            hasImage={hasImage}
            locked={locked}
            flipX={transform.flipX}
            flipY={transform.flipY}
            onFlipX={() => update((t) => ({ ...t, flipX: !t.flipX }))}
            onFlipY={() => update((t) => ({ ...t, flipY: !t.flipY }))}
          />
        );
      case 'bg':
        return (
          <BgPanel
            hasImage={hasImage}
            enabled={bgEnabled}
            mode={bgMode}
            threshold={bgThreshold}
            softness={bgSoftness}
            onEnabled={setBgEnabled}
            onMode={setBgMode}
            onThreshold={setBgThreshold}
            onSoftness={setBgSoftness}
            onRestore={() => {
              setBgEnabled(false);
              setBgThreshold(DEFAULT_BG_OPTIONS.threshold);
              setBgSoftness(DEFAULT_BG_OPTIONS.softness);
            }}
          />
        );
      case 'shape':
        return (
          <ShapePanel
            hasImage={hasImage}
            locked={locked}
            transform={transform}
            aspectLock={aspectLock}
            keystoneEdit={keystoneEdit}
            onAspectLock={setAspectLock}
            onStretch={(axis, v) => update((t) => setStretch(t, axis, v))}
            onKeystoneEdit={setKeystoneEdit}
            onResetKeystone={() => update((t) => ({ ...t, corners: ZERO_CORNERS }))}
            onResetShape={() => update(resetShape)}
          />
        );
      case 'reference':
        return (
          <ReferencePanel
            hasReference={!!refInfo}
            cameraLive={cameraLive}
            visible={refVisible}
            opacity={refOpacity}
            blend={refBlend}
            onCapture={captureReference}
            onLoad={() => refFileInputRef.current?.click()}
            onVisible={setRefVisible}
            onOpacity={setRefOpacity}
            onBlend={setRefBlend}
            onClear={clearReference}
          />
        );
      case 'settings':
        return (
          <SettingsPanel
            wakeEnabled={wake.enabled}
            wakeStatus={wake.status}
            wakeError={wake.errorMessage}
            onWakeEnabled={wake.setEnabled}
            onWakeRetry={() => void wake.request()}
            onShowWakeGuide={() => setSheet('wake')}
            resolution={resolution}
            onResolution={changeResolution}
            fit={fit}
            onFit={setFit}
            mirrorFront={mirrorFront}
            onMirrorFront={setMirrorFront}
            focusWithLock={focusWithLock}
            onFocusWithLock={setFocusWithLock}
            onResetAll={resetAll}
            onShowInstall={() => setSheet('install')}
            hasImage={hasImage}
            onClearImage={clearImage}
          />
        );
      default:
        return null;
    }
  };

  // 台形補正の編集は形状パネルを開いている間のみ
  useEffect(() => {
    if (panel !== 'shape' && keystoneEdit) setKeystoneEdit(false);
  }, [panel, keystoneEdit]);

  const wakeChip = WAKE_CHIP[wake.status];

  const lockBadge = hasImage && (
    <button
      type="button"
      className={`lock-badge${locked ? ' is-locked' : ''}`}
      onClick={toggleLock}
      aria-label={locked ? '位置固定中。タップで解除' : 'タップで位置を固定'}
      data-testid="lock-badge"
    >
      <Icon name={locked ? 'lock' : 'unlock'} size={22} />
      <span>{locked ? '固定中' : '固定'}</span>
    </button>
  );

  return (
    <div className={`app${trace.active ? ' is-trace' : ''}`} data-testid="app">
      {!trace.active && (
        <header className="statusbar">
          <span className="brand">SHOE TRACE</span>
          <div className="chips">
            <span className={`chip ${cameraLive ? (frozen ? 'chip-warn' : 'chip-ok') : 'chip-muted'}`} data-testid="camera-chip">
              {cameraLive ? (frozen ? '静止中' : 'LIVE') : camera.status === 'starting' ? '起動中' : 'カメラ停止'}
            </span>
            {camera.focusLocked && (
              <span className="chip chip-ok" data-testid="focus-chip">
                ピント固定
              </span>
            )}
            <button
              type="button"
              className={`chip chip-${wakeChip.tone}`}
              onClick={() => setPanel('settings')}
              data-testid="wake-chip"
            >
              <Icon name="sun" size={14} />
              {wakeChip.text}
            </button>
          </div>
        </header>
      )}

      <main className="stage-area">
        <Stage
          videoRef={videoRef}
          freezeCanvasRef={freezeCanvasRef}
          refCanvasRef={refCanvasRef}
          reference={
            refInfo ? { visible: refVisible, opacity: refOpacity, blend: refBlend, mirror: refInfo.mirror } : null
          }
          cameraLive={cameraLive}
          frozen={frozen}
          mirror={camera.facing === 'user' && mirrorFront}
          fit={fit}
          mediaSize={mediaSize}
          design={design}
          transform={transform}
          onTransformChange={onGestureChange}
          opacity={opacity}
          visible={visible}
          locked={locked}
          allowScale
          bg={{ enabled: bgEnabled, mode: bgMode, threshold: bgThreshold, softness: bgSoftness }}
          keystoneEdit={keystoneEdit}
          onBoxChange={(b) => (boxRef.current = b)}
        >
          {!cameraLive && !hasImage && camera.status !== 'starting' && (
            <div className="empty-state">
              <h1>SHOE TRACE</h1>
              <p>カメラ映像にデザインを重ねてトレース</p>
              <div className="empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => startCamera()} data-testid="empty-camera">
                  <Icon name="camera" /> <span>カメラを起動</span>
                </button>
                <button type="button" className="btn" onClick={openFilePicker} data-testid="empty-image">
                  <Icon name="image" /> <span>画像を選択</span>
                </button>
              </div>
            </div>
          )}
          {frozen && (
            <div className="freeze-banner" data-testid="freeze-banner">
              <Icon name="pause" size={16} /> 静止中（タップ操作で位置合わせ可）
              <button type="button" onClick={toggleFreeze}>
                ライブに戻る
              </button>
            </div>
          )}
          {keystoneEdit && <div className="keystone-banner">台形補正中：四隅のハンドルをドラッグ</div>}
          {!trace.active && lockBadge}
        </Stage>

        {trace.active && (
          <div className="trace-overlay">
            <div className="trace-top">
              {wake.status !== 'active' && wake.status !== 'off' && (
                <button type="button" className={`chip chip-${wakeChip.tone}`} onClick={() => setSheet('wake')}>
                  <Icon name="sun" size={14} />
                  {wakeChip.text}
                </button>
              )}
              {frozen && <span className="chip chip-warn">静止中</span>}
            </div>
            <div className="trace-actions">
              {refInfo && (
                <button
                  type="button"
                  className={`trace-exit${refVisible ? ' is-on' : ''}`}
                  onClick={() => setRefVisible((v) => !v)}
                  aria-pressed={refVisible}
                  data-testid="trace-ref-toggle"
                >
                  <Icon name="layers" size={22} />
                  <span>基準</span>
                </button>
              )}
              {lockBadge}
              <button
                type="button"
                className="trace-exit"
                onClick={() => void trace.exit()}
                aria-label="操作パネルを表示"
                data-testid="trace-exit"
              >
                <Icon name="panel" size={22} />
                <span>パネル</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {!trace.active && (
        <section className="controls" aria-label="操作パネル">
          {panel && (
            <div className="panel" data-testid={`panel-${panel}`}>
              <div className="panel-header">
                <h2>{PANEL_TITLES[panel]}</h2>
                <button type="button" className="icon-btn" onClick={() => setPanel(null)} aria-label="パネルを閉じる">
                  <Icon name="close" size={20} />
                </button>
              </div>
              {renderPanel()}
            </div>
          )}
          <nav className="toolbar" aria-label="ツール">
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`tool${t.active ? ' is-active' : ''}`}
                onClick={t.onClick}
                disabled={t.disabled}
                aria-pressed={t.active ?? false}
                data-testid={`tool-${t.id}`}
              >
                <span className="tool-icon">
                  <Icon name={t.icon} />
                  {t.badge && <span className="tool-dot" aria-hidden="true" />}
                </span>
                <span className="tool-label">{t.label}</span>
              </button>
            ))}
          </nav>
        </section>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_TYPES}
        onChange={onFile}
        hidden
        data-testid="file-input"
      />
      <input
        ref={refFileInputRef}
        type="file"
        accept={ACCEPT_TYPES}
        onChange={onReferenceFile}
        hidden
        data-testid="ref-file-input"
      />

      {toast && (
        <div className="toast" role="status" data-testid="toast">
          {toast}
        </div>
      )}

      {sheet === 'cameraError' && camera.error && (
        <Sheet
          title="カメラを起動できません"
          onClose={() => {
            setSheet(null);
            camera.clearError();
          }}
        >
          <CameraErrorGuide error={camera.error} />
        </Sheet>
      )}
      {sheet === 'wake' && (
        <Sheet title="画面の自動消灯について" onClose={() => setSheet(null)}>
          <WakeLockGuide supported={wake.supported} />
        </Sheet>
      )}
      {sheet === 'focus' && (
        <Sheet title="ピントについて" onClose={() => setSheet(null)}>
          <FocusGuide focusModes={camera.caps.focusModes} />
        </Sheet>
      )}
      {sheet === 'install' && (
        <Sheet title="ホーム画面に追加" onClose={() => setSheet(null)}>
          <InstallGuide standalone={isStandalone()} />
        </Sheet>
      )}
    </div>
  );
}
