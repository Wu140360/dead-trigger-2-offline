// 触屏模拟层 —— 按游戏本体 PlayerControlsTouch 的模型重建。
//
// 逆向依据（dump.cs + global-metadata.dat）：
//   PlayerControlsTouch : leftArea(移动) / rightArea(视角) 两个矩形
//                         m_MoveJoystick = JoystickFloating(Rect) 或 JoystickFixed(DeadZone)
//   GuiOptions          : m_ControlScheme(Floating=0/Fixed=1)、invertYAxis、leftHandAiming、internalSensitivity(0.5)
//   E_GamepadAction     : Fire / Reload / Pause / PrevWeapon
//
// 引擎层（Unity 5.3 WebGL）没有接触摸，Input.GetTouch 永远是空的，
// 所以这里在页面层把触摸翻译成引擎认识的输入：
//   - 视角：只发 movementX/movementY（实测引擎读这个，不读 clientX）
//   - 移动：合成 WASD 按键
//   - 点击：光标临时挪到目标点 → 按下 → 隔一帧抬起（引擎靠最后一条 mousemove 判定命中）
//   - 开火/瞄准：先把光标挪回屏幕中心，避免点到上一次的 HUD 按钮
(function () {
  'use strict';

  var STORE = 'dt2_touch';          // 本模块的设置
  var MODE_KEY = 'dt2_input';       // 自动 / 键鼠 / 触屏

  // ---------------------------------------------------------------- 配置
  var cfg = {
    scheme: 'float',      // float=浮动 / fixed=固定（对应 m_ControlScheme）
    deadzone: 0.15,       // 摇杆死区（对应 JoystickFixed.DeadZone 的概念）
    split: 0.45,          // 左右分界（左区比例）
    leftHand: false,      // 左手模式：左右区互换（对应 leftHandAiming）
    invertY: false,       // Y 轴反转
    sens: 1.25,           // 视角灵敏度
    buttons: {},          // 每个按钮的位置与大小
  };

  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {};
    Object.keys(cfg).forEach(function (k) {
      if (saved[k] !== undefined && saved[k] !== null) cfg[k] = saved[k];
    });
  } catch (e) {}

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) {}
  }

  function windowSize() {
    return {
      w: window.innerWidth || document.documentElement.clientWidth || 960,
      h: window.innerHeight || document.documentElement.clientHeight || 540,
    };
  }

  function chosen() {
    try { return localStorage.getItem(MODE_KEY) || 'auto'; } catch (e) { return 'auto'; }
  }
  function hasTouch() {
    return ('ontouchstart' in window) || (navigator.maxTouchPoints || 0) > 0;
  }
  // ?touchnative 用于验证"引擎本身认不认触摸"（完全不合成）
  function nativeTest() { return /[?&]touchnative\b/.test(location.search); }
  function mode() {
    if (nativeTest()) return 'native';
    var c = chosen();
    if (c === 'touch' || c === 'mouse') return c;
    return hasTouch() ? 'touch' : 'mouse';
  }

  // ---------------------------------------------------------------- 战斗状态
  var inMission = false;
  var firstTapDone = false;   // 每关第一下轻点放行给引擎（它需要一次可信输入才激活）

  function focusCanvas() {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    try {
      if (canvas.tabIndex < 0) canvas.tabIndex = -1;
      canvas.focus();
    } catch (e) {}
  }

  function onMissionChange(v) {
    inMission = !!v;
    if (inMission) {
      firstTapDone = false;
      setHome();
      focusCanvas();
    }
    padVisible(inMission);
    console.log('[touch] inMission = ' + inMission);
  }

  // ---------------------------------------------------------------- 光标与视角
  var mx = 0, my = 0;
  var HOME = { x: 0, y: 0 };
  var pendingX = 0, pendingY = 0;

  function setHome() {
    var s = windowSize();
    HOME.x = Math.round(s.w / 2);
    HOME.y = Math.round(s.h / 2);
    mx = HOME.x; my = HOME.y;
  }

  // 只挪位置，不产生视角位移
  function warp(x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(e, 'movementX', { get: function () { return 0; } });
      Object.defineProperty(e, 'movementY', { get: function () { return 0; } });
    } catch (err) {}
    canvas.dispatchEvent(e);
    mx = x; my = y;
  }

  // 视角：位移进队列，每帧发一条 movementX（引擎按整数取整，慢速拖动也要有反应）
  function look(dx, dy) {
    if (cfg.invertY) dy = -dy;
    pendingX += dx;
    pendingY += dy;
    if (!lookOn) { lookOn = true; requestAnimationFrame(flushLook); }
  }

  var lookOn = false, sentX = 0, sentY = 0, stall = 0;

  function flushLook() {
    var tx = Math.round(pendingX), ty = Math.round(pendingY);
    // 零头不足 1 像素时引擎会吃掉，卡了 8 帧就补一格
    if (tx === sentX && ty === sentY &&
        (Math.abs(pendingX - sentX) > 0.15 || Math.abs(pendingY - sentY) > 0.15)) {
      if (++stall >= 8) {
        if (Math.abs(pendingX - sentX) > 0.15) { tx = sentX + (pendingX > sentX ? 1 : -1); pendingX = tx; }
        if (Math.abs(pendingY - sentY) > 0.15) { ty = sentY + (pendingY > sentY ? 1 : -1); pendingY = ty; }
        stall = 0;
      }
    } else {
      stall = 0;
    }
    if (tx !== sentX || ty !== sentY) dispatchLook(tx - sentX, ty - sentY);
    sentX = tx; sentY = ty;
    if (Math.abs(pendingX - sentX) > 0.15 || Math.abs(pendingY - sentY) > 0.15) {
      requestAnimationFrame(flushLook);
    } else {
      lookOn = false;
    }
  }

  function dispatchLook(dx, dy) {
    if (!dx && !dy) return;
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new MouseEvent('mousemove', { clientX: mx, clientY: my, bubbles: true, cancelable: true });
    try {
      Object.defineProperty(e, 'movementX', { get: function () { return dx; } });
      Object.defineProperty(e, 'movementY', { get: function () { return dy; } });
    } catch (err) {}
    canvas.dispatchEvent(e);
    dbg.look++; dbg.last = Math.round(dx * 10) / 10;
  }

  // ---------------------------------------------------------------- 键鼠事件
  var dbg = { look: 0, last: 0, keys: 0 };
  var lastTouchAt = 0;      // 最后一次触摸的时间戳

  // 关键判定点上报到服务端 data/touch.log（与游戏日志分开）
  var evRing = [], sendQ = [], sending = false;
  function logEv(tag, data) {
    var now = new Date().toISOString().slice(11, 23);
    var line = now + ' ' + tag + ' ' + JSON.stringify(data || {});
    evRing.push(line);
    if (evRing.length > 6) evRing.shift();
    sendQ.push({ tag: tag, data: data || {} });
    flushLog();
  }
  function flushLog() {
    if (sending || !sendQ.length) return;
    sending = true;
    var item = sendQ.shift();
    fetch('/api/touch-log', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(item),
    }).catch(function () {}).then(function () { sending = false; setTimeout(flushLog, 30); });
  }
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
  }
  function setKey(code, down) {
    if (!!held[code] === !!down) return;
    held[code] = !!down;
    dbg.keys++;
    keyEvent(down ? 'keydown' : 'keyup', code);
  }
  function releaseAll() { ['KeyW', 'KeyA', 'KeyS', 'KeyD'].forEach(function (k) { setKey(k, false); }); }

  function mouseButton(button, down, x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var cx = typeof x === 'number' ? x : mx, cy = typeof y === 'number' ? y : my;
    var e = new MouseEvent(down ? 'mousedown' : 'mouseup', {
      clientX: cx, clientY: cy, button: button, buttons: down ? (button === 2 ? 2 : 1) : 0,
      bubbles: true, cancelable: true,
    });
    canvas.dispatchEvent(e);
  }

  // 点 UI：挪到目标点 → 按下 → 隔一帧抬起。
  // 抬起后不能立刻挪走：引擎要等 mouseup 结算完才判定"点中了"，位置一离开就落空。
  var tapCount = 0;          // 合成点击次数（仅统计 tap）
  var downCount = 0, upCount = 0;   // 触摸按下/松开的原始次数，用于扣除它们产生的音效

  function sfxDebt() { return downCount * 2 + upCount * 1; }

  var clickSeq = 0;

  function tap(x, y) {
    tapCount++;
    clickSeq++;
    if (/[?&](touchdebug|audioasm)\b/.test(location.search)) {
      fetch('/api/audio-log', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: [{ tag: 'C', data: { t: Date.now(), x: Math.round(x), y: Math.round(y), seq: clickSeq } }] }),
      }).catch(function () {});
    }
    warp(x, y);
    setTimeout(function () {
      mouseButton(0, true, x, y);
      setTimeout(function () { mouseButton(0, false, x, y); }, 60);
    }, 0);
  }

  // 地图拖拽（关卡外）：直接透传 clientX/Y，不需要 movementX
  function dragMove(x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true });
    canvas.dispatchEvent(e);
    mx = x; my = y;
  }

  function wheel(deltaY, x, y) {
    var canvas = document.getElementById('canvas');
    if (!canvas) return;
    var e = new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: deltaY, bubbles: true, cancelable: true });
    canvas.dispatchEvent(e);
  }

  // ---------------------------------------------------------------- 区域与摇杆
  // leftArea / rightArea：对应游戏的 leftArea / rightArea 两个矩形
  function areas() {
    var s = windowSize();
    var left = s.w * cfg.split;
    if (!cfg.leftHand) {
      return { move: { x0: 0, x1: left }, look: { x0: left, x1: s.w }, w: s.w, h: s.h };
    }
    return { move: { x0: s.w - left, x1: s.w }, look: { x0: 0, x1: s.w - left }, w: s.w, h: s.h };
  }

  // 顶部一条留给 HUD（暂停键等），不参与摇杆/视角，点它按 UI 处理
  // 按截图实测：暂停键 y≈22~78（483 高）≈16%，取 17% 盖住整个按钮
  var HUD_TOP = 0.17;

  function inArea(a, x, y) {
    var s = windowSize();
    return x >= a.x0 && x < a.x1 && y >= s.h * HUD_TOP && y <= s.h;
  }

  var stick, knob, knobBase;

  function stickGeometry() {
    var a = areas();
    var cx, cy;
    if (cfg.scheme === 'fixed') {
      var w = a.move.x1 - a.move.x0;
      cx = a.move.x0 + w * 0.5;
      cy = a.h * 0.76;
    } else {
      cx = stick ? (parseFloat(stick.style.left) || 0) : 0;
      cy = stick ? (parseFloat(stick.style.top) || 0) : 0;
    }
    return { cx: cx, cy: cy, r: 60 };
  }

  function showStick(x, y) {
    if (!stick) return;
    if (cfg.scheme === 'fixed') {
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
    if (cfg.scheme !== 'fixed') stick.style.display = 'none';
  }

  function applyStickScheme() {
    if (!stick) return;
    if (cfg.scheme === 'fixed') {
      var a = areas(), w = a.move.x1 - a.move.x0, s = windowSize();
      stick.classList.add('fixed');
      stick.style.left = (a.move.x0 + w * 0.5) + 'px';
      stick.style.top = (s.h * 0.76) + 'px';
      stick.style.display = 'block';
    } else {
      stick.classList.remove('fixed');
      stick.style.display = 'none';
    }
  }

  // 摇杆位移 → WASD（带死区）
  function moveByStick(dx, dy) {
    var R = 60, g = stickGeometry();
    var nx = dx / R, ny = dy / R;
    var len = Math.sqrt(nx * nx + ny * ny);
    if (len > 1) { nx /= len; ny /= len; }
    var dz = cfg.deadzone;
    if (Math.abs(nx) < dz) nx = 0;
    if (Math.abs(ny) < dz) ny = 0;
    setKey('KeyD', nx > 0.02);
    setKey('KeyA', nx < -0.02);
    setKey('KeyW', ny < -0.02);     // 向上拖 = 前进
    setKey('KeyS', ny > 0.02);      // 向下拖 = 后退
  }

  // ---------------------------------------------------------------- 手势
  var active = {};
  var uiDrag = null;
  var pinch = null;
  var DRAG_ON = 4;

  function isOwnUI(node) {
    while (node && node !== document.body) {
      if (node.id === 'dt2-panel' || node.id === 'dt2-fab' || node.id === 'dt2-toast' ||
          node.id === 'dt2-adebug' || node.id === 'dt2-adiag') return true;
      if (node.classList && node.classList.contains('btn') && node.closest('#dt2-pad')) return true;
      node = node.parentNode;
    }
    return false;
  }

  function hasRole(role) {
    for (var k in active) if (active[k].role === role) return true;
    return false;
  }
  function countRole(role) {
    var n = 0;
    for (var k in active) if (active[k].role === role) n++;
    return n;
  }

  function onStart(e) {
    if (mode() !== 'touch') return;
    if (isOwnUI(e.target)) return;
    focusCanvas();

    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i];
      if (active[t.identifier]) continue;
      var a = areas();
      var role;
      if (inMission) {
        if (countRole('look') === 0 && inArea(a.look, t.clientX, t.clientY)) role = 'look';
        else if (countRole('stick') === 0 && inArea(a.move, t.clientX, t.clientY)) role = 'stick';
        else role = 'ui';
      } else {
        role = 'ui';
      }
      downCount++;
      lastTouchAt = Date.now();
      active[t.identifier] = { role: role, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY, dragged: false, sent: false };
      if (role === 'stick' && !menuMode) showStick(t.clientX, t.clientY);   // 菜单态不画摇杆
    }
    // 关卡外：两根手指一落下就进缩放（否则第二根手指会被当成新的拖动起点，地图会跳）
    if (!inMission && !pinch && countRole('ui') >= 2) startPinch(e);
  }

  function onMove(e) {
    if (mode() !== 'touch') return;
    // 合并事件：浏览器会把高频移动合并，逐个处理能让拖动更跟手
    var pts = (typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents().length)
      ? e.getCoalescedEvents() : [e];
    for (var pi = 0; pi < pts.length; pi++) {
      handleMove(pts[pi], pi === pts.length - 1 ? e : pts[pi]);
    }
  }

  function handleMove(ev, orig) {
    var e = orig || ev;
    for (var i = 0; i < ev.changedTouches.length; i++) {
      var t = ev.changedTouches[i], a = active[t.identifier];
      if (!a) continue;
      var dx = t.clientX - a.x, dy = t.clientY - a.y;
      if (!a.dragged) {
        if (Math.abs(t.clientX - a.x0) + Math.abs(t.clientY - a.y0) < DRAG_ON) continue;
        a.dragged = true;

      }
      e.preventDefault();
      a.x = t.clientX; a.y = t.clientY;

      if (a.role === 'stick') { stickToCenter(a); continue; }
      if (a.role === 'look') {
        var gx = !a.sent ? (t.clientX - a.x0) : dx;
        var gy = !a.sent ? (t.clientY - a.y0) : dy;
        a.sent = true;
        look(gx * cfg.sens, gy * cfg.sens);
        continue;
      }
      // 关卡外：拖地图 / 双指缩放（与重写前版本一致）
      if (pinch) { updatePinch(e); continue; }
      if (!uiDrag || uiDrag.id !== t.identifier) {
        uiDrag = { id: t.identifier, x: a.x0, y: a.y0, downSent: false };
        warp(a.x0, a.y0);
        mouseButton(0, true, a.x0, a.y0);
        uiDrag.downSent = true;
      }
      dragMove(t.clientX, t.clientY);
    }
  }

  function stickToCenter(a) {
    var g = stickGeometry();
    var dx = a.x - (cfg.scheme === 'fixed' ? g.cx : a.x0);
    var dy = a.y - (cfg.scheme === 'fixed' ? g.cy : a.y0);
    var len = Math.sqrt(dx * dx + dy * dy), R = 60;
    if (len > R) { dx = dx * R / len; dy = dy * R / len; }
    if (knob) knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    moveByStick(dx, dy);
  }

  function touchDist(ts) {
    var a = ts[0], b = ts[1];
    return Math.sqrt(Math.pow(a.clientX - b.clientX, 2) + Math.pow(a.clientY - b.clientY, 2));
  }
  function uiTouches(e) {
    var out = [];
    for (var i = 0; i < e.touches.length; i++) {
      var t = e.touches[i];
      if (active[t.identifier] && active[t.identifier].role === 'ui') out.push(t);
    }
    return out;
  }
  function touchDist(ts) {
    var dx = ts[0].clientX - ts[1].clientX, dy = ts[0].clientY - ts[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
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
    var delta = (pinch.dist - d) * 1.2;      // 手指张开 = 放大
    if (Math.abs(delta) > 0.5) wheel(delta, (ts[0].clientX + ts[1].clientX) / 2, (ts[0].clientY + ts[1].clientY) / 2);
    pinch.dist = d;
  }

  function onEnd(e) {
    if (mode() !== 'touch') return;
    for (var i = 0; i < e.changedTouches.length; i++) {
      var t = e.changedTouches[i], a = active[t.identifier];
      upCount++;
      lastTouchAt = Date.now();
      delete active[t.identifier];
      if (!a) continue;

      // 菜单态的第一下轻点：放行给引擎（原生事件才能重新激活输入），不做合成、不拦截。
      // 暂停键除外——那次点击要用来退出菜单。
      if (!a.dragged && menuMode && !menuTapDone && !inPauseZone(a.x0, a.y0)) {
        menuTapDone = true;
        logEv('menu-firsttap', { x: Math.round(a.x0), y: Math.round(a.y0), role: a.role });
        continue;
      }
      if (a.role === 'stick') {
        hideStick();
        releaseAll();
        if (menuMode && !a.dragged) { e.preventDefault(); tap(a.x0, a.y0); }
      }
      else if (a.role === 'look') {
        if (!a.dragged) {
          if (!firstTapDone) { firstTapDone = true; }   // 每关第一下放行，让引擎"预热"
          else { e.preventDefault(); tap(a.x0, a.y0); }
        }
      } else {
        if (!a.dragged) {
          e.preventDefault();
          if (inPauseZone(a.x0, a.y0)) {
            if (menuMode) { exitMenuMode(); tap(a.x0, a.y0); }
            else pauseTap(a.x0, a.y0);
          } else {
            tap(a.x0, a.y0);
          }
        }
        else if (uiDrag && uiDrag.id === t.identifier) {
          if (uiDrag.downSent) mouseButton(0, false, t.clientX, t.clientY);
          uiDrag = null;
        }
      }
    }
    if (countRole('ui') < 2) pinch = null;
  }


  // ---------------------------------------------------------------- 菜单态
  // 暂停菜单是覆盖层，3D 场景还在渲染，靠 draw call 判不出来。
  // 改成确定性信号：玩家点了左上角暂停键 → 收起动作按钮；之后任意一次屏幕点击即恢复。
  var menuMode = false, menuTimer = null, menuTapDone = false;

  // 声音检测模块（audiodetect.js）；旧版把检测放在 DT2Audio 里，这里做兼容兜底
  function SND() {
    var m = window.DT2Sound || window.DT2Audio;
    return (m && m.stats) ? m.stats() : {};
  }
  function sfxCount() { return SND().sfx || 0; }


  // 声音检测模块（audiodetect.js）；旧版把检测放在 DT2Audio 里，这里做兼容兜底
  function SND() {
    var m = window.DT2Sound || window.DT2Audio;
    return (m && m.stats) ? m.stats() : {};
  }
  function sfxCount() { return SND().sfx || 0; }

  var enterSfx = 0, enterMusic = 0;

  function enterMenuMode(reason) {
    if (menuMode) return;
    var st = {};
    try { st = SND(); } catch (e) {}
    logEv('menu-enter', { reason: reason || 'tap', sfx: st.sfx, music: st.music, clicks: st.clickSounds });
    enterSfx = sfxCount();
    enterMusic = musicCount();
    menuMode = true;
    menuTapDone = false;      // 菜单里第一下轻点要放行给引擎（见 onEnd）
    if (pad) pad.classList.add('paused');
    if (stick) stick.style.display = 'none';
    hideStick();
    releaseAll();
    console.log('[touch] 确认已打开暂停界面 → 收起按键与摇杆');
    // 不设定时兜底（调试期间会干扰观察）；需要时再打开
  }

  function musicCount() { return SND().music || 0; }

  function lastSoundAt() { return SND().lastSoundAt || 0; }

  // 点暂停键：等"游戏安静下来"再判。
  // 暂停后游戏的所有声音会停，所以"距最近一次游戏声音 ≥300ms"就是可靠的暂停信号；
  // 反过来，没点中时战斗音效不断，安静永远攒不够。
  function clickSounds() { return SND().clickSounds || 0; }

  function pauseTap(x, y) {
    logEv('pause-tap', { x: Math.round(x), y: Math.round(y) });
    var c0 = clickSounds();
    tap(x, y);

    // 第一步：这一下到底有没有被游戏 UI 接住？接住会播那次 0.046s 点击音。
    // 判定区放宽后靠这个来排除"点在按钮旁边"的误触。
    setTimeout(function () {
      if (!inMission || menuMode) { logEv('pause-skip', { inMission: inMission, menu: menuMode }); return; }
      if (clickSounds() - c0 <= 0) {
        logEv('pause-noclick', { x: Math.round(x), y: Math.round(y) });
        return;                                  // 没点中任何按钮 → 什么都不做
      }
      waitSilence();
    }, 250);

    function waitSilence() {
      var waited = 0, STEP = 100, MAX = 1200;
      var timer = setInterval(function () {
        waited += STEP;
        if (!inMission || menuMode || waited > MAX) {
          clearInterval(timer);
          if (!inMission || menuMode) logEv('pause-skip', { inMission: inMission, menu: menuMode });
          else logEv('pause-timeout', {});
          return;
        }
        if (Date.now() - lastSoundAt() >= 300) {
          clearInterval(timer);
          logEv('pause-confirmed', { waited: waited });
          enterMenuMode('click+silence');
        }
      }, STEP);
    }
  }

  // 250ms 轮询核对：扣掉点击产生的音效后仍有净增，说明游戏又在出声 = 已退出暂停
  function checkResume(via) {
    if (!menuMode || !inMission) return;
    try { checkResumeInner(via); } catch (e) { console.warn('[touch] checkResume: ' + e.message); }
  }

  function checkResumeInner(via) {
    // 点击音已在 audio.js 里按指纹剔除，这里的 sfx/music 增量都来自游戏本身
    var dSfx = sfxCount() - enterSfx;
    var dMusic = musicCount() - enterMusic;
    if (dSfx >= 1 || dMusic >= 1) {
      var det = [];
      try {
        var m = window.DT2Sound || window.DT2Audio;
        det = (m && m.recent) ? m.recent().slice(-3) : [];
      } catch (e) {}
      logEv('resume-by-sfx', { dSfx: dSfx, dMusic: dMusic, via: via, src: det });
      exitMenuMode('sfx-resume');
    }
  }
  // 事件驱动（毫秒级）+ 250ms 兜底
  var sndMod = window.DT2Sound || window.DT2Audio;
  if (sndMod && sndMod.onSourceStart) sndMod.onSourceStart(function () { checkResume('event'); });
  setInterval(function () { checkResume('poll'); }, 250);


  // 实验开关：?rearm 时在退出暂停后自动补一次"点击"，把鼠标视角重新接管回来。
  // （实测：合成点击能解锁视角，只是需要有人点一下）
  var REARM = /[?&]rearm\b/.test(location.search);

  function exitMenuMode(reason) {
    if (!menuMode) return;
    logEv('menu-exit', { reason: reason || 'tap' });
    menuMode = false;
    clearTimeout(menuTimer);
    if (pad) pad.classList.remove('paused');
    applyStickScheme();
    // 菜单里点击会把光标带到菜单按钮上；退出后先把光标位置复位，
    // 否则下一批 movementX 携带的坐标和引擎缓存的位置对不上，头几帧视角会被吃掉。
    setHome();
    warp(HOME.x, HOME.y);
    if (REARM) {
      // 点在顶部中间的 HUD 空白处：不落在开火区，也不压到按钮
      var s2 = windowSize(), x2 = Math.round(s2.w * 0.5), y2 = Math.round(s2.h * 0.05);
      setTimeout(function () {
        warp(x2, y2);
        mouseButton(0, true, x2, y2);
        setTimeout(function () { mouseButton(0, false, x2, y2); warp(HOME.x, HOME.y); }, 40);
        logEv('rearm', { x: x2, y: y2 });
      }, 120);
    }
    console.log('[touch] 退出菜单态，恢复动作按钮');
  }

  // 暂停键的精确矩形（截图 1080×483 实测 x 28~92 / y 22~78，按屏幕比例换算，留 6px 容差）
  // 暂停区放宽（适配不同分辨率）：按钮实测 x 2.6~8.6% / y 4.5~16.1%，取约 2 倍余量。
  // 放宽不会误触：真正收起还要求"这次点击被 UI 接住"（有点击音），详见 pauseTap。
  function inPauseZone(x, y) {
    var s = windowSize();
    return x >= s.w * 0.010 && x <= s.w * 0.115 &&
           y >= s.h * 0.020 && y <= s.h * 0.200;
  }

  // ---------------------------------------------------------------- 动作按钮
  var pad;

  function padVisible(on) {
    if (!pad) return;
    pad.classList.toggle('on', !!on);
    if (!on) { hideStick(); releaseAll(); active = {}; }
  }

  var PAD_CSS = [
    '#dt2-pad{position:fixed;inset:0;z-index:30;pointer-events:none;touch-action:none;display:none;',
    'font:13px/1.2 "Microsoft YaHei",sans-serif}',
    '#dt2-pad.on{display:block}',
    '#dt2-pad.editing .btn{border-style:dashed;border-color:#7fd}',
    '#dt2-pad .btn{position:absolute;pointer-events:auto;border-radius:50%;border:2px solid rgba(214,178,92,.5);',
    'background:rgba(10,12,14,.42);color:#f0e2bd;display:flex;align-items:center;justify-content:center;',
    'font-size:13px;user-select:none;transition:background .08s}',
    '#dt2-pad .btn.active{background:rgba(214,178,92,.65);color:#1a1408}',
    '#dt2-pad.paused .btn,#dt2-pad.paused #dt2-stick{display:none}',
    '#dt2-pad .handle{position:absolute;right:-6px;bottom:-6px;width:20px;height:20px;border-radius:3px;',
    'background:#7fd;opacity:.9;display:none}',
    '#dt2-pad.editing .btn .handle{display:block}',
    '#dt2-pad .tip{position:absolute;left:0;right:0;top:50%;text-align:center;color:#7fd;font-size:13px;display:none}',
    '#dt2-pad.editing .tip{display:block}',
    '#dt2-stick{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;',
    'border:2px solid rgba(214,178,92,.45);background:rgba(0,0,0,.18);display:none}',
    '#dt2-knob{position:absolute;left:38px;top:38px;width:44px;height:44px;border-radius:50%;',
    'background:rgba(214,178,92,.55);border:1px solid rgba(240,226,189,.7)}',
  ].join('');

  function buildPad() {
    var style = document.createElement('style');
    style.textContent = PAD_CSS;
    document.head.appendChild(style);

    pad = document.createElement('div');
    pad.id = 'dt2-pad';

    stick = document.createElement('div');
    stick.id = 'dt2-stick';
    knob = document.createElement('div');
    knob.id = 'dt2-knob';
    stick.appendChild(knob);
    pad.appendChild(stick);

    [
      ['dt2-fire', '开火', { button: 0 }],
      ['dt2-aim', '瞄准', { button: 2 }],
      ['dt2-reload', '换弹', { key: 'KeyR' }],
    ].forEach(function (d) {
      var b = document.createElement('div');
      b.className = 'btn';
      b.id = d[0];
      b.textContent = d[1];
      var h = document.createElement('div');
      h.className = 'handle';
      b.appendChild(h);
      pad.appendChild(b);
      bindHold(b, d[2]);
      bindLayout(b);
    });

    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.textContent = '拖动按钮调整位置，拖右下角把手调整大小，完成后点「完成」';
    pad.appendChild(tip);

    document.body.appendChild(pad);
    applyLayout();
    applyStickScheme();
  }

  function defaultLayout() {
    var s = windowSize();
    return {
      'dt2-fire': { x: s.w - 130, y: s.h - 150, size: 96 },
      'dt2-aim': { x: s.w - 130, y: s.h - 270, size: 64 },
      'dt2-reload': { x: s.w - 250, y: s.h - 120, size: 64 },
    };
  }

  function layout() {
    var d = defaultLayout();
    var out = {};
    Object.keys(d).forEach(function (k) {
      var v = cfg.buttons[k];
      out[k] = v && typeof v.x === 'number' ? v : d[k];
    });
    return out;
  }

  function applyLayout() {
    var L = layout();
    Object.keys(L).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.style.left = L[id].x + 'px';
      el.style.top = L[id].y + 'px';
      el.style.width = L[id].size + 'px';
      el.style.height = L[id].size + 'px';
      el.style.right = 'auto';
      el.style.bottom = 'auto';
    });
  }

  // spec: { button: 0/2 } 走鼠标键；{ key: 'KeyR' } 走键盘
  function bindHold(btn, spec) {
    function down() {
      if (spec.key) setKey(spec.key, true);
      else { warp(HOME.x, HOME.y); mouseButton(spec.button, true); }
    }
    function up() {
      if (spec.key) setKey(spec.key, false);
      else mouseButton(spec.button, false);
    }
    btn.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('active');
      down();
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (t) {
      btn.addEventListener(t, function (e) {
        e.preventDefault(); e.stopPropagation();
        btn.classList.remove('active');
        up();
      }, { passive: false });
    });
  }

  function bindLayout(btn) {
    var drag = null;
    btn.addEventListener('touchstart', function (e) {
      if (!pad.classList.contains('editing')) return;
      e.preventDefault(); e.stopPropagation();
      var t = e.changedTouches[0], r = btn.getBoundingClientRect();
      var resize = e.target && e.target.classList && e.target.classList.contains('handle');
      drag = resize
        ? { id: t.identifier, resize: true, start: Math.max(r.width, r.height), x: t.clientX, y: t.clientY }
        : { id: t.identifier, ox: t.clientX - r.left, oy: t.clientY - r.top };
    }, { passive: false });
    btn.addEventListener('touchmove', function (e) {
      if (!drag) return;
      e.preventDefault(); e.stopPropagation();
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (t.identifier !== drag.id) continue;
        if (drag.resize) {
          var size = Math.round(Math.max(44, Math.min(150, drag.start + (t.clientX - drag.x + t.clientY - drag.y) / 2)));
          btn.style.width = size + 'px'; btn.style.height = size + 'px';
          continue;
        }
        var s = windowSize();
        var x = Math.max(4, Math.min(s.w - 60, t.clientX - drag.ox));
        var y = Math.max(4, Math.min(s.h - 60, t.clientY - drag.oy));
        btn.style.left = x + 'px'; btn.style.top = y + 'px';
      }
    }, { passive: false });
    ['touchend', 'touchcancel'].forEach(function (tp) {
      btn.addEventListener(tp, function () {
        if (!drag) return;
        drag = null;
        cfg.buttons[btn.id] = {
          x: parseInt(btn.style.left, 10) || 0,
          y: parseInt(btn.style.top, 10) || 0,
          size: parseInt(btn.style.width, 10) || 64,
        };
        save();
      }, { passive: true });
    });
  }

  // ---------------------------------------------------------------- 应用
  function apply() {
    var m = mode();
    window.__dt2Input = m;
    if (m === 'native') {
      console.log('[touch] NATIVE 测试模式：不合成任何输入');
      return;
    }
    if (m !== 'touch') {
      document.documentElement.classList.remove('dt2-touch');
      return;
    }
    document.documentElement.classList.add('dt2-touch');
    setHome();
    buildPad();

    setInterval(function () {
      if (!inMission) return;
      logEv('state', { menu: menuMode, sfx: sfxCount(), debt: sfxDebt() });
    }, 5000);
    function releaseAllSilently() {
      hideStick();
      releaseAll();
      active = {};
      uiDrag = null;
      pinch = null;
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) releaseAllSilently();
    });
    window.addEventListener('blur', releaseAllSilently);
    window.addEventListener('pagehide', releaseAllSilently);
    document.addEventListener('touchstart', onStart, { capture: true, passive: true });
    document.addEventListener('touchmove', onMove, { capture: true, passive: false });
    document.addEventListener('touchend', onEnd, { capture: true, passive: false });
    document.addEventListener('touchcancel', onEnd, { capture: true, passive: false });
    window.addEventListener('resize', function () { setHome(); applyLayout(); applyStickScheme(); });
    console.log('[touch] 触屏模拟层就绪（leftArea ' + Math.round(cfg.split * 100) + '% / ' + cfg.scheme + '）');
  }

  // ---------------------------------------------------------------- 对外
  window.DT2Input = {
    mode: mode,
    set: function (v) {
      try { localStorage.setItem(MODE_KEY, v); } catch (e) {}
      location.reload();
    },

    scheme: function () { return cfg.scheme; },
    setScheme: function (v) { cfg.scheme = v === 'fixed' ? 'fixed' : 'float'; save(); applyStickScheme(); },

    deadzone: function () { return cfg.deadzone; },
    setDeadzone: function (v) { cfg.deadzone = Math.min(0.6, Math.max(0, parseFloat(v) || 0)); save(); },

    split: function () { return cfg.split; },
    setSplit: function (v) { cfg.split = Math.min(0.7, Math.max(0.25, parseFloat(v) || 0.45)); save(); applyStickScheme(); },

    leftHand: function () { return cfg.leftHand; },
    setLeftHand: function (on) { cfg.leftHand = !!on; save(); applyStickScheme(); },

    invertY: function () { return cfg.invertY; },
    setInvertY: function (on) { cfg.invertY = !!on; save(); },

    sens: function () { return cfg.sens; },
    setSens: function (v) {
      var n = parseFloat(v);
      if (!(n > 0)) return;
      cfg.sens = Math.min(3, Math.max(0.2, n));
      save();
    },

    customize: function (on) {
      if (!pad) return;
      pad.classList.toggle('editing', !!on);
      if (on) { pad.classList.add('on'); }
      else { applyLayout(); padVisible(inMission); }
    },

    resetLayout: function () { cfg.buttons = {}; save(); applyLayout(); },

    inMission: function () { return inMission; },
    onMissionChange: onMissionChange,

    testLook: function (kind) {
      var canvas = document.getElementById('canvas');
      if (!canvas) return;
      var dx = kind === 'client' ? 120 : 0;
      var mv = kind === 'move' ? 120 : 0;
      var e = new MouseEvent('mousemove', { clientX: mx + dx, clientY: my, bubbles: true, cancelable: true });
      try {
        Object.defineProperty(e, 'movementX', { get: function () { return mv; } });
        Object.defineProperty(e, 'movementY', { get: function () { return 0; } });
      } catch (err) {}
      canvas.dispatchEvent(e);
      mx += dx;
    },

    stats: function () {
      return {
        mode: mode(), inMission: inMission, mx: Math.round(mx), my: Math.round(my),
        look: dbg.look, last: dbg.last, keys: dbg.keys,
        scheme: cfg.scheme, sens: cfg.sens, split: cfg.split,
        menu: menuMode, sfx: sfxCount(), debt: sfxDebt(), ev: evRing.slice(-3),
      };
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
