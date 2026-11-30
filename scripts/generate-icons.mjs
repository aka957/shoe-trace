// public/icon.svg から PNG アイコンを生成する（開発時に一度だけ実行。成果物はリポジトリに含める）
// 使い方: npm run icons   ※ playwright-core と Chromium が必要
import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync(new URL('../public/icon.svg', import.meta.url), 'utf8');
const targets = [
  { file: 'icon-192.png', size: 192, pad: 0 },
  { file: 'icon-512.png', size: 512, pad: 0 },
  { file: 'apple-touch-icon.png', size: 180, pad: 0, square: true },
  { file: 'icon-maskable-512.png', size: 512, pad: 0.12, square: true },
];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  const inner = Math.round(t.size * (1 - t.pad * 2));
  const body = t.square ? svg.replace('rx="112"', 'rx="0"') : svg;
  await page.setContent(
    `<html><body style="margin:0;background:${t.square ? '#0b0d10' : 'transparent'};display:grid;place-items:center;width:${t.size}px;height:${t.size}px">
     <div style="width:${inner}px;height:${inner}px">${body.replace('<svg ', `<svg width="${inner}" height="${inner}" `)}</div></body></html>`,
  );
  const buf = await page.screenshot({ omitBackground: !t.square });
  writeFileSync(new URL(`../public/${t.file}`, import.meta.url), buf);
  console.log('generated', t.file);
}
await browser.close();
