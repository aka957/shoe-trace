import { useState } from 'react';
import { Btn, Note, RepeatButton, Segmented, SliderRow, Switch } from './Controls';
import type { CameraCaps, CameraSettings, CameraStatus, Facing, Resolution } from '../hooks/useCamera';
import type { WakeLockStatus } from '../hooks/useWakeLock';
import type { BgMode } from '../lib/backgroundRemoval';
import type { FitMode } from '../lib/layout';
import {
  hasKeystone,
  MAX_SCALE,
  MAX_STRETCH,
  MIN_SCALE,
  MIN_STRETCH,
  type DesignTransform,
} from '../lib/transform';

const LockedNote = () => <Note tone="warn">位置固定中のため変更できません。固定を解除してください。</Note>;
const NoImageNote = () => <Note>先に「画像」からデザイン画像を選択してください。</Note>;

/* ---------- カメラ ---------- */
export function CameraPanel(p: {
  status: CameraStatus;
  facing: Facing;
  caps: CameraCaps;
  settings: CameraSettings;
  onStart: () => void;
  onStop: () => void;
  onSwitch: () => void;
  onZoom: (v: number) => void;
  onTorch: (v: boolean) => void;
  onFocusMode: (m: string) => void;
  onFocusDistance: (v: number) => void;
  focusLocked: boolean;
  onFocusLock: (v: boolean) => void;
  onShowFocusGuide: () => void;
}) {
  const live = p.status === 'live';
  const canLockFocus = p.caps.focusModes.includes('manual') || p.caps.focusModes.includes('single-shot');
  const { zoom, torch, focusModes, focusDistance } = p.caps;
  const hasAnyCap = !!zoom || torch || focusModes.length > 1 || !!focusDistance;
  return (
    <div className="panel-body">
      <div className="btn-row">
        {live ? (
          <Btn icon="cameraOff" onClick={p.onStop} testId="camera-stop">
            カメラ停止
          </Btn>
        ) : (
          <Btn icon="camera" onClick={p.onStart} disabled={p.status === 'starting'} testId="camera-start">
            {p.status === 'starting' ? '起動中…' : 'カメラ起動'}
          </Btn>
        )}
        <Btn icon="switchCamera" onClick={p.onSwitch} disabled={p.status === 'starting'} testId="camera-switch">
          {p.facing === 'environment' ? '前面カメラへ' : '背面カメラへ'}
        </Btn>
      </div>
      {live && zoom && (
        <SliderRow
          label="ズーム"
          min={zoom.min}
          max={zoom.max}
          step={zoom.step}
          value={p.settings.zoom ?? zoom.min}
          onChange={p.onZoom}
          format={(v) => `${v.toFixed(1)}×`}
        />
      )}
      {live && torch && (
        <Switch label="ライト" checked={!!p.settings.torch} onChange={p.onTorch} />
      )}
      {live && focusModes.length > 1 && (
        <Segmented
          label="フォーカス"
          value={p.settings.focusMode === 'manual' ? 'manual' : 'continuous'}
          options={[
            { value: 'continuous', label: 'オートフォーカス' },
            ...(focusModes.includes('manual') && focusDistance ? [{ value: 'manual', label: '手動' }] : []),
          ]}
          onChange={(m) => p.onFocusMode(m === 'continuous' && focusModes.includes('continuous') ? 'continuous' : m)}
        />
      )}
      {live && focusDistance && p.settings.focusMode === 'manual' && (
        <SliderRow
          label="ピント"
          min={focusDistance.min}
          max={focusDistance.max}
          step={focusDistance.step}
          value={p.settings.focusDistance ?? focusDistance.min}
          onChange={p.onFocusDistance}
          format={(v) => v.toFixed(2)}
        />
      )}
      {live && (
        <Switch
          label="ピントを固定"
          checked={p.focusLocked}
          onChange={p.onFocusLock}
          disabled={!canLockFocus}
          testId="focus-lock"
        />
      )}
      {live && !canLockFocus && (
        <Note tone="warn">この端末・ブラウザはピント固定に対応していません。</Note>
      )}
      {live && (
        <Btn icon="info" onClick={p.onShowFocusGuide} testId="focus-guide">
          ピントが手に合ってしまう時は
        </Btn>
      )}
      {live && !hasAnyCap && <Note>この端末・ブラウザではズーム／ライト／フォーカス調整に対応していません。</Note>}
    </div>
  );
}

