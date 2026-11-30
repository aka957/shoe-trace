import type { CameraError } from '../hooks/useCamera';

export function CameraErrorGuide({ error }: { error: CameraError }) {
  return (
    <div className="guide">
      <p className="guide-lead">{error.message}</p>
      {error.kind === 'denied' && (
        <>
          <h3>Safari で使っている場合</h3>
          <ol>
            <li>アドレスバー左の「ぁあ」（または「⋯」）をタップ</li>
            <li>「Webサイトの設定」→「カメラ」を「許可」または「確認」にする</li>
            <li>ページを再読み込みして、もう一度「カメラ」をタップ</li>
          </ol>
          <h3>それでも起動しない場合</h3>
          <ol>
            <li>iPhone の「設定」→「アプリ」→「Safari」→「カメラ」を「許可」または「確認」にする</li>
            <li>「設定」→「スクリーンタイム」→「コンテンツとプライバシーの制限」でカメラが制限されていないか確認</li>
          </ol>
          <h3>ホーム画面から起動している場合</h3>
          <p>アプリを完全に終了して再起動し、表示される許可ダイアログで「許可」を選んでください。</p>
        </>
      )}
      {error.kind === 'inuse' && (
        <ul>
          <li>カメラを使用中の他のアプリ（カメラ、FaceTime 等）を終了してください。</li>
          <li>Safari の他のタブでカメラを使用していないか確認してください。</li>
        </ul>
      )}
      {error.kind === 'insecure' && (
        <p>
          https:// で始まるアドレス（例：GitHub Pages）で開いてください。http:// や IP アドレス直打ちではカメラを使えません。
        </p>
      )}
      {error.kind === 'unsupported' && <p>iPhone の Safari（iOS 最新版推奨）で開いてください。</p>}
      {(error.kind === 'notfound' || error.kind === 'unknown' || error.kind === 'ended') && (
        <p>ページを再読み込みして、もう一度お試しください。</p>
      )}
    </div>
  );
}

export function WakeLockGuide({ supported }: { supported: boolean }) {
  return (
    <div className="guide">
      {!supported ? (
        <p className="guide-lead">
          このブラウザは画面維持機能（Screen Wake Lock API）に対応していません。画面が自動で消灯する可能性があります。
        </p>
      ) : (
        <p className="guide-lead">
          画面維持はブラウザと OS の判断で解除されることがあります（低電力モード、アプリ切替、ロック等）。完全な保証はできません。
        </p>
      )}
      <h3>確実に画面を消さない方法</h3>
      <ol>
        <li>iPhone の「設定」を開く</li>
        <li>「画面表示と明るさ」→「自動ロック」</li>
        <li>「なし」を選択</li>
      </ol>
      <p className="guide-sub">ペイント後は元の設定（例：30秒）に戻すことをおすすめします。低電力モード中は「なし」を選べない場合があります。</p>
    </div>
  );
}

export function FocusGuide({ focusModes }: { focusModes: string[] }) {
  return (
    <div className="guide">
      <p className="guide-lead">
        この端末・ブラウザでは、Web アプリからピントを固定できません（OS / ブラウザの制限）。
      </p>
      <p className="guide-sub">
        対応しているピントの方式：{focusModes.length ? focusModes.join(', ') : '取得できませんでした'}
      </p>
      <h3>手にピントが移りにくくするコツ</h3>
      <ul>
        <li>iPhone をシューズから少し離して（20〜30cm 以上）置き、ズーム（対応時はカメラパネル）で拡大する。離れるほどピントの合う範囲が深くなり、手が入ってもピントが動きにくくなります。</li>
        <li>手が iPhone とシューズの間（レンズの近く）に入らないよう、横や下から筆を入れる。</li>
        <li>明るい場所で使う。暗いとピントが迷いやすくなります。</li>
        <li>解像度を「標準 1080p」にする（4K より安定する場合があります）。</li>
      </ul>
    </div>
  );
}

export function InstallGuide({ standalone }: { standalone: boolean }) {
  return (
    <div className="guide">
      {standalone ? (
        <p className="guide-lead">ホーム画面から起動中です。初回読み込み後はオフラインでも起動できます。</p>
      ) : (
        <>
          <p className="guide-lead">ホーム画面に追加すると、アプリのように全画面で起動できます。</p>
          <ol>
            <li>Safari でこのページを開く</li>
            <li>画面下（または上）の共有ボタン（□に↑）をタップ</li>
            <li>「ホーム画面に追加」をタップ（見つからない場合は一覧を下にスクロール）</li>
            <li>「Webアプリとして開く」がオンになっていることを確認し「追加」をタップ</li>
          </ol>
          <p className="guide-sub">
            一度オンラインで開くと、アプリ本体が端末に保存され、次回からオフラインでも起動できます（画像やカメラ映像は保存されません）。
          </p>
        </>
      )}
    </div>
  );
}

export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
}
