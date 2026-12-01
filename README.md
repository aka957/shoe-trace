# SHOE TRACE

iPhone のカメラでシューズを映しながら、デザイン画像を半透明で重ねて表示し、画面を見ながら実物のシューズにデザインをトレースするための Web アプリ（PWA）です。

- バスケットボールシューズへの名前入れ
- ソール側面への文字・イラストのペイント
- オリジナルロゴや筆記体などの細かいデザインのトレース

**完全無料・登録不要・広告なし・外部送信なし。** 画像やカメラ映像は端末内だけで処理され、どこにも送信・保存されません。

| 起動画面 | 全画面トレース | 横画面 |
| --- | --- | --- |
| ![](docs/screenshots/01-start.png) | ![](docs/screenshots/06-trace-mode.png) | ![](docs/screenshots/07-landscape.png) |

> スクリーンショットは自動テスト（Chromium の疑似カメラ映像）で撮影したものです。

---

## 主な機能

| 機能 | 内容 |
| --- | --- |
| カメラ | 背面カメラで起動／前面・背面の切り替え／起動・停止／縦横比維持（引き伸ばさない）／解像度選択（720p・1080p・4K）／ズーム・ライト・フォーカス（端末とブラウザが対応している場合のみ表示） |
| 画像読み込み | PNG・JPEG・WebP・HEIC（ブラウザ対応時）。透過 PNG の透明部分を維持。長辺 2048px を超える画像は自動縮小（メモリ保護） |
| 移動 | 1本指ドラッグ／十字キーで 1px・5px・20px 単位の微調整（長押しで連続） |
| サイズ | ピンチ／スライダー／拡大・縮小ボタン（縦横比維持） |
| 回転 | 2本指ひねり／スライダー（1度単位）／±1度・±90度ボタン |
| 反転 | 左右反転・上下反転 |
| 透明度 | 0〜100%（初期値 50%）。表示・非表示をワンタップで切替（位置等は維持） |
| 背景除去 | 白背景／黒背景の透明化、しきい値・境界のなめらかさ調整、ON/OFF、元画像に戻す（端末内の Canvas 処理。AI・外部 API 不使用） |
| 位置固定 | 移動・拡大・回転・反転・形状変更を無効化。透明度と表示切替は固定中も操作可。ロックアイコンをワンタップで解除 |
| 画面維持 | Screen Wake Lock API で画面の自動消灯を防止（初期値 ON）。非対応・失敗時は「自動ロック → なし」を案内 |
| 一時停止 | 現在の映像を静止画にして位置合わせ。静止画はメモリ上のみ（保存しない） |
| 基準写真 | デザインを合わせた状態を撮影し、ライブ映像に半透明／差分（ズレが光る）で重ねて表示。iPhone やシューズが動いても元の位置に戻せる。写真から読み込みも可（メモリ上のみ） |
| 全画面トレース | 操作パネルを隠して映像を最大表示。切り替えてもデザインの位置がずれない |
| 曲面対応 | 横方向のみ・縦方向のみの伸縮、縦横比固定 ON/OFF、4点の台形補正 |
| PWA | ホーム画面に追加して全画面起動。初回読み込み後はオフラインでも起動 |

## ドキュメント

- [操作マニュアル](docs/MANUAL.md)
- [テスト結果](docs/TEST_RESULTS.md)
- [iPhone 実機確認用チェックリスト](docs/DEVICE_CHECKLIST.md)
- [既知の制限事項・無料運用の注意事項](docs/LIMITATIONS.md)

---

## ローカル起動手順

必要なもの：Node.js 20 以上（22 推奨）、npm

```bash
git clone <このリポジトリのURL>
```

```bash
cd shoe-trace
```

```bash
npm install
```

```bash
npm run dev
```

ブラウザで `http://localhost:5173/` を開きます。PC のブラウザでも、PC のカメラ（または Web カメラ）で動作確認できます（ホイールで拡大縮小）。

### iPhone 実機でローカル確認する場合

カメラは **HTTPS（または localhost）でしか使えない** ため、iPhone から PC の `http://192.168.x.x:5173` を開いてもカメラは起動しません。実機確認は次のいずれかで行ってください。

1. **GitHub Pages にデプロイして確認する（推奨・無料）** … 下記手順参照
2. 自己署名証明書で HTTPS の開発サーバーを立てる（上級者向け。iPhone に証明書のインストールと信頼設定が必要）

### その他のコマンド

| コマンド | 内容 |
| --- | --- |
| `npm run build` | 型チェック＋本番ビルド（`dist/` に出力。Service Worker も生成） |
| `npm run preview` | ビルド結果をローカルで確認 |
| `npm run typecheck` | TypeScript の型チェック |
| `npm test` | 単体テスト（Vitest） |
| `npm run test:e2e` | E2E テスト（Chromium の疑似カメラ。初回は `npx playwright install chromium` が必要） |
| `npm run icons` | `public/icon.svg` から PNG アイコンを再生成 |

---

## Cloudflare への無料デプロイ手順（非公開リポジトリのまま公開できる・推奨）

Cloudflare の無料プランで、**GitHub リポジトリを非公開（Private）のまま** HTTPS で公開できます。リポジトリの `wrangler.jsonc` に配信設定（`dist/` を静的配信）が入っています。

1. Cloudflare ダッシュボード → **Compute → Workers & Pages** → **作成（Create）**
2. **Git リポジトリをインポート** → GitHub を連携し `shoe-trace` を選択（許可するリポジトリは「Only select repositories」でこのリポジトリだけにするのがおすすめ）
3. 設定（「Set up your application」画面）
   - Project name：`shoe-trace`（`wrangler.jsonc` の `name` と同じにする）
   - Build command：`npm run build`
   - Deploy command：`npx wrangler deploy`
