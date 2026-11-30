/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** public/ 以下のファイルを再帰的に列挙する */
function listFiles(dir: string, root = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listFiles(full, root));
    else out.push(relative(root, full).split('\\').join('/'));
  }
  return out;
}

/**
 * ビルド成果物（アプリ本体のみ）を事前キャッシュする Service Worker を生成する。
 * 外部ライブラリ（Workbox 等）を使わず、src/sw-template.js にファイル一覧を埋め込む。
 * ユーザーの画像・カメラ映像は一切キャッシュ対象に含まれない（そもそもネットワークに出ない）。
 */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'shoe-trace-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const publicFiles = listFiles(join(import.meta.dirname, 'public')).filter(
        // _headers / _redirects はホスティング設定ファイルで配信されないため事前キャッシュしない
        (f) => !f.startsWith('.') && !f.startsWith('_') && f !== 'sw.js',
      );
      const bundleFiles = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const files = ['./', ...[...bundleFiles, ...publicFiles].sort().map((f) => `./${f}`)];
      const hash = createHash('sha256');
      for (const name of bundleFiles) {
        const chunk = bundle[name];
        hash.update(name);
        hash.update(chunk.type === 'chunk' ? chunk.code : String(chunk.source));
      }
      for (const f of publicFiles) hash.update(readFileSync(join(import.meta.dirname, 'public', f)));
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(join(import.meta.dirname, 'src/sw-template.js'), 'utf8');
      const source = template
        .replace('__CACHE_VERSION__', version)
        .replace('__PRECACHE_FILES__', JSON.stringify(files, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** 本番ビルドのみ CSP を付与（開発サーバーはインラインスクリプトを使うため除外） */
const CSP =
  "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: mediastream:; " +
  "style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; worker-src 'self'; " +
  "manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'";

function cspPlugin(): Plugin {
  return {
    name: 'shoe-trace-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      );
    },
  };
}

export default defineConfig({
  // 相対パスにすることで GitHub Pages のサブパス（/リポジトリ名/）でもそのまま動作する
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0'),
  },
  plugins: [react(), cspPlugin(), serviceWorkerPlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
  },
  server: {
    host: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