/* ---------- 透明度 ---------- */
export function OpacityPanel(p: {
  opacity: number;
  visible: boolean;
  onOpacity: (v: number) => void;
  onToggleVisible: () => void;
}) {
  return (
    <div className="panel-body">
      <SliderRow
        label="透明度"
        min={0}
        max={100}
        value={p.opacity}
        onChange={p.onOpacity}
        format={(v) => `${v}%`}
        testId="opacity-slider"
      />
      <div className="btn-row">
        {[25, 50, 75, 100].map((v) => (
          <Btn key={v} onClick={() => p.onOpacity(v)} active={p.opacity === v}>
            {v}%
          </Btn>
        ))}
        <Btn icon={p.visible ? 'eye' : 'eyeOff'} onClick={p.onToggleVisible} active={!p.visible}>
          {p.visible ? '非表示' : '表示'}
        </Btn>
      </div>
      <Note>透明度：0% で見えなくなり、100% で不透明になります。固定中も変更できます。</Note>
    </div>
  );
}

/* ---------- 位置 ---------- */
export function PositionPanel(p: {
  hasImage: boolean;
  locked: boolean;
  onNudge: (dx: number, dy: number) => void;
  onReset: () => void;
}) {
  const [step, setStep] = useState<'1' | '5' | '20'>('1');
  const s = Number(step);
  const disabled = p.locked || !p.hasImage;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      {p.locked && <LockedNote />}
      <div className="nudge-layout">
        <div className="dpad">
          <RepeatButton className="dpad-up" icon="up" label="上へ" onStep={() => p.onNudge(0, -s)} disabled={disabled} testId="nudge-up" />
          <RepeatButton className="dpad-left" icon="left" label="左へ" onStep={() => p.onNudge(-s, 0)} disabled={disabled} testId="nudge-left" />
          <RepeatButton className="dpad-right" icon="right" label="右へ" onStep={() => p.onNudge(s, 0)} disabled={disabled} testId="nudge-right" />
          <RepeatButton className="dpad-down" icon="down" label="下へ" onStep={() => p.onNudge(0, s)} disabled={disabled} testId="nudge-down" />
        </div>
        <div className="nudge-side">
          <Segmented
            label="移動量"
            value={step}
            onChange={setStep}
            options={[
              { value: '1', label: '1px' },
              { value: '5', label: '5px' },
              { value: '20', label: '20px' },
            ]}
          />
          <Btn icon="reset" onClick={p.onReset} disabled={disabled}>
            位置リセット
          </Btn>
        </div>
      </div>
      <Note>画面を1本指でドラッグしても移動できます。長押しで連続移動。</Note>
    </div>
  );
}

/* ---------- サイズ ---------- */
// スライダーは対数目盛（小さいサイズでも細かく調整できるように）
const toSlider = (scale: number) => Math.round((Math.log(scale / MIN_SCALE) / Math.log(MAX_SCALE / MIN_SCALE)) * 1000);
const fromSlider = (v: number) => MIN_SCALE * Math.pow(MAX_SCALE / MIN_SCALE, v / 1000);

export function SizePanel(p: {
  hasImage: boolean;
  locked: boolean;
  transform: DesignTransform;
  onScale: (v: number) => void;
  onReset: () => void;
}) {
  const disabled = p.locked || !p.hasImage;
  const s = p.transform.scale;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      {p.locked && <LockedNote />}
      <SliderRow
        label="サイズ"
        min={0}
        max={1000}
        value={toSlider(s)}
        onChange={(v) => p.onScale(fromSlider(v))}
        format={() => `${Math.round(s * 100)}%`}
        disabled={disabled}
        testId="size-slider"
      />
      <div className="btn-row">
        <RepeatButton icon="minus" text="縮小" label="縮小" onStep={() => p.onScale(s / 1.01)} disabled={disabled} testId="size-minus" />
        <RepeatButton icon="plus" text="拡大" label="拡大" onStep={() => p.onScale(s * 1.01)} disabled={disabled} testId="size-plus" />
        <Btn icon="reset" onClick={p.onReset} disabled={disabled}>
          サイズリセット
        </Btn>
      </div>
      <Note>2本指のピンチ操作でも拡大・縮小できます。サイズは映像の横幅に対する割合です。</Note>
    </div>
  );
}