4. **Deploy** → `https://shoe-trace.<アカウント名>.workers.dev` で公開されます
5. 以降は本番ブランチ（Worker の Settings → Builds で確認・変更）への push で自動的に再デプロイされます

- Node.js のバージョンは `.node-version`（22）で指定しています。
- `public/_headers` でセキュリティヘッダーと `sw.js` のキャッシュ無効化を設定しています。
- `wrangler.jsonc` で Observability と wrangler のテレメトリー送信を無効にしています。**Web Analytics も有効にしないでください**（トラッキングなしの方針のため）。
- 自分だけが使えるようにしたい場合は、Cloudflare Zero Trust の **Access**（無料枠）でメール認証をかけられます。
- **push しても再デプロイされない場合**：Worker の Settings → Builds に「This project is disconnected from your Git account」と出ていないか確認してください。出ている場合は「Manage」から GitHub 側の Cloudflare Workers and Pages アプリにこのリポジトリへのアクセスを許可し直します（解消しなければ Disconnect → 接続し直し）。Deployments に新しいビルドが出れば復旧しています。
- 起動に失敗して画面が空のままになった場合は、約4秒後にエラー内容と「キャッシュを消して再読み込み」ボタンが表示されます（`public/boot-check.js`）。

## GitHub Pages への無料デプロイ手順

GitHub Pages は **公開リポジトリなら無料** で使えます（GitHub Free の場合、非公開リポジトリでは Pages を使えません）。このリポジトリには GitHub Actions のワークフロー（`.github/workflows/deploy.yml`）が含まれており、`main` ブランチへの push で自動的にビルド・公開されます。

> ⚠️ リポジトリを公開すると、**ソースコードが誰でも閲覧可能** になります（画像やカメラ映像はアプリの仕組み上アップロードされないため、公開されるのはプログラムのみです）。

1. GitHub でリポジトリを **Public** にする（Settings → General → Danger Zone → Change visibility）
2. Settings → **Pages** → Build and deployment → Source を **「GitHub Actions」** にする
3. `main` ブランチに push する（または Actions タブから「Deploy to GitHub Pages」を手動実行）
4. Actions が完了すると `https://<ユーザー名>.github.io/<リポジトリ名>/` で公開されます

ビルド設定は相対パス（`base: './'`）なので、リポジトリ名を変えても設定変更は不要です。

GitHub Actions は公開リポジトリでは無料です。外部サービスやアカウント追加は不要です。

---

## iPhone のホーム画面への追加手順

1. iPhone の **Safari** で公開 URL を開く
2. 共有ボタン（□に↑のアイコン）をタップ
3. **「ホーム画面に追加」** をタップ（見つからない場合はメニューを下にスクロール）
4. 「Webアプリとして開く」がオンになっていることを確認して **「追加」**
5. ホーム画面の「SHOE TRACE」アイコンから起動

- 一度オンラインで開けば、アプリ本体が端末に保存され、次回以降は機内モードでも起動できます。
- ホーム画面から起動した場合も、初回はカメラの許可を求められます。

---

## 技術構成

- React 19 + TypeScript + Vite（静的サイト、バックエンドなし）
- ブラウザ標準 API：MediaDevices（getUserMedia）／Canvas 2D／Screen Wake Lock／Pointer Events／Fullscreen（使える環境のみ）／Service Worker／Web App Manifest
- 追加の実行時ライブラリなし（アイコンもインライン SVG、Service Worker も自前生成）
- 位置は「映像が表示されている矩形」に対する正規化座標で保持 → 全画面切替・回転でもずれない
- 移動・拡大・回転は CSS Transform、台形補正はホモグラフィ（`matrix3d`）で GPU 合成。毎フレームの画像処理なし
- 本番ビルドには Content-Security-Policy を付与し、外部への通信（`connect-src`）を自分自身のみに制限

```
src/
  App.tsx                 画面全体・状態管理
  components/
    Stage.tsx             カメラ映像＋ジェスチャー処理
    DesignLayer.tsx       デザイン画像の描画・背景除去・台形補正ハンドル
    Panels.tsx            各操作パネル
    Controls.tsx          ボタン・スライダー等の共通部品
    Guides.tsx            カメラ拒否・画面維持・ホーム画面追加の案内
    Icon.tsx              インライン SVG アイコン
  hooks/
    useCamera.ts          カメラ起動・停止・切替・ズーム等
    useWakeLock.ts        画面消灯防止
    useTraceMode.ts       全画面トレースモード
  lib/
    transform.ts          配置状態と操作（純粋関数）
    gestures.ts           ドラッグ・ピンチ・回転の計算
    homography.ts         4点台形補正の射影変換
    backgroundRemoval.ts  白・黒背景の透明化
    imageLoader.ts        画像の読み込み・縮小
    layout.ts             映像表示矩形の計算
  sw-template.js          Service Worker テンプレート
scripts/
  e2e.mjs                 E2E テスト
  generate-icons.mjs      アイコン生成
```

## プライバシー

- 画像・カメラ映像・編集内容は端末のメモリ内だけで扱い、**外部送信・保存は一切しません**。
- アクセス解析・トラッキング・広告・Cookie・localStorage は使用していません。
- Service Worker がキャッシュするのはアプリ本体（HTML / JS / CSS / アイコン）だけです。

## ライセンス

個人利用を目的としたプロジェクトです。
