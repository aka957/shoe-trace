import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

class FakeSentinel extends EventTarget {
  released = false;
  type = 'screen' as const;
  onrelease = null;
  async release() {
    if (this.released) return;
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

let visibility: DocumentVisibilityState = 'visible';
const sentinels: FakeSentinel[] = [];
let failNext: string | null = null;
const request = vi.fn(async () => {
  if (failNext) {
    const name = failNext;
    failNext = null;
    throw new DOMException('fail', name);
  }
  const s = new FakeSentinel();
  sentinels.push(s);
  return s;
});

function setVisibility(v: DocumentVisibilityState) {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  visibility = 'visible';
  sentinels.length = 0;
  failNext = null;
  request.mockClear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
});

afterEach(() => {
  cleanup();
  // @ts-expect-error テスト用に削除
  delete navigator.wakeLock;
});

describe('useWakeLock', () => {
  it('初期値は ON・ユーザー操作まで取得しない', () => {
    const { result } = renderHook(() => useWakeLock(true));
    expect(result.current.enabled).toBe(true);
    expect(result.current.status).toBe('idle');
    expect(request).not.toHaveBeenCalled();
  });

  it('request で取得成功 → active', async () => {
    const { result } = renderHook(() => useWakeLock(true));
    await act(async () => {
      expect(await result.current.request()).toBe(true);
    });
    expect(result.current.status).toBe('active');
    expect(request).toHaveBeenCalledWith('screen');
  });

  it('取得失敗を正しく判定し、エラーメッセージを出す', async () => {
    failNext = 'NotAllowedError';
    const { result } = renderHook(() => useWakeLock(true));
    await act(async () => {
      expect(await result.current.request()).toBe(false);
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorMessage).toMatch(/許可/);
  });

  it('OS による解除で released になり、表示復帰時に再取得する', async () => {
    const { result } = renderHook(() => useWakeLock(true));
    await act(async () => {
      await result.current.request();
    });
    // バックグラウンドへ → OS が解除
    await act(async () => {
      visibility = 'hidden';
      await sentinels[0].release();
      setVisibility('hidden');
    });
    expect(result.current.status).toBe('released');
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => {
      setVisibility('visible');
    });
    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('active');
  });

  it('OFF にすると解除し、表示復帰でも再取得しない', async () => {
    const { result } = renderHook(() => useWakeLock(true));
    await act(async () => {
      await result.current.request();
    });
    await act(async () => {
      result.current.setEnabled(false);
    });
    expect(sentinels[0].released).toBe(true);
    expect(result.current.status).toBe('off');
    await act(async () => {
      setVisibility('hidden');
      setVisibility('visible');
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('OFF→ON の切替操作で再取得する', async () => {
    const { result } = renderHook(() => useWakeLock(true));
    await act(async () => result.current.setEnabled(false));
    await act(async () => result.current.setEnabled(true));
    expect(result.current.status).toBe('active');
  });

  it('アンマウント時に解除する', async () => {
    const { result, unmount } = renderHook(() => useWakeLock(true));
    await act(async () => {
      await result.current.request();
    });
    unmount();
    expect(sentinels[0].released).toBe(true);
  });

  it('非対応ブラウザでは unsupported', () => {
    // @ts-expect-error テスト用に削除
    delete navigator.wakeLock;
    const { result } = renderHook(() => useWakeLock(true));
    expect(result.current.supported).toBe(false);
    expect(result.current.status).toBe('unsupported');
  });
});