/* ---------- 回転 ---------- */
export function RotatePanel(p: {
  hasImage: boolean;
  locked: boolean;
  rotation: number;
  onRotation: (deg: number) => void;
  onReset: () => void;
}) {
  const disabled = p.locked || !p.hasImage;
  const r = p.rotation;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      {p.locked && <LockedNote />}
      <SliderRow
        label="角度"
        min={-180}
        max={180}
        step={1}
        value={Math.round(r)}
        onChange={p.onRotation}
        format={(v) => `${v}°`}
        disabled={disabled}
        testId="rotate-slider"
      />
      <div className="btn-row">
        <Btn onClick={() => p.onRotation(r - 90)} disabled={disabled}>
          −90°
        </Btn>
        <RepeatButton text="−1°" label="左に1度回転" onStep={() => p.onRotation(Math.round(r) - 1)} disabled={disabled} testId="rotate-minus" />
        <RepeatButton text="+1°" label="右に1度回転" onStep={() => p.onRotation(Math.round(r) + 1)} disabled={disabled} testId="rotate-plus" />
        <Btn onClick={() => p.onRotation(r + 90)} disabled={disabled} testId="rotate-90">
          +90°
        </Btn>
        <Btn icon="reset" onClick={p.onReset} disabled={disabled}>
          回転リセット
        </Btn>
      </div>
      <Note>2本指をひねる操作でも回転できます。</Note>
    </div>
  );
}

/* ---------- 反転 ---------- */
export function FlipPanel(p: {
  hasImage: boolean;
  locked: boolean;
  flipX: boolean;
  flipY: boolean;
  onFlipX: () => void;
  onFlipY: () => void;
}) {
  const disabled = p.locked || !p.hasImage;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      {p.locked && <LockedNote />}
      <div className="btn-row">
        <Btn icon="flip" onClick={p.onFlipX} active={p.flipX} disabled={disabled} testId="flip-x">
          左右反転
        </Btn>
        <Btn onClick={p.onFlipY} active={p.flipY} disabled={disabled} testId="flip-y">
          <span className="rot90">⇅</span> 上下反転
        </Btn>
      </div>
    </div>
  );
}

/* ---------- 背景除去 ---------- */
export function BgPanel(p: {
  hasImage: boolean;
  enabled: boolean;
  mode: BgMode;
  threshold: number;
  softness: number;
  onEnabled: (v: boolean) => void;
  onMode: (m: BgMode) => void;
  onThreshold: (v: number) => void;
  onSoftness: (v: number) => void;
  onRestore: () => void;
}) {
  const disabled = !p.hasImage;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      <Switch label="背景除去" checked={p.enabled} onChange={p.onEnabled} disabled={disabled} testId="bg-toggle" />
      <Segmented
        label="背景色"
        value={p.mode}
        onChange={p.onMode}
        disabled={disabled || !p.enabled}
        options={[
          { value: 'white', label: '白背景を透明化' },
          { value: 'black', label: '黒背景を透明化' },
        ]}
      />
      <SliderRow
        label="しきい値"
        min={0}
        max={100}
        value={p.threshold}
        onChange={p.onThreshold}
        disabled={disabled || !p.enabled}
        testId="bg-threshold"
      />
      <SliderRow
        label="境界のなめらかさ"
        min={0}
        max={100}
        value={p.softness}
        onChange={p.onSoftness}
        disabled={disabled || !p.enabled}
      />
      <Btn icon="reset" onClick={p.onRestore} disabled={disabled}>
        元画像に戻す
      </Btn>
      <Note>端末内で処理します（外部送信なし）。透過PNGの透明部分はそのまま維持されます。</Note>
    </div>
  );
}

