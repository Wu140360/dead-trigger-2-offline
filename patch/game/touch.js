// 触屏操控：只在"关卡内"接管，关卡外全部放行（世界地图要拖动/双指缩放）。
//
// 判定依据来自服务端：GET /api/game/state -> {inMission}（运行时在 missionStart/missionEnd 时置位）。
// 关卡内：
//   左半屏按住拖动 -> 浮动摇杆 -> 合成 W/A/S/D
//   右半屏按住拖动 -> 合成 mousemove（视角）
//   右下按钮      -> 开火 / 瞄准 / 换弹（可同时操作：摇杆 + 开火）
// 关卡外：不拦任何手势，点击/拖动/缩放都交给浏览器和游戏自己处理。
(function () {
  'use strict';
  var KEY = 'dt2_input';
  var SENS = 1.25;
  var STICK_KEY = 'dt2_stick';
  var BTN_KEY = 'dt2_buttons';
  function stickStyle() { try { return localStorage.getItem(STICK_KEY) || 'float'; } catch (e) { return 'float'; } }
  function savedButtons() { try { return JSON.parse(localStorage.getItem(BTN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  var DEADZONE = 0.22;
  var DRAG_ON = 10;
  var POLL_MS = 1500;

  function hasTouch() {
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }
  function chosen() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
  function mode() {
    var c = chosen();
    if (c === 'touch' || c === 'mouse') return c;
    return hasTouch() ? 'touch' : 'mouse';
  }

  // ---------------------------------------------------------------- 战斗状态
  var inMission = false, lastPoll = 0;

  function poll() {
    if (mode() !== 'touch') return;
    var now = Date.now();
    if (now - lastPoll < POLL_MS) return;
    lastPoll = now;
    var token = '';
    try { token = localStorage.getItem('dt2_token') || ''; } catch (e) {}
    if (!token) return;
    fetch('/api/game/state', { headers: { 'X-DT2-Token': token } })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        var was = inMission;
        inMission = !!s.inMission;
        if (was !== inMission) {
          padVisible(inMission);
          console.log('[touch] inMission = ' + inMission);
        }
      })
      .catch(function () {});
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
  function moveMouse(x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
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

  // ---------------------------------------------------------------- 控件
  var pad, stick, knob;
  var CSS = [
    '#dt2-pad{position:fixed;inset:0;z-index:30;pointer-events:none;touch-action:none;display:none;',
    'font:13px/1.2 "Microsoft YaHei",sans-serif}',
    '#dt2-pad.on{display:block}',
    '#dt2-stick{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;',
    'border:2px solid rgba(214,178,92,.45);background:rgba(0,0,0,.18);display:none}',
    '#dt2-stick.fixed{display:block;left:112px;bottom:118px;top:auto;opacity:.55}',
    '#dt2-pad.editing .btn{border-style:dashed;border-color:#7fd}',
    '#dt2-pad .tip{position:absolute;left:0;right:0;top:50%;text-align:center;color:#7fd;font-size:13px;display:none}',
    '#dt2-pad.editing .tip{display:block}',
    '#dt2-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;',
    'background:rgba(214,178,92,.55);border:1px solid rgba(255,255,255,.5)}',
    '#dt2-pad .btn{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;',
    'color:#f2e6c8;background:rgba(20,22,24,.5);border:1px solid rgba(214,178,92,.5);',
    'pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none}',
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
    pad = document.createElement('div'); pad.id = 'dt2-pad';
    stick = document.createElement('div'); stick.id = 'dt2-stick';
    knob = document.createElement('div'); knob.id = 'dt2-knob';
    stick.appendChild(knob); pad.appendChild(stick);
    var fire = mkBtn('dt2-fire', '开火'), aim = mkBtn('dt2-aim', '瞄准'), reload = mkBtn('dt2-reload', '换弹');
    [fire, aim, reload].forEach(function (b) { pad.appendChild(b); });
    applyButtonLayout();
    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.textContent = '拖动按钮调整位置，完成后回到面板点「完成」';
    pad.appendChild(tip);
    bindLayoutDrag(fire); bindLayoutDrag(aim); bindLayoutDrag(reload);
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
  function applyButtonLayout() {
    var saved = savedButtons();
    ['dt2-fire', 'dt2-aim', 'dt2-reload'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || !saved[id]) return;
      el.style.left = saved[id].x + 'px';
      el.style.top = saved[id].y + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
  }

  // 编辑模式下拖动按钮
  function bindLayoutDrag(btn) {
    var drag = null;
    btn.addEventListener('touchstart', function (e) {
      if (!pad.classList.contains('editing')) return;
      e.preventDefault(); e.stopPropagation();
      var t = e.changedTouches[0], r = btn.getBoundingClientRect();
      drag = { id: t.identifier, ox: t.clientX - r.left, oy: t.clientY - r.top };
    }, { passive: false });
    btn.addEventListener('touchmove', function (e) {
      if (!drag) return;
      e.preventDefault(); e.stopPropagation();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.identifier !== drag.id) continue;
        var x = Math.max(4, Math.min(window.innerWidth - 60, t.clientX - drag.ox));
        var y = Math.max(4, Math.min(window.innerHeight - 60, t.clientY - drag.oy));
        btn.style.left = x + 'px'; btn.style.top = y + 'px';
        btn.style.right = 'auto'; btn.style.bottom = 'auto';
      }
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (type) {
      btn.addEventListener(type, function (e) {
        if (!drag) return;
        e.stopPropagation();
        drag = null;
        var saved = savedButtons();
        saved[btn.id] = { x: parseInt(btn.style.left, 10) || 0, y: parseInt(btn.style.top, 10) || 0 };
        try { localStorage.setItem(BTN_KEY, JSON.stringify(saved)); } catch (err) {}
      }, { passive: true });
    });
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
  function padVisible(on) {
    if (!pad) return;
    pad.classList.toggle('on', !!on);
    if (!on) { hideStick(); releaseAll(); active = {}; }
  }

  // ---------------------------------------------------------------- 手势（多点）
  // 关卡内：stick / look；关卡外：ui（拖拽=地图平移，双指=缩放，轻点=点击）
  var active = {};
  var uiDrag = null;      // { id, x, y, moved, downSent }
  var pinch = null;       // { dist, midX, midY }

  function hasRole(role) {
    for (var k in active) if (active[k].role === role) return true;
    return false;
  }

  // 页面自己的界面（悬浮球、设置面板、按钮）不参与手势合成，
  // 否则 preventDefault 会吃掉它们的 DOM 点击，还会把拖动传给游戏（表现为"拖球把地图也拖了"）。
  var UI_SELECTOR = '#dt2-panel,#dt2-fab,#dt2-toast,#dt2-pad .btn';
  function isOwnUI(node) {
    while (node && node !== document.body) {
      if (node.id === 'dt2-panel' || node.id === 'dt2-fab' || node.id === 'dt2-toast') return true;
      if (node.classList && node.classList.contains('btn') && node.closest('#dt2-pad')) return true;
      node = node.parentNode;
    }
    return false;
  }

  function onStart(e) {
    if (mode() !== 'touch') return;
    if (isOwnUI(e.target)) return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (e.target && e.target.classList && e.target.classList.contains('btn')) continue;
      if (active[t.identifier]) continue;
      if (!inMission) {
        active[t.identifier] = { role: 'ui', x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, dragged: false };
        continue;
      }
      var role = t.clientX < window.innerWidth * 0.45 ? 'stick' : 'look';
      if (hasRole(role)) continue;
      active[t.identifier] = { role: role, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, dragged: false };
      if (role === 'stick') showStick(t.clientX, t.clientY);
    }
    // 关卡外：两根手指进入缩放模式
    if (!inMission && countRole('ui') >= 2) startPinch(e);
  }

  function countRole(role) {
    var n = 0;
    for (var k in active) if (active[k].role === role) n++;
    return n;
  }
  function uiTouches(e) {
    var out = [];
    for (var i = 0; i < e.touches.length; i++) {
      var t = e.touches[i];
      if (active[t.identifier] && active[t.identifier].role === 'ui') out.push(t);
    }
    return out;
  }

  function onMove(e) {
    if (mode() !== 'touch') return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i], a = active[t.identifier];
      if (!a) continue;
      var dx = t.clientX - a.x, dy = t.clientY - a.y;
      if (!a.dragged) {
        if (Math.abs(t.clientX - a.x0) + Math.abs(t.clientY - a.y0) < DRAG_ON) continue;
        a.dragged = true;
      }
      e.preventDefault();
      a.x = t.clientX; a.y = t.clientY;
      if (a.role === 'stick') { moveStick(a); continue; }
      if (a.role === 'look') { lookEvent(dx * SENS, dy * SENS); continue; }
      // ui：地图平移 / 缩放
      if (pinch) { updatePinch(e); continue; }
      if (!uiDrag || uiDrag.id !== t.identifier) {
        uiDrag = { id: t.identifier, x: a.x0, y: a.y0, downSent: false };
        moveMouse(a.x0, a.y0);
        mouseButton(0, true, a.x0, a.y0);
        uiDrag.downSent = true;
      }
      mouseMoveRaw(t.clientX, t.clientY);
    }
  }

  function mouseMoveRaw(x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    mx = x; my = y;
    var e = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
    canvas.dispatchEvent(e);
  }

  function startPinch(e) {
    var ts = uiTouches(e);
    if (ts.length < 2) return;
    if (uiDrag && uiDrag.downSent) { mouseButton(0, false, uiDrag.x, uiDrag.y); uiDrag = null; }
    pinch = { dist: touchDist(ts), x: (ts[0].clientX + ts[1].clientX) / 2, y: (ts[0].clientY + ts[1].clientY) / 2 };
  }
  function updatePinch(e) {
    var ts = uiTouches(e);
    if (ts.length < 2) return;
    var d = touchDist(ts);
    var delta = (pinch.dist - d) * 1.2;      // 手指张开 = 放大 = 滚轮向上（负 deltaY）
    if (Math.abs(delta) > 0.5) wheel(delta, (ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2);
    pinch.dist = d;
  }
  function touchDist(ts) {
    var dx = ts[0].clientX - ts[1].clientX, dy = ts[0].clientY - ts[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function wheel(deltaY, x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new WheelEvent('wheel', { deltaY: deltaY, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true });
    canvas.dispatchEvent(e);
  }

  function onEnd(e) {
    if (mode() !== 'touch') return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i], a = active[t.identifier];
      if (!a) continue;
      if (a.role === 'stick') {
        hideStick(); releaseAll();
        if (!a.dragged) { e.preventDefault(); tap(a.x0, a.y0); }   // 左上角暂停键等
      }
      else if (a.role === 'look') { if (!a.dragged) { e.preventDefault(); tap(a.x0, a.y0); } }
      else {
        e.preventDefault();
        if (uiDrag && uiDrag.id === t.identifier) {
          if (uiDrag.downSent) mouseButton(0, false, t.clientX, t.clientY);
          uiDrag = null;
        } else if (!a.dragged) {
          tap(a.x0, a.y0);
        }
      }
      delete active[t.identifier];
    }
    if (countRole('ui') < 2) pinch = null;
  }

  function tap(x, y) {
    moveMouse(x, y);
    setTimeout(function () {
      mouseButton(0, true, x, y);
      setTimeout(function () { mouseButton(0, false, x, y); }, 60);
    }, 0);
  }

  function showStick(x, y) {
    if (!stick) return;
    if (stickStyle() === 'fixed') {           // 固定摇杆：位置不动，只回中
      stick.classList.add('fixed');
      knob.style.transform = 'translate(0,0)';
      return;
    }
    stick.style.display = 'block';
    stick.style.left = x + 'px';
    stick.style.top = y + 'px';
    knob.style.transform = 'translate(0,0)';
  }
  function hideStick() {
    if (!stick) return;
    knob.style.transform = 'translate(0,0)';
    if (stickStyle() === 'fixed') return;     // 固定样式常驻
    stick.style.display = 'none';
  }
  function stickCenter() {
    if (stickStyle() === 'fixed' && stick) {
      var r = stick.getBoundingClientRect();
      if (r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return null;
  }
  function moveStick(a) {
    var c = stickCenter(), R = 60;
    var dx = a.x - (c ? c.x : a.x0), dy = a.y - (c ? c.y : a.y0);
    var len = Math.sqrt(dx * dx + dy * dy), k = len > R ? R / len : 1;
    var sx = dx * k, sy = dy * k;
    knob.style.transform = 'translate(' + sx + 'px,' + sy + 'px)';
    var nx = sx / R, ny = sy / R;
    setKey('KeyA', nx < -DEADZONE);
    setKey('KeyD', nx > DEADZONE);
    setKey('KeyW', ny < -DEADZONE);
    setKey('KeyS', ny > DEADZONE);
  }

  // ---------------------------------------------------------------- 应用
  function apply() {
    var m = mode();
    window.__dt2Input = m;
    var touch = m === 'touch';
    document.documentElement.classList.toggle('dt2-touch', touch);
    document.documentElement.classList.toggle('dt2-mouse', !touch);
    if (touch) {
      buildPad();
      refreshStickStyle();
      document.addEventListener('touchstart', onStart, { capture: true, passive: true });
      document.addEventListener('touchmove', onMove, { capture: true, passive: false });
      document.addEventListener('touchend', onEnd, { capture: true, passive: false });
      document.addEventListener('touchcancel', onEnd, { capture: true, passive: true });
      poll();
      setInterval(poll, POLL_MS);
    } else if (pad) {
      padVisible(false);
    }
    console.log('[touch] mode = ' + m + (hasTouch() ? ' (device has touch)' : ' (no touch points)'));
  }

  function refreshStickStyle() {
    if (!stick) return;
    stick.classList.toggle('fixed', stickStyle() === 'fixed');
    if (stickStyle() !== 'fixed') stick.style.display = 'none';
  }

  window.DT2Input = {
    mode: mode,
    stick: stickStyle,
    setStick: function (v) {
      try { localStorage.setItem(STICK_KEY, v); } catch (e) {}
      refreshStickStyle();
    },
    customize: function (on) {
      if (!pad) return;
      pad.classList.toggle('editing', !!on);
      if (on) { pad.classList.add('on'); refreshStickStyle(); }
    },
    hasTouch: hasTouch,
    inMission: function () { return inMission; },
    set: function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} location.reload(); },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
