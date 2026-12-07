// 「竞技场」页签：读取服务端记录的死亡竞技场成绩并排行。
// 数据来源：missionEnd 结算（服务端 data/arena.json），接口 GET /api/game/arena。
// 原版面板（全球/好友）走的是厂商的排行榜服务，离线环境下永远转圈，这里换成自己的记录。
(function () {
  'use strict';

  var scope = 'global';     // global = 所有账号；friend = 只看自己（离线没有好友）
  var rows = null;          // null = 还没取到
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
      .then(function (d) { rows = (d && d.rows) || []; err = ''; })
      .catch(function (e) { err = '读取失败'; });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function best() {
    if (!rows || !rows.length) return null;
    var mine = rows.filter(function (r) { return r.mine; });
    if (!mine.length) return null;
    var sorted = mine.slice().sort(function (a, b) { return (b.score - a.score) || (a.time - b.time); });
    return sorted[0];
  }

  function text() {
    if (err) return err;
    if (!rows) { load(true); return '读取中…'; }
    if (!rows.length) return '还没有成绩。打完一局死亡竞技场后会自动记录。';
    var b = best(), head = '';
    if (scope === 'friend') rows = (rows || []).slice();   // 列表在下面过滤
    if (b) {
      head = '我的最佳：' + b.score + '分  ' + fmtTime(b.time) + '  ' + b.kills + '杀/' + (b.waves || 0) + '波' +
        (/FAIL|KILLED/i.test(b.result || '') ? '' : ' ★') +
        '\n──────────────\n';
    }
    var list = scope === 'friend' ? rows.filter(function (r) { return r.mine; }) : rows;
    if (!list.length) return head + '暂无记录';
    return head + list.slice(0, 10).map(function (r, i) {
      var name = String(r.user || '?');
      if (name.length > 8) name = name.slice(0, 8) + '…';
      var tag = /FAIL|KILLED/i.test(r.result || '') ? '' : '★';
      return (i + 1) + '. ' + name + '  ' + r.score + '分  ' + fmtTime(r.time) + '  ' +
        r.kills + '杀/' + (r.waves || 0) + '波 ' + tag + (r.mine ? ' ←' : '');
    }).join('\n');
  }

  function register() {
    if (!window.DT2UI) return;
    load(true);
    // 面板每次打开都会重渲染，text() 里按需刷新
    window.DT2UI.section({
      id: 'arena',
      title: '竞技场',
      items: [
        { id: 'scope', type: 'segmented', title: '排行榜',
          options: [['global', '全球'], ['friend', '我的']],
          value: function () { return scope; },
          onSelect: function (v) { scope = v; } },
        { id: 'board', type: 'note', text: text, refresh: false },
        { id: 'reload', type: 'button', text: '刷新成绩', onClick: function () { load(true); window.DT2UI.toast('已刷新'); } },
      ],
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', register);
  else register();
})();
