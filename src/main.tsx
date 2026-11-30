import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// iOS Safari のピンチによるページ拡大・ダブルタップズームを防止
// （アプリ内のピンチ操作はステージ上で Pointer Events として処理する）
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener(
  'touchmove',
  (e) => {
    // パネル内のスクロールは許可し、それ以外のページスクロール（バウンス）を防止
    const target = e.target as HTMLElement | null;
    if (target?.closest('.panel, .sheet, .toolbar')) return;
    e.preventDefault();
  },
  { passive: false },
);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Service Worker（アプリ本体のオフラインキャッシュのみ）
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* 登録失敗時もアプリはオンラインで動作する */
    });
  });
}
