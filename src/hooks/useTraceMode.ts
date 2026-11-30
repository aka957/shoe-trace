import { useCallback, useEffect, useState } from 'react';

/**
 * 全画面トレースモード。
 * 操作パネルを隠してカメラ映像を最大表示する（CSS による疑似全画面）。
 * Fullscreen API が使える環境（iPad / PC 等）では、あわせて本物の全画面表示も要求する。
 * iPhone の Safari は要素の全画面表示に非対応のため、CSS のみで動作する。
 */
type FsDoc = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

export function fullscreenApiAvailable(): boolean {
  const d = document as FsDoc;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

function currentFsElement(): Element | null {
  const d = document as FsDoc;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

export function useTraceMode() {
  const [active, setActive] = useState(false);
  const [nativeFs, setNativeFs] = useState(false);

  const enter = useCallback(async () => {
    setActive(true);
    if (!fullscreenApiAvailable() || currentFsElement()) return;
    const el = document.documentElement as FsEl;
    try {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
    } catch {
      /* 失敗しても CSS の疑似全画面で継続 */
    }
  }, []);

  const exit = useCallback(async () => {
    setActive(false);
    if (!currentFsElement()) return;
    const d = document as FsDoc;
    try {
      if (d.exitFullscreen) await d.exitFullscreen();
      else if (d.webkitExitFullscreen) await d.webkitExitFullscreen();
    } catch {
      /* noop */
    }
  }, []);

  useEffect(() => {
    const onChange = () => setNativeFs(!!currentFsElement());
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, []);

  return { active, nativeFs, enter, exit };
}
