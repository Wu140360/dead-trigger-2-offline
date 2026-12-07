// 「顶级玩家」战斗内嵌面板：游戏自带的那个由 Google Play Games 驱动（WebGL 构建里是空实现，
// 永远转圈），这里用同样的位置与版式盖一层自己的排行榜。
//
// 触发：在藏身处点一下左侧的奖杯按钮（坐标按 1920×1009 实测，取比例）。
// 关闭：点 × 或面板外任意处。
(function () {
  'use strict';
  if (!/^\/(play|game)/.test(location.pathname) && location.pathname.indexOf('/play/') < 0) return;

  var RECT = { x0: 0.455, x1: 0.832, y0: 0.198, y1: 0.952 };   // 游戏面板在画面中的位置
  var TROPHY = { x0: 0.295, x1: 0.352, y0: 0.640, y1: 0.725 }; // 奖杯按钮
  var scope = 'global';
  var rows = null, box = null;

  function inMission() {
    try { return !!(window.DT2UI && window.DT2UI.inMission && window.DT2UI.inMission()); } catch (e) { return false; }
  }

  function token() { try { return localStorage.getItem('dt2_token') || ''; } catch (e) { return ''; } }
  function pct(v) { return (v * 100).toFixed(2) + '%'; }
  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60);
  }

  function load() {
    if (!token()) return;
    fetch('/api/game/arena', { headers: { 'X-DT2-Token': token() } })
      .then(function (r) { return r.json(); })
      .then(function (d) { rows = (d && d.rows) || []; render(); })
      .catch(function () { rows = rows || []; render(); });
  }

  function best() {
    if (!rows) return null;
    var mine = rows.filter(function (r) { return r.mine; });
    if (!mine.length) return null;
    return mine.slice().sort(function (a, b) { return (b.score - a.score) || (a.time - b.time); })[0];
  }

  function render() {
    if (!box) return;
    var list = box.querySelector('.dt2b-list');
    var stat = box.querySelector('.dt2b-stat');
    var data = (rows || []).filter(function (r) { return scope === 'friend' ? r.mine : true; });

    if (!rows) list.innerHTML = '<div class="dt2b-empty">读取中…</div>';
    else if (!data.length) list.innerHTML = '<div class="dt2b-empty">还没有成绩<br>打完一局死亡竞技场后自动记录</div>';
    else {
      list.innerHTML = data.slice(0, 10).map(function (r, i) {
        var name = String(r.user || '?');
        var win = /FAIL|KILLED/i.test(r.result || '') ? '' : ' ★';
        return '<div class="dt2b-row' + (r.mine ? ' me' : '') + '">' +
          '<span class="p">' + (i + 1) + '</span>' +
          '<span class="n">' + name + win + '</span>' +
          '<span class="s">' + r.score + '</span>' +
          '<span class="t">' + fmtTime(r.time) + '</span></div>';
      }).join('');
    }

    var b = best();
    stat.innerHTML = b
      ? '<div class="dt2b-h">统计</div>' +
        '<div class="dt2b-l"><span>时间</span><b>' + fmtTime(b.time) + '</b></div>' +
        '<div class="dt2b-l"><span>击杀数量</span><b>' + b.kills + '</b></div>' +
        '<div class="dt2b-l"><span>波数</span><b>' + (b.waves || 0) + '</b></div>'
      : '<div class="dt2b-h">统计</div><div class="dt2b-l"><span>暂无成绩</span><b>—</b></div>';
  }

  function build() {
    if (box) return box;
    var css = document.createElement('style');
    css.textContent = [
      '.dt2b{position:fixed;z-index:1999;background:rgba(8,10,12,.96);border:1px solid rgba(255,255,255,.10);',
      'border-radius:10px;display:flex;flex-direction:column;color:#e9edf2;font:13px/1.5 system-ui,sans-serif;',
      'box-shadow:0 10px 40px rgba(0,0,0,.6)}',
      '.dt2b-head{text-align:center;font-size:19px;letter-spacing:2px;padding:14px 0 8px;color:#fff}',
      '.dt2b-tabs{display:flex;justify-content:center;gap:8px;margin:2px 0 10px}',
      '.dt2b-tabs button{min-width:104px;padding:7px 0;border-radius:4px;border:1px solid #6a5a2a;',
      'background:#2a2318;color:#cfd6dd;font-size:15px;cursor:pointer}',
      '.dt2b-tabs button.on{background:#c9a227;border-color:#e6c65a;color:#1a1408;font-weight:600}',
      '.dt2b-body{flex:1;display:flex;gap:10px;padding:0 14px 14px;min-height:0}',
      '.dt2b-left{flex:1;border:2px solid #2f9f9a;border-radius:8px;padding:10px;overflow:auto;min-height:0}',
      '.dt2b-row{display:flex;gap:8px;padding:6px 4px;border-bottom:1px solid rgba(255,255,255,.06)}',
      '.dt2b-row.me{background:rgba(201,162,39,.12)}',
      '.dt2b-row .p{width:22px;color:#8b949b}.dt2b-row .n{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dt2b-row .s{width:64px;text-align:right;color:#e6c65a;font-weight:600}.dt2b-row .t{width:52px;text-align:right;color:#8b949b}',
      '.dt2b-empty{color:#8b949b;text-align:center;padding:40px 0}',
      '.dt2b-right{width:34%;display:flex;flex-direction:column;gap:8px}',
      '.dt2b-stat{border-top:1px solid rgba(255,255,255,.14);padding-top:8px}',
      '.dt2b-h{text-align:right;color:#cfd6dd;font-size:15px;margin-bottom:6px}',
      '.dt2b-l{display:flex;justify-content:space-between;color:#cfd6dd;padding:3px 0}',
      '.dt2b-close{position:absolute;right:10px;top:8px;background:none;border:0;color:#8b949b;font-size:20px;cursor:pointer}',
    ].join('');
    document.head.appendChild(css);

    box = document.createElement('div');
    box.className = 'dt2b';
    box.style.left = pct(RECT.x0); box.style.top = pct(RECT.y0);
    box.style.width = pct(RECT.x1 - RECT.x0); box.style.height = pct(RECT.y1 - RECT.y0);
    box.innerHTML =
      '<button class="dt2b-close">×</button>' +
      '<div class="dt2b-head">顶级玩家</div>' +
      '<div class="dt2b-tabs">' +
        '<button data-scope="global" class="on">全球</button>' +
        '<button data-scope="friend">好友</button>' +
      '</div>' +
      '<div class="dt2b-body">' +
        '<div class="dt2b-left"><div class="dt2b-list"></div></div>' +
        '<div class="dt2b-right"><div class="dt2b-stat"></div></div>' +
      '</div>';
    box.style.display = 'none';
    document.body.appendChild(box);

    box.addEventListener('click', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.scope) {
        scope = t.dataset.scope;
        Array.prototype.forEach.call(box.querySelectorAll('.dt2b-tabs button'), function (b) {
          b.classList.toggle('on', b.dataset.scope === scope);
        });
        render();
      }
      if (t.className === 'dt2b-close') hide();
      e.stopPropagation();
    });
    return box;
  }

  function show() {
    build();
    box.style.display = 'flex';
    load();
    render();
  }
  function hide() { if (box) box.style.display = 'none'; }

  // 点奖杯按钮打开；点面板外关闭；进关卡时自动关
  document.addEventListener('touchstart', function (e) {
    if (inMission()) return;
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    var x = t.clientX / window.innerWidth, y = t.clientY / window.innerHeight;
    var inTrophy = x >= TROPHY.x0 && x <= TROPHY.x1 && y >= TROPHY.y0 && y <= TROPHY.y1;
    if (inTrophy) { show(); return; }
    if (box && box.style.display !== 'none') {
      var r = box.getBoundingClientRect();
      if (t.clientX < r.left || t.clientX > r.right || t.clientY < r.top || t.clientY > r.bottom) hide();
    }
  }, { capture: true, passive: true });

  // 进关卡时自动收起
  setInterval(function () { if (inMission() && box && box.style.display !== 'none') hide(); }, 1000);

  // ?board 直接展开，便于调试位置
  if (/[?&]board\b/.test(location.search)) setTimeout(show, 800);

  window.DT2Board = { show: show, hide: hide, reload: load };
})();
