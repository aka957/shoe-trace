/* 起動確認：アプリが表示されないまま一定時間経過した場合に、原因を画面に表示する。
   古いブラウザでも動くよう ES5 で記述（外部送信は一切しない）。 */
(function () {
  var errors = [];
  window.addEventListener('error', function (e) {
    errors.push((e.message || 'Error') + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e.reason;
    errors.push('Promise: ' + (r && r.message ? r.message : String(r)));
  });

  function el(tag, text, style) {
    var n = document.createElement(tag);
    if (text) n.textContent = text;
    if (style) n.setAttribute('style', style);
    return n;
  }

  function show() {
    var root = document.getElementById('root');
    if (!root || root.children.length > 0) return;
    var box = el('div', '', 'position:fixed;inset:0;overflow:auto;padding:max(24px,env(safe-area-inset-top)) 20px 24px;background:#0b0d10;color:#f2f4f7;font:15px/1.6 -apple-system,sans-serif;-webkit-user-select:text;user-select:text');
    box.appendChild(el('h1', 'SHOE TRACE を起動できませんでした', 'font-size:18px;color:#ff7a1a;margin:0 0 12px'));
    box.appendChild(el('p', 'iOS を最新版に更新し、Safari で開き直してください。改善しない場合は、下の情報を開発者に伝えてください。', 'margin:0 0 16px'));
    var info = 'ブラウザ: ' + navigator.userAgent + '\nmodule対応: ' + ('noModule' in document.createElement('script')) + '\nエラー:\n' + (errors.length ? errors.join('\n') : '（記録なし）');
    box.appendChild(el('pre', info, 'white-space:pre-wrap;word-break:break-all;background:#15181d;border:1px solid #2f3640;border-radius:10px;padding:12px;font-size:12px'));
    var btn = el('button', 'キャッシュを消して再読み込み', 'margin-top:16px;min-height:48px;padding:0 18px;border-radius:12px;border:0;background:#ff7a1a;color:#111;font-weight:700;font-size:15px');
    btn.onclick = function () {
      var done = function () { location.reload(); };
      try {
        var tasks = [];
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
          tasks.push(navigator.serviceWorker.getRegistrations().then(function (rs) { return Promise.all(rs.map(function (r) { return r.unregister(); })); }));
        }
        if (window.caches) tasks.push(caches.keys().then(function (ks) { return Promise.all(ks.map(function (k) { return caches.delete(k); })); }));
        Promise.all(tasks).then(done, done);
      } catch (e) { done(); }
    };
    box.appendChild(btn);
    document.body.appendChild(box);
  }

  window.setTimeout(show, 4000);
})();
