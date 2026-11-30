import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type Facing = 'environment' | 'user';
export type CameraStatus = 'idle' | 'starting' | 'live' | 'error';
export type CameraErrorKind =
  | 'denied'
  | 'notfound'
  | 'inuse'
  | 'insecure'
  | 'unsupported'
  | 'ended'
  | 'unknown';
export type Resolution = 'low' | 'high' | 'max';

export interface CameraError {
  kind: CameraErrorKind;
  message: string;
}

export interface RangeCap {
  min: number;
  max: number;
  step: number;
}

export interface CameraCaps {
  zoom: RangeCap | null;
  torch: boolean;
  focusModes: string[];
  focusDistance: RangeCap | null;
}

export interface CameraSettings {
  zoom?: number;
  torch?: boolean;
  focusMode?: string;
  focusDistance?: number;
}

const NO_CAPS: CameraCaps = { zoom: null, torch: false, focusModes: [], focusDistance: null };

const RES: Record<Resolution, { width: number; height: number }> = {
  low: { width: 1280, height: 720 },
  high: { width: 1920, height: 1080 },
  max: { width: 3840, height: 2160 },
};

// ブラウザ標準の型定義に含まれない拡張（zoom / torch / focus）を扱うための型
type ExtCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
  focusMode?: string[];
  focusDistance?: { min: number; max: number; step?: number };
};
type ExtSettings = MediaTrackSettings & CameraSettings;

function toRange(r?: { min: number; max: number; step?: number }): RangeCap | null {
  if (!r || typeof r.min !== 'number' || typeof r.max !== 'number' || r.max <= r.min) return null;
  return { min: r.min, max: r.max, step: r.step && r.step > 0 ? r.step : (r.max - r.min) / 100 };
}

export function readCaps(track: MediaStreamTrack): CameraCaps {
  if (typeof track.getCapabilities !== 'function') return NO_CAPS;
  try {
    const c = track.getCapabilities() as ExtCapabilities;
    return {
      zoom: toRange(c.zoom),
      torch: c.torch === true,
      focusModes: Array.isArray(c.focusMode) ? c.focusMode : [],
      focusDistance: toRange(c.focusDistance),
    };
  } catch {
    return NO_CAPS;
  }
}

export type FocusLockResult = 'locked' | 'unsupported' | 'failed' | 'nocamera';

/**
 * ピントを固定するための制約を決める（純粋関数）。
 * 1. 手動フォーカス＋距離指定に対応 → 現在のピント距離のまま manual に固定
 * 2. 手動フォーカスのみ対応 → manual（現在位置で止まる実装が多い）
 * 3. single-shot に対応 → 一度合わせた位置で止める
 * いずれも非対応なら null（固定できない）
 */
export function planFocusLock(caps: CameraCaps, currentDistance?: number): Record<string, unknown> | null {
  if (caps.focusModes.includes('manual')) {
    if (caps.focusDistance && typeof currentDistance === 'number') {
      return { focusMode: 'manual', focusDistance: currentDistance };
    }
    return { focusMode: 'manual' };
  }
  if (caps.focusModes.includes('single-shot')) return { focusMode: 'single-shot' };
  return null;
}

/** ピント固定の解除（オートフォーカスへ戻す）制約 */
export function planFocusUnlock(caps: CameraCaps): Record<string, unknown> | null {
  return caps.focusModes.includes('continuous') ? { focusMode: 'continuous' } : null;
}

export function classifyError(err: unknown): CameraError {
  const name = (err as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return { kind: 'denied', message: 'カメラへのアクセスが許可されていません。' };
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return { kind: 'notfound', message: '利用できるカメラが見つかりませんでした。' };
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return {
        kind: 'inuse',
        message: 'カメラを起動できませんでした。他のアプリがカメラを使用中の可能性があります。',
      };
    default:
      return { kind: 'unknown', message: 'カメラの起動中にエラーが発生しました。' };
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => {
    t.onended = null;
    t.stop();
  });
}

