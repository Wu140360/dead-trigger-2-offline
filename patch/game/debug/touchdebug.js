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
  panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;padding:8px 10px;border-radius:4px;' +
    'background:rgba(0,0,0,.78);color:#8ef;font:12px/1.5 monospace;white-space:pre;pointer-events:none';
  document.body.appendChild(panel);

  function paint() {
    var s = window.DT2Input.stats();
    panel.textContent =
      'mode  : ' + s.mode + (s.inMission ? ' · 关卡内' : ' · 关卡外') +
      '\nlook  : ' + s.look + ' 次  lastΔ ' + s.last +
      '\nkeys  : ' + s.keys +
      '\nmouse : ' + s.mx + ',' + s.my +
      '\nstick : ' + s.stick + '  sens ' + s.sens;
  }
  setInterval(paint, 500);
  paint();
})();
