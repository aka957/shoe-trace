// E2E テスト（Chromium の疑似カメラを使用）
// 使い方: npm run test:e2e
//   事前に `npx playwright install chromium`（または CHROMIUM_PATH で Chrome のパスを指定）
// iPhone Safari 固有の挙動（Wake Lock の実効性、HEIC、ホーム画面起動など）はここでは検証できないため、
// docs/DEVICE_CHECKLIST.md の実機チェックリストで確認すること。
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 4318;
const ORIGIN = `http://localhost:${PORT}`;
const BASE = `${ORIGIN}/`;
const SHOT_DIR = new URL('../docs/screenshots/', import.meta.url);
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (e) {
    results.push({ name, ok: false, error: String(e?.message ?? e) });
    console.log(`  ✗ ${name}\n      ${String(e?.message ?? e).split('\n')[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// ---- プレビューサーバー起動 ----
const viteBin = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
const server = spawn(process.execPath, [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', 'localhost'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('preview server timeout')), 20000);
  server.stdout.on('data', (d) => {
    if (String(d).includes(String(PORT))) {
      clearTimeout(t);
      resolve();
    }
  });
  server.on('exit', (c) => reject(new Error(`preview exited ${c}`)));
});

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});

/** 外部通信の監視：同一オリジン以外へのリクエストを記録 */
function watchRequests(page) {
  const external = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(ORIGIN) && !u.startsWith('blob:') && !u.startsWith('data:')) external.push(u);
  });
  return external;
}

/** Object URL の生成・解放数を記録（メモリリーク検査） */
const urlCounterScript = () => {
  const c = { created: 0, revoked: 0 };
  window.__urlCount = c;
  const oc = URL.createObjectURL.bind(URL);
  const or = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = (o) => {
    c.created++;
    return oc(o);
  };
  URL.revokeObjectURL = (u) => {
    c.revoked++;
    return or(u);
  };
};

/** テスト用デザイン画像（左半分：透明、右上：白、右下：黒の文字状） */
async function makeTestPng(page) {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 200;
    c.height = 100;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 200, 100);
    g.fillStyle = '#ffffff';
    g.fillRect(100, 0, 100, 100);
    g.fillStyle = '#d01010';
    g.fillRect(140, 40, 20, 20);
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

const designPixelAlpha = (page, x, y) =>
  page.evaluate(
    ([x, y]) => {
      const c = document.querySelector('[data-testid=design-canvas]');
      return c.getContext('2d').getImageData(x, y, 1, 1).data[3];
    },
    [x, y],
  );

/** パネル開閉などによるレイアウト変更（ResizeObserver）の反映を待つ */
const settle = (page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));

/** パネルを開く（既に開いていれば何もしない。ツールの再タップは閉じる動作のため） */
async function openPanel(page, id) {
  if ((await page.getByTestId(`panel-${id}`).count()) === 0) await page.getByTestId(`tool-${id}`).click();
  await page.getByTestId(`panel-${id}`).waitFor();
  await settle(page);
}

const wrapperTransform = (page) =>
  page.evaluate(() => document.querySelector('.design-wrapper')?.style.transform ?? '');

/** デザイン中心の、映像コンテンツ枠に対する正規化座標 */
const normalizedCenter = (page) =>
  page.evaluate(() => {
    const v = document.querySelector('video');
    const r = v.getBoundingClientRect();
    const s = Math.max(r.width / v.videoWidth, r.height / v.videoHeight); // cover
    const bw = v.videoWidth * s;
    const bh = v.videoHeight * s;
    const bl = r.left + (r.width - bw) / 2;
    const bt = r.top + (r.height - bh) / 2;
    const d = document.querySelector('[data-testid=design-canvas]').getBoundingClientRect();
    return {
      x: (d.left + d.width / 2 - bl) / bw,
      y: (d.top + d.height / 2 - bt) / bh,
      w: d.width / bw,
    };
  });

try {
  console.log('\nE2E: メインシナリオ（iPhone 縦画面相当 390x844）');
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    permissions: ['camera'],
  });
  await ctx.addInitScript(urlCounterScript);
  const page = await ctx.newPage();
  const external = watchRequests(page);
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  await page.goto(BASE);

  await check('初期画面（空状態）が表示される', async () => {
    await page.getByTestId('empty-camera').waitFor({ timeout: 5000 });
    await page.screenshot({ path: new URL('01-start.png', SHOT_DIR).pathname });
  });

  await check('カメラ起動（背面カメラ指定・映像表示・LIVE 表示）', async () => {
    await page.getByTestId('empty-camera').click();
    await page.getByTestId('camera-chip').filter({ hasText: 'LIVE' }).waitFor({ timeout: 8000 });
    const info = await page.evaluate(() => {
      const v = document.querySelector('video');
      const track = v.srcObject?.getVideoTracks()[0];
      return { w: v.videoWidth, h: v.videoHeight, state: track?.readyState, fit: getComputedStyle(v).objectFit };
    });
    assert(info.w > 0 && info.h > 0, `videoWidth=${info.w}`);
    assert(info.state === 'live', `track=${info.state}`);
    assert(info.fit === 'cover', `object-fit=${info.fit}（縦横比維持）`);
  });

  await check('画面維持の取得結果に応じた表示（失敗時は自動ロック設定を案内）', async () => {
    await page.waitForTimeout(500);
    const chip = await page.getByTestId('wake-chip').textContent();
    console.log(`      （Chromium headless での Wake Lock: ${chip}）`);
    const dialog = page.getByRole('dialog', { name: '画面の自動消灯について' });
    if (/失敗|非対応/.test(chip)) {
      await dialog.waitFor({ timeout: 3000 });
      assert(/自動ロック/.test(await dialog.textContent()), '代替手段の案内がない');
      await page.screenshot({ path: new URL('02-wake-guide.png', SHOT_DIR).pathname });
      await dialog.getByRole('button', { name: '閉じる' }).click();
    } else {
      assert(/画面維持中/.test(chip), chip);
      assert((await dialog.count()) === 0, '成功時に案内が出ている');
    }
  });

  await check('画像読み込み（透過PNG）・Object URL を解放', async () => {
    const png = await makeTestPng(page);
    await page.getByTestId('file-input').setInputFiles({ name: 'design.png', mimeType: 'image/png', buffer: png });
    await page.getByTestId('design-canvas').waitFor({ timeout: 5000 });
    await page.waitForFunction(() => document.querySelector('[data-testid=design-canvas]').width === 200);
    const c = await page.evaluate(() => window.__urlCount);
    assert(c.created >= 1 && c.created === c.revoked, `created=${c.created} revoked=${c.revoked}`);
  });

  await check('透過PNGの透明部分が維持される', async () => {
    await page.waitForTimeout(100);
    assert((await designPixelAlpha(page, 20, 50)) === 0, '透明部分の alpha が 0 でない');
    assert((await designPixelAlpha(page, 120, 10)) === 255, '白部分の alpha が 255 でない');
  });

  await check('透明度の初期値は 50%', async () => {
    const op = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.opacity);
    assert(op === '0.5', `opacity=${op}`);
  });

  await check('1本指ドラッグで移動', async () => {
    const before = await normalizedCenter(page);
    const box = await page.getByTestId('stage').boundingBox();
    const sx = box.x + box.width / 2;
    const sy = box.y + box.height / 2;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 40, sy + 30, { steps: 5 });
    await page.mouse.up();
    const after = await normalizedCenter(page);
    assert(after.x > before.x && after.y > before.y, `before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
  });

  await check('2本指ピンチで拡大・回転（タッチイベント）', async () => {
    const cdp = await ctx.newCDPSession(page);
    const box = await page.getByTestId('stage').boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const before = await normalizedCenter(page);
    const tp = (pts) => pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 2, radiusY: 2, force: 1 }));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[cx - 40, cy], [cx + 40, cy]]) });
    for (let i = 1; i <= 8; i++) {
      const r = 40 + i * 10;
      const a = (i / 8) * (Math.PI / 6); // 30度
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: tp([
          [cx - r * Math.cos(a), cy - r * Math.sin(a)],
          [cx + r * Math.cos(a), cy + r * Math.sin(a)],
        ]),
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const after = await normalizedCenter(page);
    const t = await wrapperTransform(page);
    const rot = Number(/rotate\(([-\d.]+)deg\)/.exec(t)?.[1]);
    // 回転すると外接矩形が変わるため幅比較はおおよそ
    assert(after.w > before.w * 1.5, `幅 ${before.w.toFixed(3)} → ${after.w.toFixed(3)}`);
    assert(rot > 20 && rot < 40, `rotation=${rot}`);
  });

  await check('回転リセット・サイズリセット・90度回転ボタン', async () => {
    await openPanel(page, 'rotate');
    await page.getByRole('button', { name: '回転リセット' }).click();
    assert(/rotate\(0deg\)/.test(await wrapperTransform(page)), 'reset 失敗');
    await page.getByTestId('rotate-90').click();
    assert(/rotate\(90deg\)/.test(await wrapperTransform(page)), '90度回転失敗');
    await page.getByTestId('rotate-plus').click();
    assert(/rotate\(91deg\)/.test(await wrapperTransform(page)), '1度回転失敗');
    await page.getByRole('button', { name: '回転リセット' }).click();
    await openPanel(page, 'size');
    await page.getByRole('button', { name: 'サイズリセット' }).click();
  });

  await check('位置の 1px 微調整', async () => {
    await openPanel(page, 'position');
    await settle(page);
    const t0 = await wrapperTransform(page);
    const x0 = Number(/translate3d\(([-\d.]+)px/.exec(t0)[1]);
    await page.getByTestId('nudge-right').click();
    const x1 = Number(/translate3d\(([-\d.]+)px/.exec(await wrapperTransform(page))[1]);
    assert(Math.abs(x1 - x0 - 1) < 0.01, `Δx=${x1 - x0}`);
  });

  await check('拡大・縮小ボタン', async () => {
    await openPanel(page, 'size');
    await settle(page);
    const w0 = await page.evaluate(() => document.querySelector('.design-wrapper').getBoundingClientRect().width);
    await page.getByTestId('size-plus').click();
    const w1 = await page.evaluate(() => document.querySelector('.design-wrapper').getBoundingClientRect().width);
    assert(w1 > w0, `${w0} → ${w1}`);
  });

  await check('透明度スライダー（リアルタイム反映）', async () => {
    await openPanel(page, 'opacity');
    await page.getByTestId('opacity-slider').fill('80');
    const op = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.opacity);
    assert(op === '0.8', `opacity=${op}`);
  });

  await check('表示・非表示の切り替え（位置は維持）', async () => {
    const t0 = await wrapperTransform(page);
    await page.getByTestId('tool-visible').click();
    const vis = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.visibility);
    assert(vis === 'hidden', vis);
    await page.getByTestId('tool-visible').click();
    assert((await wrapperTransform(page)) === t0, '非表示切替で位置が変化');
  });

  await check('左右反転・上下反転', async () => {
    await openPanel(page, 'flip');
    await page.getByTestId('flip-x').click();
    assert(/scale\(-1, 1\)/.test(await wrapperTransform(page)), '左右反転失敗');
    await page.getByTestId('flip-y').click();
    assert(/scale\(-1, -1\)/.test(await wrapperTransform(page)), '上下反転失敗');
    await page.getByTestId('flip-x').click();
    await page.getByTestId('flip-y').click();
  });

  await check('位置固定：ドラッグ・反転・サイズ操作が無効、透明度・表示切替は有効', async () => {
    await page.getByTestId('tool-lock').click();
    await page.getByTestId('lock-badge').filter({ hasText: '固定中' }).waitFor();
    await settle(page);
    const before = await normalizedCenter(page);
    const box = await page.getByTestId('stage').boundingBox();
    await page.mouse.move(box.x + 100, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 180, box.y + 160, { steps: 4 });
    await page.mouse.up();
    const after = await normalizedCenter(page);
    assert(after.x === before.x && after.y === before.y && after.w === before.w, `固定中にドラッグで移動した`);
    await openPanel(page, 'flip');
    assert(await page.getByTestId('flip-x').isDisabled(), '反転ボタンが有効');
    await openPanel(page, 'size');
    assert(await page.getByTestId('size-slider').isDisabled(), 'サイズスライダーが有効');
    await openPanel(page, 'opacity');
    await page.getByTestId('opacity-slider').fill('40');
    const op = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.opacity);
    assert(op === '0.4', '固定中に透明度が変更できない');
    assert(!(await page.getByTestId('tool-visible').isDisabled()), '固定中に表示切替が無効');
    await page.screenshot({ path: new URL('03-locked.png', SHOT_DIR).pathname });
    await page.getByTestId('lock-badge').click(); // ワンタップで解除
    await page.getByTestId('lock-badge').filter({ hasText: '固定' }).waitFor();
    assert(!(await page.getByTestId('lock-badge').textContent()).includes('固定中'), '解除できない');
  });

  await check('背景除去（白背景）ON/OFF・元画像に戻す', async () => {
    await openPanel(page, 'bg');
    await page.getByTestId('bg-toggle').check();
    await page.waitForTimeout(150);
    assert((await designPixelAlpha(page, 120, 10)) === 0, '白が透明化されない');
    assert((await designPixelAlpha(page, 150, 50)) === 255, '赤が消えた');
    assert((await designPixelAlpha(page, 20, 50)) === 0, '既存透明部分が変化');
    await page.getByRole('button', { name: '元画像に戻す' }).click();
    await page.waitForTimeout(150);
    assert((await designPixelAlpha(page, 120, 10)) === 255, '復元されない');
  });

  await check('縦横比固定 OFF で横方向のみ伸縮', async () => {
    await openPanel(page, 'shape');
    assert(await page.getByTestId('stretch-x').isDisabled(), '固定中なのに横スライダーが有効');
    await page.getByTestId('aspect-lock').uncheck();
    const r0 = await page.evaluate(() => {
      const s = document.querySelector('.design-wrapper').style;
      return { w: parseFloat(s.width), h: parseFloat(s.height) };
    });
    await page.getByTestId('stretch-x').fill('200');
    const r1 = await page.evaluate(() => {
      const s = document.querySelector('.design-wrapper').style;
      return { w: parseFloat(s.width), h: parseFloat(s.height) };
    });
    assert(Math.abs(r1.w / r0.w - 2) < 0.01 && Math.abs(r1.h - r0.h) < 0.01, JSON.stringify({ r0, r1 }));
    await page.getByRole('button', { name: '形状リセット' }).click();
  });

  await check('4点台形補正（ハンドルのドラッグ）', async () => {
    await page.getByTestId('keystone-toggle').click();
    const h = page.locator('.keystone-handle').first();
    const hb = await h.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 20, hb.y + hb.height / 2 + 10, { steps: 4 });
    await page.mouse.up();
    const m = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.transform);
    assert(m.startsWith('matrix3d') && m !== 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)', m);
    await page.screenshot({ path: new URL('04-keystone.png', SHOT_DIR).pathname });
    await page.getByRole('button', { name: '台形補正リセット' }).click();
    await page.getByTestId('keystone-toggle').click();
  });

  await check('一時停止（静止画）→ 静止中表示・映像停止 → ライブ復帰', async () => {
    await page.getByTestId('tool-freeze').click();
    await page.getByTestId('freeze-banner').waitFor();
    const paused = await page.evaluate(() => document.querySelector('video').paused);
    assert(paused, 'video が停止していない');
    const fc = await page.evaluate(() => {
      const c = document.querySelector('.freeze-canvas');
      return { w: c.width, vis: c.style.visibility };
    });
    assert(fc.w > 0 && fc.vis === 'visible', JSON.stringify(fc));
    // 静止中でも調整可能
    await openPanel(page, 'position');
    const t0 = await wrapperTransform(page);
    await page.getByTestId('nudge-down').click();
    assert((await wrapperTransform(page)) !== t0, '静止中に調整できない');
    await page.screenshot({ path: new URL('05-frozen.png', SHOT_DIR).pathname });
    await page.getByTestId('tool-freeze').click();
    await page.getByTestId('freeze-banner').waitFor({ state: 'detached' });
    const resumed = await page.evaluate(() => !document.querySelector('video').paused);
    assert(resumed, '映像が再開しない');
    const w = await page.evaluate(() => document.querySelector('.freeze-canvas').width);
    assert(w === 0, '静止画のメモリが解放されていない');
  });

  await check('基準写真：撮影→半透明表示→差分表示→全画面で切替→削除（メモリ解放）', async () => {
    await openPanel(page, 'reference');
    await page.getByTestId('ref-capture').click();
    const st = () =>
      page.evaluate(() => {
        const c = document.querySelector('[data-testid=reference-canvas]');
        return {
          w: c.width,
          h: c.height,
          vis: c.style.visibility,
          op: c.style.opacity,
          blend: c.style.mixBlendMode,
          alpha: c.width ? c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] : 0,
          video: [document.querySelector('video').videoWidth, document.querySelector('video').videoHeight],
        };
      });
    let s = await st();
    assert(s.w === s.video[0] && s.h === s.video[1], `撮影サイズ ${s.w}x${s.h} / 映像 ${s.video}`);
    assert(s.alpha === 255, '撮影内容が空');
    assert(s.vis === 'visible' && s.op === '0.4' && s.blend === 'normal', JSON.stringify(s));
    await page.getByTestId('ref-opacity').fill('70');
    assert((await st()).op === '0.7', '透明度が反映されない');
    await page.getByRole('radio', { name: '差分（ズレが光る）' }).click();
    s = await st();
    assert(s.blend === 'difference' && s.op === '1', JSON.stringify(s));
    assert(await page.getByTestId('ref-opacity').isDisabled(), '差分表示中に透明度が有効');
    await page.screenshot({ path: new URL('09-reference-diff.png', SHOT_DIR).pathname });
    await page.getByRole('radio', { name: '半透明' }).click();
    // 全画面でもワンタップで表示切替
    await page.getByTestId('tool-fullscreen').click();
    try {
      await page.getByTestId('trace-ref-toggle').click();
      assert((await st()).vis === 'hidden', '全画面で非表示にできない');
      await page.getByTestId('trace-ref-toggle').click();
      assert((await st()).vis === 'visible', '全画面で再表示できない');
    } finally {
      await page.getByTestId('trace-exit').click();
    }
    await openPanel(page, 'reference');
    await page.getByTestId('ref-clear').click();
    s = await st();
    assert(s.w === 0 && s.vis === 'hidden', `削除後 ${JSON.stringify(s)}`);
  });

  await check('基準写真：写真から読み込み（Object URL 解放）', async () => {
    const png = await makeTestPng(page);
    const before = await page.evaluate(() => ({ ...window.__urlCount }));
    await page.getByTestId('ref-file-input').setInputFiles({ name: 'ref.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('[data-testid=reference-canvas]').width === 200);
    const after = await page.evaluate(() => window.__urlCount);
    assert(after.created - before.created === after.revoked - before.revoked, JSON.stringify({ before, after }));
    await page.getByTestId('ref-clear').click();
  });

  await check('全画面トレースモード：パネル非表示・デザインの映像上の位置が維持される', async () => {
    await openPanel(page, 'opacity');
    await page.getByTestId('tool-opacity').click(); // パネルを閉じる
    await settle(page);
    const before = await normalizedCenter(page);
    await page.getByTestId('tool-fullscreen').click();
    await page.getByTestId('trace-exit').waitFor();
    try {
      assert((await page.locator('.toolbar').count()) === 0, 'ツールバーが表示されたまま');
      await settle(page);
      const stage = await page.getByTestId('stage').boundingBox();
      assert(stage.height >= 844 - 1 && stage.width >= 390 - 1, `stage=${stage.width}x${stage.height}`);
      const after = await normalizedCenter(page);
      for (const k of ['x', 'y', 'w']) assert(Math.abs(after[k] - before[k]) < 0.002, `${k}: ${before[k]} → ${after[k]}`);
      await page.screenshot({ path: new URL('06-trace-mode.png', SHOT_DIR).pathname });
    } finally {
      await page.getByTestId('trace-exit').click();
    }
    await page.locator('.toolbar').waitFor();
    await settle(page);
    const back = await normalizedCenter(page);
    assert(Math.abs(back.x - before.x) < 0.002, '復帰後に位置がずれた');
  });

  await check('横画面（844x390）：操作パネルが右側に配置され、位置が維持される', async () => {
    const before = await normalizedCenter(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(200);
    await settle(page);
    const controls = await page.locator('.controls').boundingBox();
    const stage = await page.getByTestId('stage').boundingBox();
    assert(controls.x >= stage.x + stage.width - 1, `controls.x=${controls.x} stage.right=${stage.x + stage.width}`);
    const after = await normalizedCenter(page);
    // 横向きでは疑似カメラの映像は回転しないため、映像に対する位置で比較
    assert(Math.abs(after.x - before.x) < 0.002 && Math.abs(after.y - before.y) < 0.002, '回転で位置がずれた');
    await openPanel(page, 'opacity');
    await page.screenshot({ path: new URL('07-landscape.png', SHOT_DIR).pathname });
    await page.setViewportSize({ width: 390, height: 844 });
  });

  await check('全設定リセット', async () => {
    await openPanel(page, 'settings');
    await page.getByTestId('reset-all').click();
    const t = await wrapperTransform(page);
    assert(/rotate\(0deg\) scale\(1, 1\)/.test(t), t);
    const op = await page.evaluate(() => document.querySelector('[data-testid=design-canvas]').style.opacity);
    assert(op === '0.5', op);
  });

  await check('画面維持：状態が表示され、OFF/ON を切り替えられる', async () => {
    const chip = await page.getByTestId('wake-chip').textContent();
    assert(/画面維持/.test(chip), chip);
    await page.getByTestId('wake-toggle').uncheck();
    await page.getByTestId('wake-chip').filter({ hasText: 'OFF' }).waitFor();
    await page.getByTestId('wake-toggle').check();
    await page.waitForTimeout(200);
    const text = await page.getByTestId('wake-status-text').textContent();
    console.log(`      （Chromium headless での Wake Lock 状態: ${text}）`);
    assert(!/オフ/.test(text), text);
  });

  await check('カメラ停止で MediaStreamTrack が停止される', async () => {
    await page.evaluate(() => {
      window.__track = document.querySelector('video').srcObject.getVideoTracks()[0];
    });
    await page.getByTestId('tool-camera').click();
    await page.getByTestId('camera-stop').click();
    const st = await page.evaluate(() => ({
      state: window.__track.readyState,
      src: document.querySelector('video').srcObject,
    }));
    assert(st.state === 'ended' && st.src === null, JSON.stringify(st));
  });

  await check('カメラ切り替えで旧トラックが停止される', async () => {
    await page.getByTestId('camera-start').click();
    await page.getByTestId('camera-chip').filter({ hasText: 'LIVE' }).waitFor({ timeout: 8000 });
    await page.evaluate(() => {
      window.__track = document.querySelector('video').srcObject.getVideoTracks()[0];
    });
    await page.getByTestId('camera-switch').click();
    await page.getByTestId('camera-chip').filter({ hasText: 'LIVE' }).waitFor({ timeout: 8000 });
    const st = await page.evaluate(() => ({
      old: window.__track.readyState,
      live: document.querySelector('video').srcObject.getVideoTracks().filter((t) => t.readyState === 'live').length,
    }));
    assert(st.old === 'ended' && st.live === 1, JSON.stringify(st));
  });

  await check('Service Worker 登録・アプリ本体のみキャッシュ', async () => {
    await page.evaluate(() => navigator.serviceWorker.ready);
    const keys = await page.evaluate(async () => {
      const out = [];
      for (const n of await caches.keys()) {
        const c = await caches.open(n);
        for (const r of await c.keys()) out.push(new URL(r.url).pathname);
      }
      return out;
    });
    assert(keys.length > 0, 'キャッシュが空');
    const bad = keys.filter((k) => !/^\/(|index\.html|assets\/.+\.(js|css)|icon.*|apple-touch-icon\.png|manifest\.webmanifest|boot-check\.js)$/.test(k));
    assert(bad.length === 0, `想定外のキャッシュ: ${bad.join(',')}`);
  });

  await check('コンソールエラーなし（オンライン操作中）', async () => {
    assert(consoleErrors.length === 0, consoleErrors.join(' | '));
  });

  await check('オフライン起動（2回目以降）', async () => {
    await ctx.setOffline(true);
    await page.reload();
    await page.getByTestId('empty-camera').waitFor({ timeout: 5000 });
    await ctx.setOffline(false);
  });

  await check('外部サーバーへの通信が発生していない', async () => {
    assert(external.length === 0, external.join(', '));
  });

  await ctx.close();

  // ---- カメラ権限拒否 ----
  console.log('\nE2E: カメラ権限拒否 / Wake Lock 非対応');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    Object.defineProperty(Navigator.prototype, 'wakeLock', { get: () => undefined, configurable: true });
    delete Navigator.prototype.wakeLock;
  });
  const page2 = await ctx2.newPage();
  await page2.goto(BASE);

  await check('カメラ権限拒否時に日本語の対処方法を表示', async () => {
    await page2.getByTestId('empty-camera').click();
    const dialog = page2.getByRole('dialog', { name: 'カメラを起動できません' });
    await dialog.waitFor({ timeout: 5000 });
    const text = await dialog.textContent();
    assert(/許可されていません/.test(text) && /Webサイトの設定/.test(text), text.slice(0, 80));
    await page2.screenshot({ path: new URL('08-camera-denied.png', SHOT_DIR).pathname });
    await dialog.getByRole('button', { name: '閉じる' }).click();
  });

  await check('Wake Lock 非対応時に「自動ロック → なし」を案内', async () => {
    const chip = await page2.getByTestId('wake-chip').textContent();
    assert(/非対応/.test(chip), chip);
    await openPanel(page2, 'settings');
    await page2.getByRole('button', { name: '自動ロックの設定方法' }).click();
    const text = await page2.getByRole('dialog').textContent();
    assert(/自動ロック/.test(text) && /なし/.test(text), text.slice(0, 80));
  });
  await ctx2.close();

  // ---- ピント固定 ----
  console.log('\nE2E: ピント固定');
  const startWithImage = async (pg) => {
    await pg.getByTestId('empty-camera').click();
    await pg.getByTestId('camera-chip').filter({ hasText: 'LIVE' }).waitFor({ timeout: 8000 });
    await pg.waitForTimeout(400);
    if (await pg.getByRole('dialog').count()) await pg.getByRole('dialog').getByRole('button', { name: '閉じる' }).click();
    await pg.getByTestId('file-input').setInputFiles({ name: 'd.png', mimeType: 'image/png', buffer: await makeTestPng(pg) });
    await pg.getByTestId('design-canvas').waitFor();
  };
  const trackFocus = (pg) =>
    pg.evaluate(() => {
      const s = document.querySelector('video').srcObject.getVideoTracks()[0].getSettings();
      return { mode: s.focusMode, dist: s.focusDistance };
    });

  // (1) Chromium の疑似カメラは manual / continuous に対応 → 実際の applyConstraints で検証
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  // applyConstraints は本物を呼びつつ、送った制約を記録する
  await ctx3.addInitScript(() => {
    window.__sent = [];
    const oa = MediaStreamTrack.prototype.applyConstraints;
    MediaStreamTrack.prototype.applyConstraints = function (c) {
      window.__sent.push(JSON.parse(JSON.stringify(c)));
      return oa.call(this, c);
    };
  });
  const page3 = await ctx3.newPage();
  await page3.goto(BASE);
  await startWithImage(page3);

  await check('ピント固定（実 API）：位置固定でトラックが manual・現在距離に固定、解除で continuous', async () => {
    const before = await trackFocus(page3);
    await page3.getByTestId('tool-lock').click();
    await page3.getByTestId('focus-chip').waitFor({ timeout: 3000 });
    const locked = await trackFocus(page3);
    assert(locked.mode === 'manual' && locked.dist === before.dist, JSON.stringify({ before, locked }));
    await page3.getByTestId('lock-badge').click();
    await page3.getByTestId('focus-chip').waitFor({ state: 'detached', timeout: 3000 });
    // Chromium の疑似カメラは continuous に戻した状態を反映しないため、送信した制約で確認
    const sent = await page3.evaluate(() => window.__sent.at(-1));
    assert(sent?.advanced?.[0]?.focusMode === 'continuous', JSON.stringify(sent));
    await page3.getByTestId('toast').filter({ hasText: '再起動' }).waitFor({ timeout: 3000 });
  });

  await check('ピント固定（実 API）：位置固定中にカメラを再起動しても固定をかけ直す', async () => {
    await page3.getByTestId('tool-lock').click();
    await page3.getByTestId('focus-chip').waitFor({ timeout: 3000 });
    await openPanel(page3, 'settings');
    await page3.getByRole('radio', { name: '省電力 720p' }).click(); // 解像度変更でカメラ再起動
    await page3.getByTestId('camera-chip').filter({ hasText: 'LIVE' }).waitFor({ timeout: 8000 });
    await page3.getByTestId('focus-chip').waitFor({ timeout: 3000 });
    assert((await trackFocus(page3)).mode === 'manual', '再起動後に固定されていない');
  });
  await ctx3.close();

  // (2) フォーカス制御に非対応のカメラを模擬 → 非対応の通知とコツの案内
  const ctx5 = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await ctx5.addInitScript(() => {
    const P = MediaStreamTrack.prototype;
    const oc = P.getCapabilities;
    P.getCapabilities = function () {
      const c = { ...oc.call(this) };
      delete c.focusMode;
      delete c.focusDistance;
      return c;
    };
  });
  const page5 = await ctx5.newPage();
  await page5.goto(BASE);
  await startWithImage(page5);

  await check('ピント固定 非対応端末：位置固定時に非対応を通知し、コツを案内', async () => {
    await page5.getByTestId('tool-lock').click();
    await page5.getByTestId('toast').filter({ hasText: '非対応' }).waitFor({ timeout: 3000 });
    assert((await page5.getByTestId('focus-chip').count()) === 0, '非対応なのに固定表示');
    await openPanel(page5, 'camera');
    assert(await page5.getByTestId('focus-lock').isDisabled(), 'ピント固定スイッチが有効');
    await page5.getByTestId('focus-guide').click();
    const text = await page5.getByRole('dialog', { name: 'ピントについて' }).textContent();
    assert(/ズーム/.test(text) && /離して/.test(text), text.slice(0, 60));
  });
  await ctx5.close();

  // (3) フォーカス距離付きのカメラを模擬（設定の連動 ON/OFF を検証）（getCapabilities / applyConstraints を差し替え）
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'] });
  await ctx4.addInitScript(() => {
    const st = { focusMode: 'continuous', focusDistance: 0.3 };
    window.__focusCalls = [];
    const P = MediaStreamTrack.prototype;
    const oc = P.getCapabilities, os = P.getSettings, oa = P.applyConstraints;
    P.getCapabilities = function () {
      return { ...oc.call(this), focusMode: ['continuous', 'manual'], focusDistance: { min: 0, max: 1, step: 0.01 } };
    };
    P.getSettings = function () { return { ...os.call(this), ...st }; };
    P.applyConstraints = async function (c) {
      const adv = (c && c.advanced && c.advanced[0]) || {};
      if ('focusMode' in adv || 'focusDistance' in adv) {
        window.__focusCalls.push(adv);
        Object.assign(st, adv);
        return;
      }
      return oa.call(this, c);
    };
  });
  const page4 = await ctx4.newPage();
  await page4.goto(BASE);
  await startWithImage(page4);

  await check('ピント固定 対応端末：位置固定で現在のピント距離のまま manual に固定、解除で continuous', async () => {
    await page4.getByTestId('tool-lock').click();
    await page4.getByTestId('focus-chip').waitFor({ timeout: 3000 });
    let calls = await page4.evaluate(() => window.__focusCalls);
    assert(JSON.stringify(calls.at(-1)) === JSON.stringify({ focusMode: 'manual', focusDistance: 0.3 }), JSON.stringify(calls));
    await page4.getByTestId('lock-badge').click();
    await page4.getByTestId('focus-chip').waitFor({ state: 'detached', timeout: 3000 });
    calls = await page4.evaluate(() => window.__focusCalls);
    assert(calls.at(-1).focusMode === 'continuous', JSON.stringify(calls));
  });

  await check('ピント固定 対応端末：カメラパネルのスイッチで単独で固定・解除', async () => {
    await openPanel(page4, 'camera');
    await page4.getByTestId('focus-lock').check();
    await page4.getByTestId('focus-chip').waitFor({ timeout: 3000 });
    await page4.getByTestId('focus-lock').uncheck();
    await page4.getByTestId('focus-chip').waitFor({ state: 'detached', timeout: 3000 });
  });

  await check('ピント固定 対応端末：設定で「位置固定と同時に固定」をオフにすると連動しない', async () => {
    await openPanel(page4, 'settings');
    await page4.getByTestId('focus-with-lock').uncheck();
    const n = await page4.evaluate(() => window.__focusCalls.length);
    await page4.getByTestId('tool-lock').click();
    await page4.waitForTimeout(300);
    assert((await page4.evaluate(() => window.__focusCalls.length)) === n, '連動してしまった');
    assert((await page4.getByTestId('focus-chip').count()) === 0, 'ピント固定表示が出た');
  });
  await ctx4.close();
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n結果: ${results.length - failed.length}/${results.length} 成功`);
if (failed.length) {
  for (const f of failed) console.log(`  ✗ ${f.name}: ${f.error}`);
}
process.exit(failed.length ? 1 : 0);
