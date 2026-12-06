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
  var SENS_STORE = 'dt2_sens';
  var SCALE_STORE = 'dt2_btnscale';
  var BTN_SCALE = 1;
  try { var bs = parseFloat(localStorage.getItem(SCALE_STORE)); if (bs > 0) BTN_SCALE = bs; } catch (e) {}
  var SENS = 1.25;                       // 默认值，面板可改
  try { var sv = parseFloat(localStorage.getItem(SENS_STORE)); if (sv > 0) SENS = sv; } catch (e) {}
  var STICK_KEY = 'dt2_stick';
  var BTN_KEY = 'dt2_buttons';
  function stickStyle() { try { return localStorage.getItem(STICK_KEY) || 'float'; } catch (e) { return 'float'; } }
  function savedButtons() { try { return JSON.parse(localStorage.getItem(BTN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  var DEADZONE = 0.22;
  var DRAG_ON = 4;          // 超过 4px 认定是拖动（视角要跟手，阈值不能大）

  function hasTouch() {
    return (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }
  function chosen() { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } }
  // ?touchnative —— 诊断开关：完全放行触摸、不做任何合成，
  // 用来验证这个构建本身认不认触摸输入
  function nativeTest() { return /[?&]touchnative\b/.test(location.search); }

  function mode() {
    if (nativeTest()) return 'native';
    var c = chosen();
    if (c === 'touch' || c === 'mouse') return c;
    return hasTouch() ? 'touch' : 'mouse';
  }

  // ---------------------------------------------------------------- 战斗状态
  // 状态由 ui.js 统一轮询（GET /api/game/state），这里只接收通知
  var inMission = false;

  // 实测：进关卡后必须有一次"鼠标按下"（玩家手动点一下屏幕即可）相机才接管；
  // 但左键点在世界里会开一枪，所以唤醒用右键（瞄准键，同样是 mousedown，不放枪）。
  var wakeCount = 0;
  var firstTapDone = false;

  function wake(force) {
    if (!inMission) return;
    if (force ? wakeCount >= 2 : wakeCount >= 1) return;
    wakeCount++;
    warp(HOME.x, HOME.y);
    mouseButton(2, true, HOME.x, HOME.y);
    setTimeout(function () {
      mouseButton(2, false, HOME.x, HOME.y);
      console.log('[touch] wake (右键) #' + wakeCount);
    }, 90);
  }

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
      wakeCount = 0;
      firstTapDone = false;
      firstSoundAt = 0;
      hookAudio();                      // 有声音时是最准的信号
      watchRender();                    // 没声音（Android Edge）时靠渲染量
      watchLoad();                                        // 等资源加载完
      focusCanvas();                                      // 让 canvas 拿焦点
      setTimeout(function () { wake(); }, 1200);   // 兜底
    } else {
      stopWatch();
      if (renderTimer) { clearInterval(renderTimer); renderTimer = null; }
    }
    padVisible(inMission);
    if (inMission) {
      // 新关卡开始：把合成光标放到屏幕中心，第一条位移才不会从 (0,0) 跳进来被引擎丢弃
      setHome();
      // 三个计数器要一起归零：只把 posX 对齐到 intX 会让它们卡死在同一整数上，
      // 之后每帧都算不出位移（表现就是进关卡后好一会儿转不动）
      posX = 0; posY = 0; intX = 0; intY = 0;
      warp(mx, my);
    }
    console.log('[touch] inMission = ' + inMission);
  }

  var dbgStat = { look: 0, last: 0, keys: 0 };   // 给 debug/touchdebug.js 读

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
  }
  function setKey(code, down) {
    if (!!held[code] === !!down) return;
    dbgStat.keys++;
    held[code] = !!down;
    keyEvent(down ? 'keydown' : 'keyup', code);
  }
  function releaseAll() { ['KeyW', 'KeyA', 'KeyS', 'KeyD'].forEach(function (k) { setKey(k, false); }); }

  var mx = 0, my = 0;                       // 引擎当前光标位置
  var HOME = { x: 0, y: 0 };                // 世界锚点（屏幕中心）：开火/视角都在这

  function setHome() {
    HOME.x = Math.round((window.innerWidth || 960) / 2);
    HOME.y = Math.round((window.innerHeight || 540) / 2);
    mx = HOME.x; my = HOME.y;
  }
  // 只挪位置、不产生视角位移（实测引擎只读 movementX，所以 movementX=0 完全不动视角）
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
  // 触摸的采样率取决于手指移动速度：慢慢滑时每秒可能只有十几条事件。
  // 另外引擎按整数像素算位移，亚像素会被直接丢掉（表现为"慢速划不动"）。
  // 这里做两件事：把位移摊到每帧、并且保证每帧至少走 1 个整数像素。
  var posX = 0, posY = 0;        // 手指累计的浮点位移
  var intX = 0, intY = 0;        // 已经发给引擎的整数位移
  var lookOn = false, stall = 0;

  function lookEvent(dx, dy) {
    posX += dx; posY += dy;
    if (!lookOn) { lookOn = true; requestAnimationFrame(drainLook); }
  }

  function drainLook() {
    var tx = Math.round(posX), ty = Math.round(posY);
    // 引擎按整数像素算位移，零头会被丢掉：原地磨了 8 帧还发不出一像素，
    // 就补 1 像素（同时推进浮点位置，不欠账），保证极慢的拖动也有反应。
    if (tx === intX && ty === intY && (Math.abs(posX - intX) > 0.15 || Math.abs(posY - intY) > 0.15)) {
      stall++;
      if (stall >= 8) {
        if (Math.abs(posX - intX) > 0.15) { tx = intX + (posX > intX ? 1 : -1); posX = tx; }
        if (Math.abs(posY - intY) > 0.15) { ty = intY + (posY > intY ? 1 : -1); posY = ty; }
        stall = 0;
      }
    } else {
      stall = 0;
    }
    if (tx !== intX || ty !== intY) {
      dispatchLook(tx - intX, ty - intY);
      intX = tx; intY = ty;
    }
    if (Math.abs(posX - intX) > 0.15 || Math.abs(posY - intY) > 0.15) {
      requestAnimationFrame(drainLook);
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
    dbgStat.look++; dbgStat.last = Math.round(dx * 10) / 10;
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
    '#dt2-pad .handle{position:absolute;right:-6px;bottom:-6px;width:20px;height:20px;border-radius:3px;',
    'background:#7fd;opacity:.9;display:none}',
    '#dt2-pad.editing .btn .handle{display:block}',
    '#dt2-pad .tip{position:absolute;left:0;right:0;top:50%;text-align:center;color:#7fd;font-size:13px;display:none}',
    '#dt2-pad.editing .tip{display:block}',
    '#dt2-knob{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px 0 0 -26px;border-radius:50%;',
    'background:rgba(214,178,92,.55);border:1px solid rgba(255,255,255,.5)}',
    '#dt2-pad .btn{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;',
    'color:#f2e6c8;background:rgba(20,22,24,.5);border:1px solid rgba(214,178,92,.5);',
    'pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none}',
    '#dt2-pad .btn.active{background:rgba(214,178,92,.65);color:#1a1408}',
    '#dt2-pad .btn{transform:scale(var(--dt2-btn-scale,1));transform-origin:center center}',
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
    if (pad.style && pad.style.setProperty) pad.style.setProperty('--dt2-btn-scale', String(BTN_SCALE));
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
      if (saved[id].size) {
        el.style.width = saved[id].size + 'px';
        el.style.height = saved[id].size + 'px';
      }
    });
  }

  // 编辑模式下拖动按钮
  function bindLayoutDrag(btn) {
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
        saved[btn.id] = {
          x: parseInt(btn.style.left, 10) || 0,
          y: parseInt(btn.style.top, 10) || 0,
          size: parseInt(btn.style.width, 10) || 0,
        };
        try { localStorage.setItem(BTN_KEY, JSON.stringify(saved)); } catch (err) {}
      }, { passive: true });
    });
  }

  function mkBtn(id, text) {
    var b = document.createElement('div');
    b.className = 'btn'; b.id = id; b.textContent = text;
    var h = document.createElement('div');
    h.className = 'handle';
    b.appendChild(h);
    return b;
  }
  function bindHold(btn, button) {
    btn.addEventListener('touchstart', function (e) {
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('active');
      warp(HOME.x, HOME.y);        // 光标回世界中心，点开火不会再触发刚才那个 UI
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
  // 关卡"加载完毕"没有直接的回调可用（Unity 的加载在游戏内部完成）。
  // 最可靠的代理信号是资源请求停下来：加载期间会不停拉 Release/*.bin、*.js、*.data，
  // 安静 700ms 基本可以认为场景就绪。
  var loadWatch = null;

  function assetCount() {
    if (!window.performance || !performance.getEntriesByType) return 0;
    var n = 0, list = performance.getEntriesByType('resource');
    for (var i = 0; i < list.length; i++) {
      var u = list[i].name || '';
      // 游戏资源没有固定扩展名（例如 game_files/aa9d48...），所以用"非接口请求"来计数
      if (!/\/api\//.test(u)) n++;
    }
    return n;
  }

  // 关卡就绪的更早信号：声音。
  // 这个 Unity 构建用 WebAudio（loader 里有 createBufferSource / AudioContext），
  // 加载界面是静音的，战斗一开始就会创建音频源（环境音/射击/脚步）。
  // 挂 AudioContext.createBufferSource → node.start，能在第一声响起时就得知"世界跑起来了"。
  var audioHooked = false, firstSoundAt = 0;

  function hookAudio() {
    if (audioHooked) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !AC.prototype || !AC.prototype.createBufferSource) return;
    audioHooked = true;
    var origCreate = AC.prototype.createBufferSource;
    AC.prototype.createBufferSource = function () {
      var node = origCreate.apply(this, arguments);
      try {
        var origStart = node.start;
        node.start = function () {
          if (inMission && !firstSoundAt) {
            firstSoundAt = Date.now();
            console.log('[touch] first sound after missionStart');
            setTimeout(function () { wake(); }, 250);
          }
          return origStart.apply(this, arguments);
        };
      } catch (e) {}
      return node;
    };
  }

  // 音频信号在 Android Edge 上不可用（整局没声音，AudioContext 不会出声），
  // 所以改用渲染信号：加载界面只是几张 UI 图，draw call 很少；
  // 战斗场景一开，每帧就有成百上千次 drawElements/drawArrays。
  // 包这两个方法只做一次计数自增，开销可以忽略。
  var drawCount = 0, glHooked = false;

  function hookGL() {
    if (glHooked) return;
    var protos = [window.WebGLRenderingContext && WebGLRenderingContext.prototype,
                  window.WebGL2RenderingContext && WebGL2RenderingContext.prototype];
    protos.forEach(function (proto) {
      if (!proto || proto.__dt2Hooked) return;
      proto.__dt2Hooked = true;
      glHooked = true;
      var de = proto.drawElements;
      if (de) proto.drawElements = function (mode, count, type, offset) {
        drawCount++;
        return de.call(this, mode, count, type, offset);
      };
      var da = proto.drawArrays;
      if (da) proto.drawArrays = function (mode, first, count) {
        drawCount++;
        return da.call(this, mode, first, count);
      };
    });
  }

  function watchRender() {
    hookGL();
    var timer = setInterval(function () {
      var n = drawCount;
      drawCount = 0;
      if (!inMission) return;
      if (n >= 400) {                     // 400 次/600ms ≈ 3D 场景在渲染
        clearInterval(timer);
        console.log('[touch] battle rendering (' + n + ' draw calls/600ms)');
        wake();
      }
    }, 600);
    renderTimer = timer;
  }
  var renderTimer = null;

  function watchLoad() {
    stopWatch();
    var base = assetCount(), last = base, still = 0, ticks = 0;
    loadWatch = setInterval(function () {
      ticks++;
      var now = assetCount();
      if (now !== last) { last = now; still = 0; return; }
      still++;
      // 资源不再增加，且本关确实加载过东西（或等了 6 秒），就认为进战斗了
      if ((still >= 2 && now > base) || ticks >= 20) {
        stopWatch();
        wake();
        console.log('[touch] level ready (assets +' + (now - base) + ', ' + (ticks * 300) + 'ms)');
      }
    }, 300);
  }

  function stopWatch() { if (loadWatch) { clearInterval(loadWatch); loadWatch = null; } }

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
  var UI_SELECTOR = '#dt2-panel,#dt2-fab,#dt2-toast,#dt2-adiag,#dt2-pad .btn';
  function isOwnUI(node) {
    while (node && node !== document.body) {
      if (node.id === 'dt2-panel' || node.id === 'dt2-fab' || node.id === 'dt2-toast' ||
          node.id === 'dt2-adiag' || node.id === 'dt2-adebug') return true;
      if (node.classList && node.classList.contains('btn') && node.closest('#dt2-pad')) return true;
      node = node.parentNode;
    }
    return false;
  }

  function onStart(e) {
    if (mode() !== 'touch') return;
    if (isOwnUI(e.target)) return;
    focusCanvas();
    // 进入战斗后的第一次触摸就补那一次点击（等价于玩家手动"先开一枪/先推摇杆"），
    // 不用等定时器，也不用等他先划视角
    wake();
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
    var pts = (typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents().length)
      ? e.getCoalescedEvents() : [e];
    for (var pi = 0; pi < pts.length; pi++) {
    var ev = pts[pi];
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
      if (a.role === 'stick') { moveStick(a); continue; }
      if (a.role === 'look') {
        wake(true);   // 玩家已在战斗里划视角，此时补一次
        // 起手那几像素不能吞掉，否则慢速拖动要划一段才开始转
        var gx = a.dragged && !a.sent ? (t.clientX - a.x0) : dx;
        var gy = a.dragged && !a.sent ? (t.clientY - a.y0) : dy;
        a.sent = true;
        lookEvent(gx * SENS, gy * SENS);
        continue;
      }
      // ui：地图平移 / 缩放
      if (pinch) { updatePinch(e); continue; }
      if (!uiDrag || uiDrag.id !== t.identifier) {
        uiDrag = { id: t.identifier, x: a.x0, y: a.y0, downSent: false };
        warp(a.x0, a.y0);
        mouseButton(0, true, a.x0, a.y0);
        uiDrag.downSent = true;
      }
      mouseMoveRaw(t.clientX, t.clientY);
    }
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
      else if (a.role === 'look') {
        if (!a.dragged) {
          // 每个关卡的第一下轻点放行给引擎（原生触摸能让输入系统"预热"，
          // 这也是玩家手动点一下屏幕就能恢复所有按键的原因）
          if (!firstTapDone) { firstTapDone = true; }
          else { e.preventDefault(); tap(a.x0, a.y0); }
        }
      }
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

  // 点 UI：把光标挪到目标点 → 按下 → 隔一帧抬起 → 回到锚点
  // （按下与抬起必须跨帧，同一帧内引擎不认；回锚点不产生视角位移，所以不会甩镜头）
  function tap(x, y) {
    warp(x, y);
    setTimeout(function () {
      mouseButton(0, true, x, y);
      setTimeout(function () {
        // 不能在这里把光标挪走：引擎在 mouseup 之后才结算 click，
        // 位置一離開按钮就被判定为"没点中"（松手只高亮、不触发）。
        // 开火/瞄准按下前会自己回到 HOME，所以光标停在 UI 上不会影响射击。
        mouseButton(0, false, x, y);
      }, 60);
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
    if (m === 'native') {
      document.documentElement.classList.add('dt2-native');
      console.log('[touch] NATIVE test mode: 触摸全部放行，不做合成');
      return;
    }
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
      if (window.DT2UI && window.DT2UI.inMission) inMission = window.DT2UI.inMission();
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
    sens: function () { return SENS; },
    btnScale: function () { return BTN_SCALE; },
    setBtnScale: function (v) {
      var n = parseFloat(v);
      if (!(n > 0)) return;
      BTN_SCALE = n;
      try { localStorage.setItem(SCALE_STORE, String(n)); } catch (e) {}
      if (pad && pad.style && pad.style.setProperty) pad.style.setProperty('--dt2-btn-scale', String(n));
    },
    setSens: function (v) {
      var n = parseFloat(v);
      if (!(n > 0)) return;
      SENS = n;
      try { localStorage.setItem(SENS_STORE, String(n)); } catch (e) {}
    },
    setStick: function (v) {
      try { localStorage.setItem(STICK_KEY, v); } catch (e) {}
      refreshStickStyle();
    },
    customize: function (on) {
      if (!pad) return;
      pad.classList.toggle('editing', !!on);
      if (on) { pad.classList.add('on'); refreshStickStyle(); }
      else { padVisible(inMission); }
    },
    hasTouch: hasTouch,
    inMission: function () { return inMission; },
    // 诊断用：分别只改 clientX / 只改 movementX，看哪种能让视角转动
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
      return { mode: mode(), inMission: inMission, mx: Math.round(mx), my: Math.round(my),
               look: dbgStat.look, last: dbgStat.last, keys: dbgStat.keys,
               stick: stickStyle(), sens: SENS };
    },
    onMissionChange: onMissionChange,
    set: function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} location.reload(); },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
