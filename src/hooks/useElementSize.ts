import { useEffect, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

/** 要素のサイズを ResizeObserver で追跡する */
export function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setSize((s) => (s.width === r.width && s.height === r.height ? s : { width: r.width, height: r.height }));
    };
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    // 同じフレーム内で再描画し、全画面切替時などにデザインが一瞬ずれて見えるのを防ぐ
    const ro = new ResizeObserver(() => flushSync(update));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