export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [facing, setFacing] = useState<Facing>('environment');
  const [error, setError] = useState<CameraError | null>(null);
  const [caps, setCaps] = useState<CameraCaps>(NO_CAPS);
  const [settings, setSettings] = useState<CameraSettings>({});
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(null);
  const [focusLocked, setFocusLocked] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const requestId = useRef(0);

  const release = useCallback(() => {
    stopStream(streamRef.current);
    streamRef.current = null;
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.srcObject = null;
    }
    setCaps(NO_CAPS);
    setSettings({});
    setFocusLocked(false);
  }, [videoRef]);

  const stop = useCallback(() => {
    requestId.current++;
    release();
    setStatus('idle');
  }, [release]);

  const start = useCallback(
    async (nextFacing: Facing = facing, resolution: Resolution = 'high') => {
      const id = ++requestId.current;
      setError(null);
      if (!window.isSecureContext) {
        setStatus('error');
        setError({ kind: 'insecure', message: 'カメラは HTTPS 接続でのみ利用できます。' });
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setError({ kind: 'unsupported', message: 'このブラウザはカメラ機能に対応していません。' });
        return;
      }
      // iPhone では同時に1つのカメラしか開けないため、先に既存のトラックを停止する
      release();
      setStatus('starting');
      setFacing(nextFacing);
      const size = RES[resolution];
      let stream: MediaStream;
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: { ideal: nextFacing },
              width: { ideal: size.width },
              height: { ideal: size.height },
            },
          });
        } catch (e) {
          // 解像度指定で失敗した場合は最小限の条件で再試行
          const n = (e as { name?: string } | null)?.name;
          if (n === 'OverconstrainedError' || n === 'NotReadableError') {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: false,
              video: { facingMode: { ideal: nextFacing } },
            });
          } else {
            throw e;
          }
        }
      } catch (e) {
        if (id !== requestId.current) return;
        setStatus('error');
        setError(classifyError(e));
        return;
      }
      if (id !== requestId.current) {
        // 待機中に停止・再要求された場合は破棄
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track) {
        track.onended = () => {
          if (streamRef.current !== stream) return;
          release();
          setStatus('error');
          setError({ kind: 'ended', message: 'カメラが停止されました。もう一度起動してください。' });
        };
        setCaps(readCaps(track));
        const s = track.getSettings() as ExtSettings;
        setSettings({
          zoom: s.zoom,
          torch: s.torch,
          focusMode: s.focusMode,
          focusDistance: s.focusDistance,
        });
      }
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        try {
          await v.play();
        } catch {
          /* 自動再生がブロックされても muted + playsInline なら通常は再生される */
        }
      }
      if (id === requestId.current) setStatus('live');
    },
    [facing, release, videoRef],
  );

  const applyAdvanced = useCallback(async (c: Record<string, unknown>) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return false;
    try {
      await track.applyConstraints({ advanced: [c as MediaTrackConstraintSet] });
      const s = track.getSettings() as ExtSettings;
      setSettings({ zoom: s.zoom, torch: s.torch, focusMode: s.focusMode, focusDistance: s.focusDistance });
      return true;
    } catch {
      return false;
    }
  }, []);

  const setZoom = useCallback((zoom: number) => applyAdvanced({ zoom }), [applyAdvanced]);
  const setTorch = useCallback((torch: boolean) => applyAdvanced({ torch }), [applyAdvanced]);
  const setFocusMode = useCallback((focusMode: string) => applyAdvanced({ focusMode }), [applyAdvanced]);
  const setFocusDistance = useCallback(
    (focusDistance: number) => applyAdvanced({ focusMode: 'manual', focusDistance }),
    [applyAdvanced],
  );

  /** 現在のピント位置で固定する（ブラウザ・端末が対応している場合のみ） */
  const lockFocus = useCallback(async (): Promise<FocusLockResult> => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return 'nocamera';
    const current = track.getSettings() as ExtSettings;
    const plan = planFocusLock(readCaps(track), current.focusDistance);
    if (!plan) return 'unsupported';
    const ok = await applyAdvanced(plan);
    if (ok) setFocusLocked(true);
    return ok ? 'locked' : 'failed';
  }, [applyAdvanced]);

  /** ピント固定を解除してオートフォーカスに戻す */
  /** 戻り値: オートフォーカスに戻ったか（端末が状態を報告しない場合は true 扱い） */
  const unlockFocus = useCallback(async (): Promise<boolean> => {
    const track = streamRef.current?.getVideoTracks()[0];
    const plan = track ? planFocusUnlock(readCaps(track)) : null;
    if (plan) await applyAdvanced(plan);
    setFocusLocked(false);
    if (!track || !plan) return true;
    const mode = (track.getSettings() as ExtSettings).focusMode;
    return mode === undefined || mode === 'continuous';
  }, [applyAdvanced]);

  // 映像サイズ（縦横比）の追跡。端末の回転でも変わる。
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const update = () => {
      if (v.videoWidth && v.videoHeight) setVideoSize({ width: v.videoWidth, height: v.videoHeight });
    };
    v.addEventListener('loadedmetadata', update);
    v.addEventListener('resize', update);
    return () => {
      v.removeEventListener('loadedmetadata', update);
      v.removeEventListener('resize', update);
    };
  }, [videoRef]);

  // アプリ終了時にカメラを確実に解放
  useEffect(() => {
    const onPageHide = () => {
      requestId.current++;
      if (!streamRef.current) return;
      stopStream(streamRef.current);
      streamRef.current = null;
      setStatus('idle');
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      requestId.current++;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  return {
    status,
    facing,
    error,
    caps,
    settings,
    videoSize,
    start,
    stop,
    setZoom,
    setTorch,
    setFocusMode,
    setFocusDistance,
    focusLocked,
    lockFocus,
    unlockFocus,
    clearError: () => setError(null),
  };
}
