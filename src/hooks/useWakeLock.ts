import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Screen Wake Lock API による画面消灯防止。
 *
 * - enabled: ユーザー設定（初期値 ON）
 * - 取得はユーザー操作（カメラ起動ボタン等）を起点に request() を呼ぶ
 * - visibilitychange で画面に戻った際は自動で再取得を試みる
 * - OS / ブラウザ側で解除された場合（release イベント）も状態を更新する
 */
export type WakeLockStatus =
  | 'unsupported' // API 非対応
  | 'off' // ユーザーが OFF にしている
  | 'idle' // ON だがまだ取得していない（ユーザー操作待ち）
  | 'pending' // 取得中
  | 'active' // 画面維持中
  | 'released' // OS 等により解除された（再取得待ち）
  | 'error'; // 取得失敗

export function isWakeLockSupported(): boolean {
  return typeof navigator !== 'undefined' && 'wakeLock' in navigator && !!navigator.wakeLock;
}

export function useWakeLock(initialEnabled = true) {
  const supported = isWakeLockSupported();
  const [enabled, setEnabledState] = useState(initialEnabled);
  const [status, setStatus] = useState<WakeLockStatus>(
    !supported ? 'unsupported' : initialEnabled ? 'idle' : 'off',
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const enabledRef = useRef(initialEnabled);
  /** ユーザー操作で一度でも要求されたか（それ以降は表示復帰時に自動再取得する） */
  const wantedRef = useRef(false);
  const pendingRef = useRef<Promise<boolean> | null>(null);

  const releaseLock = useCallback(async () => {
    const s = sentinelRef.current;
    sentinelRef.current = null;
    if (s && !s.released) {
      try {
        await s.release();
      } catch {
        /* 既に解除済み */
      }
    }
  }, []);

  const acquire = useCallback(async (): Promise<boolean> => {
    if (!supported || !enabledRef.current) return false;
    if (sentinelRef.current && !sentinelRef.current.released) {
      setStatus('active');
      return true;
    }
    if (document.visibilityState !== 'visible') return false;
    if (pendingRef.current) return pendingRef.current;
    setStatus('pending');
    const p = (async () => {
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        if (!enabledRef.current) {
          // 取得待ちの間に OFF にされた
          await sentinel.release().catch(() => undefined);
          setStatus('off');
          return false;
        }
        sentinelRef.current = sentinel;
        sentinel.addEventListener('release', () => {
          if (sentinelRef.current === sentinel) sentinelRef.current = null;
          // ユーザー操作による OFF 以外での解除（タブ切替・OS・省電力モード等）
          if (enabledRef.current) setStatus('released');
        });
        setErrorMessage(null);
        setStatus('active');
        return true;
      } catch (e) {
        const name = (e as { name?: string } | null)?.name ?? '';
        setErrorMessage(
          name === 'NotAllowedError'
            ? '画面維持の許可が得られませんでした（低電力モード中や、ブラウザの制限の可能性があります）。'
            : '画面維持を開始できませんでした。',
        );
        setStatus('error');
        return false;
      } finally {
        pendingRef.current = null;
      }
    })();
    pendingRef.current = p;
    return p;
  }, [supported]);

  /** ユーザー操作を起点に呼び出す */
  const request = useCallback(async () => {
    wantedRef.current = true;
    return acquire();
  }, [acquire]);

  const setEnabled = useCallback(
    (on: boolean) => {
      enabledRef.current = on;
      setEnabledState(on);
      if (!supported) return;
      if (on) {
        wantedRef.current = true;
        // ON 切替自体がユーザー操作なので、その場で取得を試みる
        void acquire();
      } else {
        void releaseLock();
        setErrorMessage(null);
        setStatus('off');
      }
    },
    [acquire, releaseLock, supported],
  );

  useEffect(() => {
    if (!supported) return;
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && enabledRef.current && wantedRef.current) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // bfcache から復帰した場合
    window.addEventListener('pageshow', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onVisibility);
      void releaseLock();
    };
  }, [acquire, releaseLock, supported]);

  return { supported, enabled, status, errorMessage, request, setEnabled };
}
