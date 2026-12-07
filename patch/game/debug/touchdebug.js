// 触屏诊断面板（仅 ?touchdebug 时加载）
// 可折叠：点标题栏收起/展开，状态记在 localStorage。收起后只占一条窄条，不挡操作。
(function () {
  'use strict';
  if (!/[?&]touchdebug\b/.test(location.search)) return;
  if (!window.DT2Input || !window.DT2Input.stats) { console.warn('[touchdebug] DT2Input 未就绪'); return; }

  var KEY = 'dt2_touchdebug_open';
  var open = (function () {
    try { var v = localStorage.getItem(KEY); return v === null ? true : v === '1'; } catch (e) { return true; }
  })();

  var panel = document.createElement('div');
  panel.id = 'dt2-adebug';
  panel.style.cssText = 'position:fixed;left:8px;top:22%;z-index:99;border-radius:5px;overflow:hidden;' +
    'background:rgba(0,0,0,.8);color:#8ef;font:11px/1.45 monospace;border:1px solid rgba(120,220,255,.35)';

  var head = document.createElement('div');
  head.style.cssText = 'padding:4px 8px;cursor:pointer;background:rgba(30,60,80,.75);color:#bde;' +
    'user-select:none;display:flex;justify-content:space-between;gap:10px';
  head.textContent = '';
  var title = document.createElement('span');
  var arrow = document.createElement('span');
  head.appendChild(title);
  head.appendChild(arrow);
  panel.appendChild(head);

  var body = document.createElement('div');
  body.style.cssText = 'padding:6px 8px;white-space:pre';
  panel.appendChild(body);

  head.addEventListener('click', function (e) {
    e.stopPropagation();
    open = !open;
    try { localStorage.setItem(KEY, open ? '1' : '0'); } catch (err) {}
    render();
  });
  panel.addEventListener('click', function (e) { e.stopPropagation(); });

  document.body.appendChild(panel);

  function render() {
    title.textContent = '触屏调试';
    arrow.textContent = open ? '▲ 收起' : '▼ 展开';
    body.style.display = open ? 'block' : 'none';
  }

  function paint() {
    if (!open) return;
    var s = window.DT2Input.stats();
    var a = (window.DT2Sound && window.DT2Sound.stats) ? window.DT2Sound.stats() : {};
    var dec = (window.DT2Audio && window.DT2Audio.stats) ? window.DT2Audio.stats() : {};
    body.textContent =
      'mode  : ' + s.mode + (s.inMission ? ' · 关卡内' : ' · 关卡外') +
      '\nlook  : ' + s.look + ' 次  lastΔ ' + s.last +
      '\nkeys  : ' + s.keys + '   mouse ' + s.mx + ',' + s.my +
      '\nstick : ' + s.scheme + '  sens ' + s.sens + '  split ' + Math.round(s.split * 100) + '%' +
      '\naudio : start ' + (a.starts || 0) + ' / stop ' + (a.stops || 0) +
      '\ndecode: 解出 ' + (dec.decoded || 0) + ' / 缓存 ' + (dec.cacheHits || 0) +
      '\nsfx   : ' + (a.sfx || 0) + '   music ' + (a.music || 0) +
      '\nmenu  : ' + (s.menu ? '收起中' : '正常') + '   debt ' + (s.debt || 0) +
      '\n--- 事件 ---\n' + ((s.ev && s.ev.length) ? s.ev.join('\n') : '-');
  }

  render();
  setInterval(paint, 500);
  paint();
})();
