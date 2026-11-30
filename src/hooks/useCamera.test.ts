import { describe, expect, it, vi } from 'vitest';
import { classifyError, readCaps, stopStream } from './useCamera';

describe('useCamera helpers', () => {
  it('権限拒否エラーを判定', () => {
    expect(classifyError(new DOMException('x', 'NotAllowedError')).kind).toBe('denied');
    expect(classifyError(new DOMException('x', 'NotFoundError')).kind).toBe('notfound');
    expect(classifyError(new DOMException('x', 'NotReadableError')).kind).toBe('inuse');
    expect(classifyError(new Error('?')).kind).toBe('unknown');
  });

  it('非対応の機能（ズーム等）は null / false になる', () => {
    const track = { getCapabilities: () => ({ width: { min: 1, max: 100 } }) } as unknown as MediaStreamTrack;
    expect(readCaps(track)).toEqual({ zoom: null, torch: false, focusModes: [], focusDistance: null });
    const noApi = {} as MediaStreamTrack;
    expect(readCaps(noApi).zoom).toBeNull();
  });

  it('対応している機能は取得できる', () => {
    const track = {
      getCapabilities: () => ({ zoom: { min: 1, max: 5, step: 0.1 }, torch: true, focusMode: ['continuous', 'manual'] }),
    } as unknown as MediaStreamTrack;
    const caps = readCaps(track);
    expect(caps.zoom).toEqual({ min: 1, max: 5, step: 0.1 });
    expect(caps.torch).toBe(true);
    expect(caps.focusModes).toContain('manual');
  });

  it('stopStream はすべてのトラックを停止する', () => {
    const t1 = { stop: vi.fn(), onended: null };
    const t2 = { stop: vi.fn(), onended: null };
    stopStream({ getTracks: () => [t1, t2] } as unknown as MediaStream);
    expect(t1.stop).toHaveBeenCalled();
    expect(t2.stop).toHaveBeenCalled();
    expect(() => stopStream(null)).not.toThrow();
  });
});