/* ---------- 形状（曲面対応・台形補正） ---------- */
export function ShapePanel(p: {
  hasImage: boolean;
  locked: boolean;
  transform: DesignTransform;
  aspectLock: boolean;
  keystoneEdit: boolean;
  onAspectLock: (v: boolean) => void;
  onStretch: (axis: 'x' | 'y', v: number) => void;
  onKeystoneEdit: (v: boolean) => void;
  onResetKeystone: () => void;
  onResetShape: () => void;
}) {
  const disabled = p.locked || !p.hasImage;
  const t = p.transform;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="panel-body">
      {!p.hasImage && <NoImageNote />}
      {p.locked && <LockedNote />}
      <Switch label="縦横比を固定" checked={p.aspectLock} onChange={p.onAspectLock} disabled={disabled} testId="aspect-lock" />
      <SliderRow
        label="横方向"
        min={Math.round(MIN_STRETCH * 100)}
        max={Math.round(MAX_STRETCH * 100)}
        value={Math.round(t.stretchX * 100)}
        onChange={(v) => p.onStretch('x', v / 100)}
        format={() => pct(t.stretchX)}
        disabled={disabled || p.aspectLock}
        testId="stretch-x"
      />
      <SliderRow
        label="縦方向"
        min={Math.round(MIN_STRETCH * 100)}
        max={Math.round(MAX_STRETCH * 100)}
        value={Math.round(t.stretchY * 100)}
        onChange={(v) => p.onStretch('y', v / 100)}
        format={() => pct(t.stretchY)}
        disabled={disabled || p.aspectLock}
        testId="stretch-y"
      />
      {p.aspectLock && <Note>横方向・縦方向だけを伸縮するには「縦横比を固定」をオフにしてください。</Note>}
      <div className="btn-row">
        <Btn
          icon="shape"
          onClick={() => p.onKeystoneEdit(!p.keystoneEdit)}
          active={p.keystoneEdit}
          disabled={disabled}
          testId="keystone-toggle"
        >
          {p.keystoneEdit ? '台形補正を終了' : '4点で台形補正'}
        </Btn>
        <Btn icon="reset" onClick={p.onResetKeystone} disabled={disabled || !hasKeystone(t.corners)}>
          台形補正リセット
        </Btn>
        <Btn icon="reset" onClick={p.onResetShape} disabled={disabled}>
          形状リセット
        </Btn>
      </div>
      {p.keystoneEdit && <Note>画像の四隅の丸いハンドルをドラッグして形を合わせます。補正中は画像の移動・拡大はできません。</Note>}
    </div>
  );
}

/* ---------- 基準写真（位置合わせ用ゴースト） ---------- */
export function ReferencePanel(p: {
  hasReference: boolean;
  cameraLive: boolean;
  visible: boolean;
  opacity: number;
  blend: 'normal' | 'difference';
  onCapture: () => void;
  onLoad: () => void;
  onVisible: (v: boolean) => void;
  onOpacity: (v: number) => void;
  onBlend: (b: 'normal' | 'difference') => void;
  onClear: () => void;
}) {
  const disabled = !p.hasReference;
  return (
    <div className="panel-body">
      <div className="btn-row">
        <Btn icon="camera" onClick={p.onCapture} disabled={!p.cameraLive} testId="ref-capture">
          {p.hasReference ? '撮り直す' : '今の映像を基準に撮影'}
        </Btn>
        <Btn icon="image" onClick={p.onLoad} testId="ref-load">
          写真から読み込む
        </Btn>
      </div>
      {!p.cameraLive && !p.hasReference && <Note>撮影するにはカメラを起動してください。</Note>}
      <Switch label="基準写真を表示" checked={p.visible} onChange={p.onVisible} disabled={disabled} testId="ref-visible" />
      <Segmented
        label="表示方法"
        value={p.blend}
        onChange={p.onBlend}
        disabled={disabled}
        options={[
          { value: 'normal', label: '半透明' },
          { value: 'difference', label: '差分（ズレが光る）' },
        ]}
      />
      <SliderRow
        label="透明度"
        min={0}
        max={100}
        value={p.opacity}
        onChange={p.onOpacity}
        format={(v) => `${v}%`}
        disabled={disabled || p.blend === 'difference'}
        testId="ref-opacity"
      />
      <Btn icon="close" onClick={p.onClear} disabled={disabled} testId="ref-clear">
        基準写真を削除
      </Btn>
      <Note>
        シューズにデザインを合わせた状態で撮影しておくと、iPhone やシューズが動いても、ライブ映像のシューズを基準写真に重ねるように戻すだけでデザインの位置を復元できます。「差分」ではぴったり重なると暗くなり、ズレた部分が明るく光ります。写真は端末のメモリ内だけで扱い、保存・送信しません。
      </Note>
    </div>
  );
}

