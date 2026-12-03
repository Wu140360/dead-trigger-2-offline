// 触屏模式：虚拟摇杆是"补"出来的，但点击必须交给浏览器。
//
// 这个 WebGL 包是桌面构建，游戏只认鼠标键盘：
//   - 点击/菜单：不能拦，交给浏览器的"触摸兼容鼠标事件"（touchend 后自动发 mousedown/mouseup/click）
//   - 移动视角：触摸不会变成鼠标，所以在页面层合成（左半屏摇杆 -> WASD，右半屏拖动 -> mousemove）
//
// 所以这里的策略是：**轻点一律放行，只有按住拖动才接管**。
// 这样"开始游戏"这类按钮是原生点击，摇杆/视角是我们合成的。
(function () {
  'use strict';
  var KEY = 'dt2_input';
  var SENS = 1.25;        // 视角灵敏度
  var DEADZONE = 0.22;    // 摇杆死区
  var DRAG_ON = 10;       // 超过这个位移才算"拖动"，否则当点击放行

  function hasTouch() {
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }
  function chosen() {
    try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; }
  }
  function mode() {
    var c = chosen();
    if (c === 'touch' || c === 'mouse') return c;
    return hasTouch() ? 'touch' : 'mouse';
  }

  // ---------------------------------------------------------------- 合成输入
  var KEYS = { KeyW: 87, KeyA: 65, KeyS: 83, KeyD: 68, KeyR: 82 };
  var held = {};

  function keyEvent(type, code) {
    var kc = KEYS[code];
    var e = new KeyboardEvent(type, { bubbles: true, cancelable: true, key: code, code: code });
    try {
      Object.defineProperty(e, 'keyCode', { get: function () { return kc; } });
      Object.defineProperty(e, 'which', { get: function () { return kc; } });
    } catch (err) {}
    document.dispatchEvent(e);
    try { window.dispatchEvent(e); } catch (err) {}
  }
  function setKey(code, down) {
    if (!!held[code] === !!down) return;
    held[code] = !!down;
    keyEvent(down ? 'keydown' : 'keyup', code);
  }
  function releaseAll() { ['KeyW', 'KeyA', 'KeyS', 'KeyD'].forEach(function (k) { setKey(k, false); }); }

  var mx = 0, my = 0;
  function lookEvent(dx, dy) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    mx += dx; my += dy;
    var e = new MouseEvent('mousemove', { clientX: mx, clientY: my, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(e, 'movementX', { get: function () { return dx; } });
      Object.defineProperty(e, 'movementY', { get: function () { return dy; } });
    } catch (err) {}
    canvas.dispatchEvent(e);
  }
  // Unity 的点击用的是"上一次 mousemove 的位置"，所以必须先补一条同坐标的 mousemove
  function tap(x, y) {
    stat.tap += 1; lastTap = Math.round(x) + ',' + Math.round(y); paint();
    moveMouse(x, y);
    setTimeout(function () {
      mouseButton(0, true, x, y);
      setTimeout(function () { mouseButton(0, false, x, y); }, 60);
    }, 0);
  }
  function moveMouse(x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(e, 'movementX', { get: function () { return 0; } });
      Object.defineProperty(e, 'movementY', { get: function () { return 0; } });
    } catch (err) {}
    canvas.dispatchEvent(e);
    document.dispatchEvent(e);
    mx = x; my = y;
  }

  function mouseButton(button, down, x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var cx = typeof x === 'number' ? x : mx, cy = typeof y === 'number' ? y : my;
    var e = new MouseEvent(down ? 'mousedown' : 'mouseup', {
      clientX: cx, clientY: cy, button: button, buttons: down ? (button === 2 ? 2 : 1) : 0,
      bubbles: true, cancelable: true,
    });
    canvas.dispatchEvent(e);
    document.dispatchEvent(e);
  }

  // ---------------------------------------------------------------- 摇杆外观
  var pad, stick, knob;
  var CSS = [
    '#dt2-pad{position:fixed;inset:0;z-index:30;pointer-events:none;touch-action:none;',
    'font:13px/1.2 "Microsoft YaHei",sans-serif}',
    '#dt2-stick{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;',
    'border:2px solid rgba(214,178,92,.45);background:rgba(0,0,0,.18);display:none}',
    '#dt2-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;',
    'background:rgba(214,178,92,.55);border:1px solid rgba(255,255,255,.5)}',
    '#dt2-pad .btn{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;',
    'color:#f2e6c8;background:rgba(20,22,24,.5);border:1px solid rgba(214,178,92,.5);',
    'pointer-events:auto;touch-action:none;user-select:none}',
    '#dt2-pad .btn.active{background:rgba(214,178,92,.65);color:#1a1408}',
    '#dt2-fire{right:26px;bottom:34px;width:88px;height:88px;font-size:15px}',
    '#dt2-aim{right:124px;bottom:44px;width:64px;height:64px}',
    '#dt2-reload{right:40px;bottom:136px;width:56px;height:56px;font-size:12px}',
  ].join('');

  function buildPad() {
    if (pad) return;
    var style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    pad = document.createElement('div');
    pad.id = 'dt2-pad';
    stick = document.createElement('div'); stick.id = 'dt2-stick';
    knob = document.createElement('div'); knob.id = 'dt2-knob';
    stick.appendChild(knob);
    pad.appendChild(stick);
    var fire = mkBtn('dt2-fire', '开火'), aim = mkBtn('dt2-aim', '瞄准'), reload = mkBtn('dt2-reload', '换弹');
    pad.appendChild(fire); pad.appendChild(aim); pad.appendChild(reload);
    document.body.appendChild(pad);
    bindHold(fire, 0);
    bindHold(aim, 2);
    reload.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      reload.classList.add('active');
      setKey('KeyR', true);
      setTimeout(function () { setKey('KeyR', false); reload.classList.remove('active'); }, 120);
    }, { passive: false });
  }
  function mkBtn(id, text) {
    var b = document.createElement('div');
    b.className = 'btn'; b.id = id; b.textContent = text;
    return b;
  }
  function bindHold(btn, button) {
    btn.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('active');
      mouseButton(button, true);
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (t) {
      btn.addEventListener(t, function (e) {
        e.preventDefault(); e.stopPropagation();
        btn.classList.remove('active');
        mouseButton(button, false);
      }, { passive: false });
    });
  }

  // ---------------------------------------------------------------- 手势
  var drag = null;   // { id, side, x0, y0, x, y, active }

  function onStart(e) {
    if (mode() !== 'touch' || drag) return;
    var t = e.changedTouches[0];
    if (!t) return;
    // 按钮上的触摸由按钮自己处理
    if (e.target && e.target.classList && e.target.classList.contains('btn')) return;
    mx = t.clientX; my = t.clientY;
    drag = { id: t.identifier, side: t.clientX < window.innerWidth * 0.45 ? 'stick' : 'look',
      x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, active: false };
    if (drag.side === 'stick') showStick(t.clientX, t.clientY);
    // 注意：这里不 preventDefault —— 轻点要留给浏览器生成原生点击
  }

  function onMove(e) {
    if (!drag) return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (t.identifier !== drag.id) continue;
      var dx = t.clientX - drag.x, dy = t.clientY - drag.y;
      if (!drag.active) {
        var total = Math.abs(t.clientX - drag.x0) + Math.abs(t.clientY - drag.y0);
        if (total < DRAG_ON) return;
        drag.active = true;                 // 认定是拖动，开始接管
      }
      e.preventDefault();                   // 拖动时禁止页面手势
      drag.x = t.clientX; drag.y = t.clientY;
      if (drag.side === 'stick') moveStick(t);
      else lookEvent(dx * SENS, dy * SENS);
    }
  }

  function onEnd(e) {
    if (!drag) return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier !== drag.id) continue;
      if (drag.side === 'stick') { hideStick(); releaseAll(); }
      else if (!drag.active) { e.preventDefault(); tap(drag.x0, drag.y0); }
      drag = null;
    }
  }

  function showStick(x, y) {
    if (!stick) return;
    stick.style.display = 'block';
    stick.style.left = x + 'px';
    stick.style.top = y + 'px';
    knob.style.transform = 'translate(0,0)';
  }
  function hideStick() {
    if (!stick) return;
    stick.style.display = 'none';
    knob.style.transform = 'translate(0,0)';
  }
  function moveStick(t) {
    var R = 60, dx = t.clientX - drag.x0, dy = t.clientY - drag.y0;
    var len = Math.sqrt(dx * dx + dy * dy), k = len > R ? R / len : 1;
    var sx = dx * k, sy = dy * k;
    knob.style.transform = 'translate(' + sx + 'px,' + sy + 'px)';
    var nx = sx / R, ny = sy / R;
    setKey('KeyA', nx < -DEADZONE);
    setKey('KeyD', nx > DEADZONE);
    setKey('KeyW', ny < -DEADZONE);
    setKey('KeyS', ny > DEADZONE);
  }

  // ---------------------------------------------------------------- 诊断面板（?touchdebug）
  var dbg = null, stat = { touch: 0, move: 0, down: 0, up: 0, click: 0, tap: 0, canvasHit: 0 };

  function buildDebug() {
    if (!/[?&]touchdebug\b/.test(location.search) || dbg) return;
    dbg = document.createElement('div');
    dbg.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;padding:8px 10px;border-radius:4px;' +
      'background:rgba(0,0,0,.75);color:#8ef;font:12px/1.5 monospace;pointer-events:none;white-space:pre';
    document.body.appendChild(dbg);
    ['touchstart', 'touchmove', 'touchend'].forEach(function (t) {
      document.addEventListener(t, function () { stat[t === 'touchstart' ? 'touch' : t === 'touchmove' ? 'move' : 'up'] += 1; paint(); }, true);
    });
    ['mousedown', 'mouseup', 'click'].forEach(function (t) {
      document.addEventListener(t, function (e) {
        stat[t === 'mousedown' ? 'down' : t === 'mouseup' ? 'up' : 'click'] += 1;
        if (e.target && e.target.id === 'canvas') stat.canvasHit += 1;
        paint();
      }, true);
    });
    paint();
  }
  function paint() {
    if (!dbg) return;
    dbg.textContent = 'touch ' + stat.touch + '  move ' + stat.move + '  up ' + stat.up +
      '\nmouse  down ' + stat.down + '  up ' + stat.up + '  click ' + stat.click +
      '\ncanvas 收到 ' + stat.canvasHit + '  | 合成点击 ' + stat.tap +
      '\ntap @ ' + (lastTap || '-');
  }
  var lastTap = null;

  // ---------------------------------------------------------------- 模式应用
  function apply() {
    var m = mode();
    window.__dt2Input = m;
    var touch = m === 'touch';
    document.documentElement.classList.toggle('dt2-touch', touch);
    document.documentElement.classList.toggle('dt2-mouse', !touch);

    var canvas = document.getElementById('canvas');
    var stage = document.getElementById('dt2-stage');
    // 这里不再设 touch-action:none：它会让 Chrome 不再生成"触摸兼容鼠标事件"，
    // 页面本身是 fixed + overflow:hidden，不需要靠它来禁滚动（缩放由 viewport 挡住）。
    [canvas, stage].forEach(function (n) { if (n) n.style.touchAction = ''; });

    if (touch) {
      buildPad();
      pad.style.display = 'block';
      buildDebug();
      document.addEventListener('touchstart', onStart, { capture: true, passive: true });
      document.addEventListener('touchmove', onMove, { capture: true, passive: false });
      document.addEventListener('touchend', onEnd, { capture: true, passive: false });
      document.addEventListener('touchcancel', onEnd, { capture: true, passive: true });
    } else if (pad) {
      pad.style.display = 'none';
      releaseAll();
    }
    console.log('[touch] mode = ' + m + (hasTouch() ? ' (device has touch)' : ' (no touch points)'));
  }

  window.DT2Input = {
    mode: mode,
    hasTouch: hasTouch,
    set: function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} location.reload(); },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
