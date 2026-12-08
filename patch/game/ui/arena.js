// 「竞技场」页签：读取服务端记录的死亡竞技场成绩并排行。
// 数据来源：missionEnd 结算（服务端 data/arena.json），接口 GET /api/game/arena（每人只返回最好一局）。
// 原版「顶级玩家」面板由 Google Play Games 驱动，离线环境无数据源，这里作为替代入口。
(function () {
  'use strict';

  var scope = 'global';       // global = 所有账号；friend = 只看自己
  var rows = null;            // null = 还没取到
  var err = '';
  var lastAt = 0;

  function token() { try { return localStorage.getItem('dt2_token') || ''; } catch (e) { return ''; } }

  function load(force) {
    var now = Date.now();
    if (!force && rows && now - lastAt < 5000) return;
    if (!token()) { err = '未登录'; return; }
    lastAt = now;
    fetch('/api/game/arena', { headers: { 'X-DT2-Token': token() } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        rows = (d && d.rows) || []; err = '';
        if (window.DT2UI && window.DT2UI.refresh) window.DT2UI.refresh();
      })
      .catch(function () {
        err = '读取失败';
        if (window.DT2UI && window.DT2UI.refresh) window.DT2UI.refresh();
      });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    return Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60);
  }

  function best() {
    if (!rows) return null;
    var mine = rows.filter(function (r) { return r.mine; });
    if (!mine.length) return null;
    return mine.slice().sort(function (a, b) { return (b.score - a.score) || (a.time - b.time); })[0];
  }

  function rowHtml(r, i) {
    var name = String(r.user || '?');
    var win = /FAIL|KILLED/i.test(r.result || '') ? '' : ' ★';
    return '<div class="dar' + (r.mine ? ' me' : '') + '"' + (r.mine ? ' id="dt2-arena-me"' : '') + '>' +
      '<span class="p">' + (i + 1) + '</span>' +
      '<span class="n">' + name + win + '</span>' +
      '<span class="s">' + r.score + '</span>' +
      '<span class="t">' + fmtTime(r.time) + '</span>' +
      '<span class="k">' + r.kills + '杀/' + (r.waves || 0) + '波</span>' +
      '</div>';
  }

  function html() {
    if (err) return '<div class="da-empty">' + err + '</div>';
    if (!rows) { load(true); return '<div class="da-empty">读取中…</div>'; }
    if (!rows.length) return '<div class="da-empty">还没有成绩<br>打完一局死亡竞技场后自动记录</div>';

    var b = best();
    var out = '';
    if (b) {
      out += '<div class="da-best">我的最佳　<b>' + b.score + '分</b>　' + fmtTime(b.time) +
        '　' + b.kills + '杀/' + (b.waves || 0) + '波' + (/FAIL|KILLED/i.test(b.result || '') ? '' : ' ★') + '</div>';
    }
    var list = scope === 'friend' ? rows.filter(function (r) { return r.mine; }) : rows;
    if (!list.length) return out + '<div class="da-empty">暂无记录</div>';
    out += '<div class="da-head"><span class="p">#</span><span class="n">玩家</span>' +
      '<span class="s">分数</span><span class="t">用时</span><span class="k">战绩</span></div>';
    out += list.slice(0, 20).map(rowHtml).join('');
    return out;
  }

  function css() {
    if (document.getElementById('dt2-arena-css')) return;
    var st = document.createElement('style');
    st.id = 'dt2-arena-css';
    st.textContent = [
      '#dt2-panel .da-best{font-size:13px;color:#c9bfa4;background:rgba(216,180,90,.08);',
      'border:1px solid rgba(216,180,90,.22);border-left:3px solid #d8b45a;border-radius:2px;',
      'padding:10px 12px;margin:0 16px 14px;letter-spacing:.5px}',
      '#dt2-panel .da-best b{color:#f0d79a;font-size:18px;font-variant-numeric:tabular-nums}',
      '#dt2-panel .da-head,#dt2-panel .dar{display:flex;align-items:center;gap:8px;padding:0 16px}',
      '#dt2-panel .da-head{height:26px;color:#7f878d;font-size:11.5px;letter-spacing:1.5px}',
      '#dt2-panel .dar{height:42px;font-size:14.5px;border-left:3px solid transparent;',
      'transition:background .15s,border-color .15s}',
      '#dt2-panel .dar.me{border-left-color:#d8b45a;background:rgba(216,180,90,.09)}',
      '#dt2-panel .dar .p,#dt2-panel .da-head .p{width:20px;color:#7f878d;font-variant-numeric:tabular-nums}',
      '#dt2-panel .dar .n,#dt2-panel .da-head .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#dt2-panel .dar .s,#dt2-panel .da-head .s{width:66px;text-align:right;color:#f0d79a;',
      'font-weight:600;font-variant-numeric:tabular-nums}',
      '#dt2-panel .dar .t,#dt2-panel .da-head .t{width:48px;text-align:right;color:#98a0a6;font-variant-numeric:tabular-nums}',
      '#dt2-panel .dar .k,#dt2-panel .da-head .k{width:84px;text-align:right;color:#98a0a6;font-size:12.5px}',
      '#dt2-panel .da-empty{color:#7f878d;font-size:13px;text-align:center;padding:26px 16px;line-height:1.8}',
    ].join('');
    document.head.appendChild(st);
  }

  function register() {
    if (!window.DT2UI) { setTimeout(register, 300); return; }
    css();
    load(true);
    window.DT2UI.section({
      id: 'arena',
      title: '竞技场',
      items: [
        { id: 'scope', type: 'segmented', title: '排行榜',
          options: [['global', '全球'], ['friend', '我的']],
          value: function () { return scope; },
          onSelect: function (v) { scope = v; } },
        { id: 'locate', type: 'button', text: '定位我的成绩',
          onClick: function () {
            var el = document.getElementById('dt2-arena-me');
            if (!el) { window.DT2UI.toast('还没有你的成绩'); return; }
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            el.animate ? el.animate([{ background: 'rgba(224,191,112,.45)' }, { background: 'rgba(214,178,92,.16)' }], { duration: 700 }) : 0;
          } },
        { id: 'board', type: 'note', text: html, refresh: false },
        { id: 'reload', type: 'button', text: '刷新成绩',
          onClick: function () { load(true); window.DT2UI.toast('已刷新'); } },
      ],
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', register);
  else register();
})();