/* ---------- 設定 ---------- */
const WAKE_TEXT: Record<WakeLockStatus, string> = {
  unsupported: '非対応',
  off: 'オフ',
  idle: '待機中（カメラ起動または画面タップで開始）',
  pending: '開始中…',
  active: '画面維持中',
  released: '解除されました（画面をタップで再開）',
  error: '開始できませんでした',
};

export function SettingsPanel(p: {
  wakeEnabled: boolean;
  wakeStatus: WakeLockStatus;
  wakeError: string | null;
  onWakeEnabled: (v: boolean) => void;
  onWakeRetry: () => void;
  onShowWakeGuide: () => void;
  resolution: Resolution;
  onResolution: (r: Resolution) => void;
  fit: FitMode;
  onFit: (f: FitMode) => void;
  mirrorFront: boolean;
  onMirrorFront: (v: boolean) => void;
  focusWithLock: boolean;
  onFocusWithLock: (v: boolean) => void;
  onResetAll: () => void;
  onShowInstall: () => void;
  hasImage: boolean;
  onClearImage: () => void;
}) {
  return (
    <div className="panel-body">
      <h3 className="panel-section">画面維持（スリープ防止）</h3>
      <Switch
        label="画面を消灯させない"
        checked={p.wakeEnabled}
        onChange={p.onWakeEnabled}
        disabled={p.wakeStatus === 'unsupported'}
        testId="wake-toggle"
      />
      <p className={`wake-status wake-${p.wakeStatus}`} data-testid="wake-status-text">
        状態：{WAKE_TEXT[p.wakeStatus]}
      </p>
      {p.wakeError && <Note tone="warn">{p.wakeError}</Note>}
      <div className="btn-row">
        {(p.wakeStatus === 'error' || p.wakeStatus === 'released' || p.wakeStatus === 'idle') && (
          <Btn icon="sun" onClick={p.onWakeRetry}>
            画面維持を開始
          </Btn>
        )}
        <Btn icon="info" onClick={p.onShowWakeGuide}>
          自動ロックの設定方法
        </Btn>
      </div>

      <h3 className="panel-section">カメラ</h3>
      <Segmented
        label="解像度"
        value={p.resolution}
        onChange={p.onResolution}
        options={[
          { value: 'low', label: '省電力 720p' },
          { value: 'high', label: '標準 1080p' },
          { value: 'max', label: '最高 4K' },
        ]}
      />
      <Segmented
        label="映像の表示"
        value={p.fit}
        onChange={p.onFit}
        options={[
          { value: 'cover', label: '画面いっぱい' },
          { value: 'contain', label: '映像全体を表示' },
        ]}
      />
      <Switch label="前面カメラを鏡像で表示" checked={p.mirrorFront} onChange={p.onMirrorFront} />
      <Switch
        label="位置固定と同時にピントも固定"
        checked={p.focusWithLock}
        onChange={p.onFocusWithLock}
        testId="focus-with-lock"
      />

      <h3 className="panel-section">その他</h3>
      <div className="btn-row">
        <Btn icon="reset" onClick={p.onResetAll} testId="reset-all">
          全設定リセット
        </Btn>
        <Btn icon="close" onClick={p.onClearImage} disabled={!p.hasImage}>
          画像を閉じる
        </Btn>
        <Btn icon="share" onClick={p.onShowInstall}>
          ホーム画面に追加
        </Btn>
      </div>
      <Note>
        画像・カメラ映像・編集内容は端末のメモリ内だけで扱い、外部送信・保存は一切しません。アプリを閉じると消去されます。
      </Note>
      <p className="app-version">SHOE TRACE v{__APP_VERSION__}</p>
    </div>
  );
}
