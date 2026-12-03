// Floating settings button for the Dead Trigger 2 WebGL build.
//
// One draggable button, hidden while a mission is running. Clicking it opens a small panel
// with the render quality, the render resolution and the frame-rate cap.
//
// Resolution: Unity sizes its render target from the canvas' CSS size. To render above the
// window resolution the canvas gets a larger CSS size and is zoomed back down, and mouse
// coordinates are scaled by the same factor so the game's hit testing stays exact.
//   原生                leave everything alone (the game renders at the window size)
//   自适应屏幕分辨率    render at devicePixelRatio, i.e. the screen's real pixel grid
//   1080P / 2K / 4K     render at a fixed height
//
// Frame rate: Unity drives the game from a requestAnimationFrame loop; when it asks for a
// lower rate emscripten either falls back to setTimeout or skips frames. Both are undone
// here, and an optional cap skips rAF ticks.
(function () {
  'use strict';

  var STORE_KEY = 'dt2_ui_v2';
  var RES = [['native', '原生'], ['auto', '自适应屏幕分辨率'], ['1080', '1080P'], ['1440', '2K'], ['2160', '4K']];
  var FPS = [['auto', '不限'], ['60', '60'], ['90', '90'], ['120', '120'], ['30', '30']];
  // 构建里烘焙的 4 档（globalgamemanagers.m_QualitySettings 顺序）：0 MFLow / 1 MFHigh / 2 MFMedium / 3 MFUltraHigh
  var QUALITY = [['0', '流畅'], ['2', '均衡'], ['1', '高'], ['3', '极高']];
  // 操控方式：auto 看设备有没有触摸点
  var INPUT = [['auto', '自动'], ['mouse', '键鼠'], ['touch', '触屏']];
  var STICK = [['float', '浮动'], ['fixed', '固定']];

  var cfg = { res: 'native', fps: 'auto', x: null, y: null, q: '0', msaa: false, input: 'auto', stick: 'float' };
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved) {
      if (saved.res) cfg.res = String(saved.res);
      if (saved.fps) cfg.fps = String(saved.fps);
      if (saved.q) cfg.q = String(saved.q);
      if (saved.msaa) cfg.msaa = !!saved.msaa;
      if (saved.input) cfg.input = String(saved.input);
      if (typeof saved.x === 'number') cfg.x = saved.x;
      if (typeof saved.y === 'number') cfg.y = saved.y;
    }
  } catch (e) {}

  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {}
  }

  var canvas = document.getElementById('canvas');
  var stage = document.getElementById('dt2-stage');

  function windowSize() {
    return {
      w: window.innerWidth || document.documentElement.clientWidth || 960,
      h: window.innerHeight || document.documentElement.clientHeight || 540
    };
  }

  // ---------------------------------------------------------------- resolution

  function resolutionFactor() {
    if (cfg.res === 'native') return 1;
    if (cfg.res === 'auto') {
      // 自适应屏幕分辨率: match the physical pixel grid of the screen.
      var dpr = window.devicePixelRatio || 1;
      return Math.min(4, Math.max(1, dpr));
    }
    var h = parseInt(cfg.res, 10) || 0;
    if (!h) return 1;
    return Math.max(1, h / windowSize().h);
  }

  function applyResolution() {
    var f = resolutionFactor();
    var want = f === 1 ? '' : String(1 / f);
    if (stage.style.zoom !== want) stage.style.zoom = want;
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }

  // Mouse input must be expressed in the same units as the canvas' CSS size, which is
  // multiplied by the factor. Without this every click lands in the top-left corner of the
  // game's screen once a preset is active.
  function scaleInput(e) {
    // Never touch coordinates while the settings button is being dragged: the pointer can
    // leave the button, the event target becomes the canvas, and the drag would run away.
    if (window.__dt2Drag) return;
    var f = resolutionFactor();
    if (f === 1) return;
    if (e.target !== canvas) return;
    // movementX/Y 是指针锁定下的原始设备位移，跟 CSS zoom 无关；一起缩放会让视角灵敏度
    // 随分辨率倍数翻倍（4K 档下明显偏快），所以这里只处理绝对坐标。
    ['clientX', 'clientY', 'pageX', 'pageY', 'offsetX', 'offsetY', 'x', 'y'].forEach(function (k) {
      try {
        var v = e[k];
        if (typeof v === 'number' && v) {
          Object.defineProperty(e, k, { value: v * f, configurable: true });
        }
      } catch (err) {}
    });
  }
  ['mousemove', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu'].forEach(function (t) {
    window.addEventListener(t, scaleInput, true);
  });

  // ---------------------------------------------------------------- frame rate

  var counter = { frames: 0, since: performance.now(), value: 0 };

  function capFps() {
    var n = parseInt(cfg.fps, 10);
    return n > 0 ? n : 0;
  }

  function fixTiming() {
    var B = window.Browser;
    if (!B || !B.mainLoop) return;
    var ml = B.mainLoop;
    if (ml.timingMode !== 1 || ml.timingValue > 1) {
      ml.timingMode = 1;
      ml.timingValue = 1;
      ml.method = 'rAF';
      ml.scheduler = function () { B.requestAnimationFrame(ml.runner); };
    }
  }

  function installLoop() {
    var B = window.Browser;
    if (!B || !B.mainLoop || typeof B.mainLoop.runner !== 'function') return false;
    var ml = B.mainLoop;
    if (ml.__dt2Wrapper && ml.runner === ml.__dt2Wrapper) { fixTiming(); return true; }

    var orig = ml.runner;
    var wrapper = function () {
      var now = performance.now();
      var cap = capFps();
      if (cap && now - wrapper.last < (1000 / cap) - 0.7) {
        ml.scheduler();
        return;
      }
      wrapper.last = now;
      counter.frames++;
      if (now - counter.since >= 1000) {
        counter.value = Math.round(counter.frames * 1000 / (now - counter.since));
        counter.frames = 0;
        counter.since = now;
        updateLabel();
      }
      return orig.apply(this, arguments);
    };
    wrapper.last = 0;
    ml.__dt2Wrapper = wrapper;
    ml.runner = wrapper;
    fixTiming();
    return true;
  }

  // ---------------------------------------------------------------- UI

  var style = document.createElement('style');
  style.textContent = [
    '#dt2-fab{position:fixed;z-index:42;width:44px;height:44px;border-radius:50%;',
    'background:radial-gradient(circle at 35% 30%,rgba(70,76,82,.96),rgba(16,18,20,.96));',
    'border:1px solid rgba(214,178,92,.55);color:#e8d9ae;font:20px/42px "Microsoft YaHei",sans-serif;',
    'text-align:center;cursor:grab;user-select:none;touch-action:none;box-shadow:0 4px 16px rgba(0,0,0,.5);',
    'opacity:.72;transition:opacity .15s}',
    '#dt2-fab:hover{opacity:1}',
    '#dt2-fab.dragging{cursor:grabbing;opacity:1}',
    '#dt2-panel{position:fixed;z-index:41;width:264px;max-height:76vh;overflow-y:auto;padding:12px 16px 14px;display:none;',
    'scrollbar-width:thin}',
    'background:linear-gradient(180deg,rgba(18,20,22,.97),rgba(8,9,10,.97));',
    'border:1px solid rgba(214,178,92,.45);border-radius:5px;color:#e6e6e6;',
    'font:13px/1.5 "Microsoft YaHei",sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.6)}',
    '#dt2-panel h4{margin:0 0 8px;font-size:12px;font-weight:600;color:#d6b25c;letter-spacing:1px}',
    '#dt2-panel .tabs{display:flex;gap:6px;margin-bottom:12px}',
    '#dt2-panel .tabs button{flex:1;padding:6px 0;border-radius:3px;border:1px solid rgba(255,255,255,.18);',
    'background:rgba(255,255,255,.05);color:#cfc7b4;font:12px inherit;cursor:pointer}',
    '#dt2-panel .tabs button.on{background:#c8a24a;border-color:#e0bf70;color:#1a1408;font-weight:600}',
    '#dt2-panel .row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}',
    '#dt2-panel button{flex:1 0 auto;min-width:46px;padding:5px 8px;border-radius:3px;cursor:pointer;',
    'border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.05);color:#dcdcdc;font:12px/1.2 inherit}',
    '#dt2-panel button:hover{background:rgba(214,178,92,.22)}',
    '#dt2-panel button.on{background:#c8a24a;border-color:#e0bf70;color:#1a1408;font-weight:600}',
    '#dt2-panel .note{color:#8b949b;font-size:11px;margin-top:2px}',
    '#dt2-toast{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:60;',
    'padding:10px 20px;border-radius:3px;background:rgba(0,0,0,.8);color:#f2e2b8;border:1px solid rgba(224,191,112,.5);',
    'font:14px/1.2 "Microsoft YaHei",sans-serif;opacity:0;transition:opacity .2s;pointer-events:none}'
  ].join('');
  document.head.appendChild(style);

  var fab = document.createElement('div');
  fab.id = 'dt2-fab';
  fab.textContent = '⚙';
  fab.title = '设置（可拖动）';

  var panel = document.createElement('div');
  panel.id = 'dt2-panel';
  panel.innerHTML =
    '<div class="tabs">' +
      '<button data-tab="video" class="on">画面</button>' +
      '<button data-tab="input">操作</button>' +
    '</div>' +
    '<div data-pane="video">' +
      '<h4>画质</h4><div class="row" data-group="q"></div>' +
      '<div class="row" style="margin-top:-8px"><button id="dt2-msaa" style="flex:1">抗锯齿：关</button></div>' +
      '<div class="note">画质 / 抗锯齿在重开页面后生效</div>' +
      '<h4 style="margin-top:10px">分辨率</h4><div class="row" data-group="res"></div>' +
      '<h4>帧率上限</h4><div class="row" data-group="fps"></div>' +
      '<div class="row" style="margin-top:10px;margin-bottom:0"><button id="dt2-fs" style="flex:1">全屏</button></div>' +
    '</div>' +
    '<div data-pane="input" style="display:none">' +
      '<h4>操控方式</h4><div class="row" data-group="input"></div>' +
      '<h4 style="margin-top:10px">摇杆样式</h4><div class="row" data-group="stick"></div>' +
      '<div class="row" style="margin-top:10px"><button id="dt2-custom" style="flex:1">自定义按键位置</button></div>' +
      '<div class="note">进入后可拖动开火/瞄准/换弹按钮，完成后点「完成」</div>' +
    '</div>' +
    '<div class="note" id="dt2-label">--</div>';
  var toast = document.createElement('div');
  toast.id = 'dt2-toast';
  document.body.appendChild(fab);
  document.body.appendChild(panel);
  document.body.appendChild(toast);

  function addOption(group, options) {
    var box = panel.querySelector('[data-group="' + group + '"]');
    options.forEach(function (o) {
      var b = document.createElement('button');
      b.textContent = o[1];
      b.dataset.value = o[0];
      b.onclick = function (e) {
        e.stopPropagation();
        cfg[group] = o[0];
        save();
        markActive();
        if (group === 'q') {
          try { localStorage.setItem('dt2_quality', o[0]); } catch (err) {}
          showToast('画质：' + o[1] + '（重开页面生效）');
        }
        if (group === 'res') applyResolution();
        if (group === 'stick' && window.DT2Input && window.DT2Input.setStick) {
          window.DT2Input.setStick(o[0]);
          showToast('摇杆：' + o[1]);
        }
        if (group === 'input' && window.DT2Input) {
          window.DT2Input.set(o[0]);
          showToast('操控：' + o[1]);
        }
        updateLabel();
      };
      box.appendChild(b);
    });
  }

  function markActive() {
    ['res', 'fps', 'q', 'input', 'stick'].forEach(function (g) {
      var nodes = panel.querySelectorAll('[data-group="' + g + '"] button');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].className = nodes[i].dataset.value === cfg[g] ? 'on' : '';
      }
    });
  }

  function updateLabel() {
    var el = document.getElementById('dt2-label');
    if (!el) return;
    var cap = capFps();
    el.innerHTML = '当前帧率：' + (counter.value || '--') + (cap ? '（上限 ' + cap + '）' : '') +
      '<br>渲染：' + canvas.width + '×' + canvas.height;
  }

  var toastTimer = null;
  function showToast(text) {
    if (!text) return;
    toast.textContent = text;
    toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.style.opacity = '0'; }, 1800);
  }
  window.DT2Toast = showToast;

  panel.querySelectorAll('.tabs button').forEach(function (b) {
    b.onclick = function (e) {
      e.stopPropagation();
      var tab = b.dataset.tab;
      panel.querySelectorAll('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); });
      panel.querySelectorAll('[data-pane]').forEach(function (p) {
        p.style.display = p.dataset.pane === tab ? 'block' : 'none';
      });
      positionPanel();
    };
  });

  var customBtn = panel.querySelector('#dt2-custom');
  function paintCustom(on) {
    customBtn.textContent = on ? '完成（退出编辑）' : '自定义按键位置';
  }
  customBtn.onclick = function (e) {
    e.stopPropagation();
    if (!window.DT2Input || !window.DT2Input.customize) { showToast('当前不是触屏模式'); return; }
    var on = !customBtn.dataset.on;
    customBtn.dataset.on = on ? '1' : '';
    window.DT2Input.customize(on);
    paintCustom(!!on);
    if (on) closePanel();
  };

  var fsBtn = panel.querySelector('#dt2-fs');
  function paintFs() {
    fsBtn.textContent = document.fullscreenElement || document.webkitFullscreenElement ? '退出全屏' : '全屏';
  }
  paintFs();
  document.addEventListener('fullscreenchange', paintFs);
  document.addEventListener('webkitfullscreenchange', paintFs);
  fsBtn.onclick = function (e) {
    e.stopPropagation();
    var el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
    } else {
      var fn = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!fn) { showToast('此浏览器不支持全屏'); return; }
      // 手机上横屏体验更好，但失败不影响全屏
      try {
        fn.call(el).then(function () {
          if (screen.orientation && screen.orientation.lock) {
            screen.orientation.lock('landscape').catch(function () {});
          }
        }).catch(function () { showToast('全屏被拒绝'); });
      } catch (err) { showToast('全屏被拒绝'); }
    }
  };

  var msaaBtn = panel.querySelector('#dt2-msaa');
  function paintMsaa() { msaaBtn.textContent = '抗锯齿：' + (cfg.msaa ? '开' : '关'); }
  paintMsaa();
  msaaBtn.onclick = function (e) {
    e.stopPropagation();
    cfg.msaa = !cfg.msaa;
    save();
    paintMsaa();
    try { localStorage.setItem('dt2_msaa', cfg.msaa ? '1' : '0'); } catch (err) {}
    showToast('抗锯齿：' + (cfg.msaa ? '开' : '关') + '（重开页面生效）');
  };

  // ---------------------------------------------------------------- show / hide

  function inMission() {
    if (document.pointerLockElement) return true;
    var api = window.DT2Cheat;
    return !!(api && typeof api.inMission === 'function' && api.inMission());
  }

  function syncVisibility() {
    var hide = inMission();
    fab.style.display = hide ? 'none' : 'block';
    if (hide) panel.style.display = 'none';
  }
  setInterval(syncVisibility, 500);

  function openPanel() {
    if (inMission()) return;
    panel.style.display = 'block';
    positionPanel();
    updateLabel();
  }
  function closePanel() { panel.style.display = 'none'; }
  function togglePanel() {
    if (panel.style.display === 'block') closePanel(); else openPanel();
  }

  // ---------------------------------------------------------------- drag

  function place(x, y) {
    var w = windowSize();
    x = Math.max(2, Math.min(w.w - 46, x));
    y = Math.max(2, Math.min(w.h - 46, y));
    fab.style.left = x + 'px';
    fab.style.top = y + 'px';
    fab.style.right = 'auto';
    fab.style.bottom = 'auto';
    cfg.x = x; cfg.y = y;
    positionPanel();
  }

  function positionPanel() {
    if (panel.style.display !== 'block') return;
    var r = fab.getBoundingClientRect();
    var w = windowSize();
    var pw = panel.offsetWidth || 252;
    var ph = panel.offsetHeight || 330;
    var x = r.left - pw - 10;
    if (x < 8) x = Math.min(w.w - pw - 8, r.right + 10);
    var y = r.top + r.height / 2 - ph / 2;
    y = Math.max(8, Math.min(w.h - ph - 8, y));
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
  }

  var drag = null;
  function startDrag(e, x, y) {
    var r = fab.getBoundingClientRect();
    drag = { dx: x - r.left, dy: y - r.top, sx: x, sy: y, moved: false };
    fab.className = 'dragging';
    window.__dt2Drag = true;
    e.preventDefault();
    e.stopPropagation();
  }
  function moveDrag(x, y) {
    if (!drag) return;
    if (!drag.moved && (Math.abs(x - drag.sx) > 4 || Math.abs(y - drag.sy) > 4)) drag.moved = true;
    if (drag.moved) place(x - drag.dx, y - drag.dy);
  }
  function endDrag() {
    if (!drag) return;
    var moved = drag.moved;
    drag = null;
    window.__dt2Drag = false;
    fab.className = '';
    if (moved) save(); else togglePanel();
  }

  fab.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    startDrag(e, e.clientX, e.clientY);
  });
  window.addEventListener('mousemove', function (e) { moveDrag(e.clientX, e.clientY); }, true);
  window.addEventListener('mouseup', function () { endDrag(); }, true);

  fab.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    if (t) startDrag(e, t.clientX, t.clientY);
  }, { passive: false });
  window.addEventListener('touchmove', function (e) {
    var t = e.touches[0];
    if (t) moveDrag(t.clientX, t.clientY);
  }, true);
  window.addEventListener('touchend', function () { endDrag(); }, true);

  window.addEventListener('keydown', function (e) {
    if (e.key === 'F2') {
      e.preventDefault();
      togglePanel();
    }
  }, true);
  window.addEventListener('resize', function () {
    if (cfg.x !== null) place(cfg.x, cfg.y);
    setTimeout(applyResolution, 80);
    positionPanel();
  });

  addOption('q', QUALITY);
  // 首次打开时，若 localStorage 还没有选择，跟随 touch.js 的自动判断
  if (window.DT2Input && !localStorage.getItem('dt2_input')) cfg.input = window.DT2Input.mode() === 'touch' ? 'auto' : 'mouse';
  if (window.DT2Input && window.DT2Input.stick) cfg.stick = window.DT2Input.stick();
  addOption('input', INPUT);
  addOption('stick', STICK);
  addOption('res', RES);
  addOption('fps', FPS);
  markActive();
  updateLabel();

  // ---------------------------------------------------------------- boot

  if (cfg.x === null) {
    place(windowSize().w - 56, Math.round(windowSize().h * 0.42));
  } else {
    place(cfg.x, cfg.y);
  }

  var tries = 0;
  var timer = setInterval(function () {
    tries++;
    var ready = installLoop();
    if (ready && tries > 3) {
      clearInterval(timer);
      applyResolution();
      setInterval(function () { installLoop(); fixTiming(); }, 1000);
    }
    if (tries > 900) clearInterval(timer);
  }, 100);
})();
