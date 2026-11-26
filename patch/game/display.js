// Display options for the Dead Trigger 2 WebGL build.
//
// The panel is not a permanent overlay: it appears when the game is paused (pointer lock
// released, i.e. the player pressed Esc in a mission) or with F2, so nothing floats on top
// of the game while it runs.
//
// Resolution: Unity sizes its render target from the canvas' CSS size. To render above the
// window resolution the canvas gets a larger CSS size and is zoomed back down, and mouse
// coordinates are scaled by the same factor so the game's hit testing stays exact.
//
// Frame rate: Unity drives the game from a requestAnimationFrame loop; when it asks for a
// lower rate emscripten either falls back to setTimeout or skips frames. Both are undone
// here, and an optional cap skips rAF ticks.
(function () {
  'use strict';

  var STORE_KEY = 'dt2_display_v1';
  var RES = [['auto', '自动'], ['1080', '1080P'], ['1440', '2K'], ['2160', '4K']];
  var FPS = [['auto', '不限'], ['60', '60'], ['90', '90'], ['120', '120'], ['30', '30']];

  var cfg = { res: 'auto', fps: 'auto' };
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved && saved.res) cfg.res = String(saved.res);
    if (saved && saved.fps) cfg.fps = String(saved.fps);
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
    if (cfg.res === 'auto') return 1;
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
    var f = resolutionFactor();
    if (f === 1) return;
    if (e.target !== canvas) return;
    ['clientX', 'clientY', 'pageX', 'pageY', 'offsetX', 'offsetY', 'x', 'y',
      'movementX', 'movementY'].forEach(function (k) {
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

  // ---------------------------------------------------------------- panel

  var style = document.createElement('style');
  style.textContent = [
    '#dt2-display-panel{position:fixed;right:26px;top:50%;transform:translateY(-50%);z-index:41;width:250px;',
    'padding:14px 16px 16px;background:linear-gradient(180deg,rgba(18,20,22,.96),rgba(8,9,10,.96));',
    'border:1px solid rgba(214,178,92,.45);border-radius:4px;color:#e6e6e6;',
    'font:13px/1.5 "Microsoft YaHei",sans-serif;display:none;box-shadow:0 10px 34px rgba(0,0,0,.6)}',
    '#dt2-display-panel h4{margin:0 0 8px;font-size:12px;font-weight:600;color:#d6b25c;letter-spacing:1px}',
    '#dt2-display-panel .row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}',
    '#dt2-display-panel button{flex:1 0 auto;min-width:46px;padding:5px 8px;border-radius:3px;cursor:pointer;',
    'border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.05);color:#dcdcdc;font:12px/1.2 inherit}',
    '#dt2-display-panel button:hover{background:rgba(214,178,92,.22)}',
    '#dt2-display-panel button.on{background:#c8a24a;border-color:#e0bf70;color:#1a1408;font-weight:600}',
    '#dt2-display-panel .note{color:#8b949b;font-size:11px;margin-top:2px}',
    '#dt2-display-toast{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:60;',
    'padding:10px 20px;border-radius:3px;background:rgba(0,0,0,.8);color:#f2e2b8;border:1px solid rgba(224,191,112,.5);',
    'font:14px/1.2 "Microsoft YaHei",sans-serif;opacity:0;transition:opacity .2s;pointer-events:none}'
  ].join('');
  document.head.appendChild(style);

  var panel = document.createElement('div');
  panel.id = 'dt2-display-panel';
  panel.innerHTML =
    '<h4>画面设置</h4><div class="row" data-group="res"></div>' +
    '<h4>帧率上限</h4><div class="row" data-group="fps"></div>' +
    '<div class="note" id="dt2-fps-label">当前帧率：--</div>';

  var toast = document.createElement('div');
  toast.id = 'dt2-display-toast';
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
        if (group === 'res') applyResolution();
        updateLabel();
      };
      box.appendChild(b);
    });
  }

  function markActive() {
    ['res', 'fps'].forEach(function (g) {
      var nodes = panel.querySelectorAll('[data-group="' + g + '"] button');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].className = nodes[i].dataset.value === cfg[g] ? 'on' : '';
      }
    });
  }

  function updateLabel() {
    var el = document.getElementById('dt2-fps-label');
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

  function openPanel() {
    if (document.pointerLockElement) return;
    panel.style.display = 'block';
    updateLabel();
  }
  function closePanel() { panel.style.display = 'none'; }

  // The panel belongs to the pause screen: it opens when a locked pointer is released and
  // closes as soon as play resumes. F2 is the fallback outside missions.
  var wasLocked = false;
  document.addEventListener('pointerlockchange', function () {
    var locked = !!document.pointerLockElement;
    if (locked) closePanel();
    else if (wasLocked) openPanel();
    wasLocked = locked;
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'F2') {
      e.preventDefault();
      if (panel.style.display === 'block') closePanel(); else openPanel();
    }
  }, true);
  window.addEventListener('resize', function () { setTimeout(applyResolution, 80); });

  addOption('res', RES);
  addOption('fps', FPS);
  markActive();
  updateLabel();

  // ---------------------------------------------------------------- boot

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
