// 触屏诊断面板（仅 ?touchdebug 时加载）
//   mode/inMission : 当前操控模式与战斗状态
//   look/Δ         : 视角合成事件数与最近一帧的位移
//   keys           : 合成的按键事件数
//   mx,my          : 合成光标位置
//   stick/sens     : 摇杆样式与灵敏度
(function () {
  'use strict';
  if (!/[?&]touchdebug\b/.test(location.search)) return;
  if (!window.DT2Input || !window.DT2Input.stats) { console.warn('[touchdebug] DT2Input 未就绪'); return; }

  var panel = document.createElement('div');
  panel.id = 'dt2-adebug';
  // 避开左上角的暂停键：面板放到 HUD 条下方
  panel.style.cssText = 'position:fixed;left:8px;top:22%;z-index:99;padding:8px 10px;border-radius:4px;' +
    'background:rgba(0,0,0,.78);color:#8ef;font:12px/1.5 monospace;white-space:pre';
  document.body.appendChild(panel);

  var box = document.createElement('div');
  box.style.cssText = 'margin-top:6px;display:flex;gap:6px';
  [['A 只改 clientX', 'client'], ['B 只改 movementX', 'move']].forEach(function (p) {
    var b = document.createElement('button');
    b.textContent = p[0];
    b.style.cssText = 'flex:1;padding:4px;border-radius:3px;border:1px solid #7fd;background:#123;color:#8ef;font:11px inherit';
    b.addEventListener('click', function (e) { e.stopPropagation(); window.DT2Input.testLook(p[1]); });
    box.appendChild(b);
  });
  panel.appendChild(box);

  function paint() {
    var s = window.DT2Input.stats();
    var a = (window.DT2Audio && window.DT2Audio.stats) ? window.DT2Audio.stats() : {};
    var text =
      'mode  : ' + s.mode + (s.inMission ? ' · 关卡内' : ' · 关卡外') +
      '\nlook  : ' + s.look + ' 次  lastΔ ' + s.last +
      '\nkeys  : ' + s.keys +
      '\nmouse : ' + s.mx + ',' + s.my +
      '\nstick : ' + s.scheme + '  sens ' + s.sens + '  split ' + Math.round(s.split * 100) + '%' +
      '\naudio : start ' + (a.starts || 0) + ' / stop ' + (a.stops || 0) +
      '\nsfx   : ' + (a.sfx || 0) + '    music : ' + (a.music || 0) +
      '\nmenu  : ' + (s.menu ? '收起中' : '正常') + '   debt ' + (s.debt || 0) +
      '\n--- 最近事件 ---\n' + ((s.ev && s.ev.length) ? s.ev.join('\n') : '-');
    if (panel.firstChild && panel.firstChild.nodeType === 3) panel.firstChild.nodeValue = text;
    else panel.insertBefore(document.createTextNode(text), panel.firstChild);
  }
  setInterval(paint, 500);
  paint();
})();
