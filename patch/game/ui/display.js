// 画面相关：分辨率、帧率、画质档位、抗锯齿、全屏。
//
// 分辨率原理：Unity 按 canvas 的 CSS 尺寸建渲染目标。要让渲染分辨率高于窗口，
// 就把 canvas 的 CSS 尺寸放大再缩回去（stage 用 zoom），鼠标/触摸坐标按同一倍率换算。
//
// 设置项通过 DT2UI.section 注册，面板只负责渲染。
(function () {
  'use strict';

  var RES = [['native', '原生'], ['auto', '自适应屏幕分辨率'], ['1080', '1080P'], ['1440', '2K'], ['2160', '4K']];
  var FPS = [['auto', '不限'], ['60', '60'], ['90', '90'], ['120', '120'], ['30', '30']];
  var QUALITY = [['0', '流畅'], ['2', '均衡'], ['1', '高'], ['3', '极高']];
  var STORE = 'dt2_ui_v2';

  var cfg = { res: 'native', fps: 'auto', q: '0', msaa: false };
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {};
    if (saved.res) cfg.res = String(saved.res);
    if (saved.fps) cfg.fps = String(saved.fps);
    if (saved.q) cfg.q = String(saved.q);
    if (saved.msaa) cfg.msaa = !!saved.msaa;
  } catch (e) {}
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify({ res: cfg.res, fps: cfg.fps, q: cfg.q, msaa: cfg.msaa })); } catch (e) {}
  }

  var stage = document.getElementById('dt2-stage');
  var canvas = document.getElementById('canvas');

  function windowSize() {
    return {
      w: window.innerWidth || document.documentElement.clientWidth || 960,
      h: window.innerHeight || document.documentElement.clientHeight || 540,
    };
  }

  // ---------------------------------------------------------------- 分辨率
  function resolutionFactor() {
    if (cfg.res === 'native') return 1;
    if (cfg.res === 'auto') return Math.min(4, Math.max(1, window.devicePixelRatio || 1));
    var h = parseInt(cfg.res, 10) || 0;
    if (!h) return 1;
    return Math.max(1, h / windowSize().h);
  }

  function applyResolution() {
    if (!stage) return;
    var f = resolutionFactor();
    var want = f === 1 ? '' : String(1 / f);
    if (stage.style.zoom !== want) stage.style.zoom = want;
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }

  window.DT2Display = { factor: resolutionFactor };

  // 鼠标坐标同样要按倍率换算；movementX/Y 是指针锁定的原始位移，不能动
  ['mousemove', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu'].forEach(function (t) {
    window.addEventListener(t, function (e) {
      if (window.__dt2Drag) return;
      var f = resolutionFactor();
      if (f === 1 || e.target !== canvas) return;
      ['clientX', 'clientY', 'pageX', 'pageY', 'offsetX', 'offsetY', 'x', 'y'].forEach(function (k) {
        try {
          var v = e[k];
          if (typeof v === 'number' && v) Object.defineProperty(e, k, { value: v * f, configurable: true });
        } catch (err) {}
      });
    }, true);
  });

  // ---------------------------------------------------------------- 帧率
  var counter = { frames: 0, since: performance.now(), value: 0 };

  function capFps() { var n = parseInt(cfg.fps, 10); return n > 0 ? n : 0; }

  function fixTiming() {
    var B = window.Browser;
    if (!B || !B.mainLoop) return;
    var ml = B.mainLoop;
    if (ml.timingMode !== 1 || ml.timingValue > 1) {
      ml.timingMode = 1; ml.timingValue = 1; ml.method = 'rAF';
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
      var now = performance.now(), cap = capFps();
      if (cap && now - wrapper.last < (1000 / cap) - 0.7) { ml.scheduler(); return; }
      wrapper.last = now;
      counter.frames++;
      if (now - counter.since >= 1000) {
        counter.value = Math.round(counter.frames * 1000 / (now - counter.since));
        counter.frames = 0; counter.since = now;
        paintStatus();
      }
      return orig.apply(this, arguments);
    };
    wrapper.last = 0;
    ml.__dt2Wrapper = wrapper;
    ml.runner = wrapper;
    fixTiming();
    return true;
  }

  // ---------------------------------------------------------------- 状态文字
  function paintStatus() {
    var el = document.getElementById('dt2-status');
    if (!el) return;
    var cap = capFps();
    el.innerHTML = '当前帧率：' + (counter.value || '--') + (cap ? '（上限 ' + cap + '）' : '') +
      '<br>渲染：' + (canvas ? canvas.width + '×' + canvas.height : '--');
  }
  setInterval(paintStatus, 1000);

  // ---------------------------------------------------------------- 全屏
  function toggleFullscreen() {
    var el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen || function () {}).call(document);
      return;
    }
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) { if (window.DT2UI) window.DT2UI.toast('此浏览器不支持全屏'); return; }
    try {
      var p = fn.call(el);
      if (p && p.then) p.then(function () {
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () {});
      }).catch(function () { if (window.DT2UI) window.DT2UI.toast('全屏被拒绝'); });
    } catch (e) { if (window.DT2UI) window.DT2UI.toast('全屏被拒绝'); }
  }

  // ---------------------------------------------------------------- 注册设置
  function register() {
    if (!window.DT2UI) return;
    window.DT2UI.section({
      id: 'video',
      title: '画面',
      order: 1,
      items: [
        { id: 'quality', type: 'segmented', title: '画质', options: QUALITY, sec: '画面',
          value: function () { return cfg.q; },
          onSelect: function (v) {
            cfg.q = v; save();
            try { localStorage.setItem('dt2_quality', v); } catch (e) {}
            window.DT2UI.toast('画质：' + label(QUALITY, v) + '（重开页面生效）');
          },
          note: '画质 / 抗锯齿在重开页面后生效' },
        { id: 'msaa', type: 'toggle', title: '抗锯齿', text: '抗锯齿',
          value: function () { return cfg.msaa; },
          onToggle: function (on) {
            cfg.msaa = on; save();
            try { localStorage.setItem('dt2_msaa', on ? '1' : '0'); } catch (e) {}
            window.DT2UI.toast('抗锯齿：' + (on ? '开' : '关') + '（重开页面生效）');
          } },
        { id: 'res', type: 'segmented', title: '分辨率', options: RES, sec: '输出',
          value: function () { return cfg.res; },
          onSelect: function (v) { cfg.res = v; save(); applyResolution(); } },
        { id: 'fps', type: 'segmented', title: '帧率上限', options: FPS,
          value: function () { return cfg.fps; },
          onSelect: function (v) { cfg.fps = v; save(); paintStatus(); } },
        { id: 'status', type: 'note', domId: 'dt2-status', text: function () { return '当前帧率：--'; } },
        { id: 'fs', type: 'actions', refresh: false, items: [{ text: '全屏', onClick: toggleFullscreen }] },
      ],
    });
    paintStatus();
  }

  function label(list, v) {
    for (var i = 0; i < list.length; i++) if (String(list[i][0]) === String(v)) return list[i][1];
    return v;
  }

  function boot() {
    applyResolution();
    installLoop();
    setInterval(installLoop, 1000);
    window.addEventListener('resize', applyResolution);
    if (window.DT2UI) register();
    else setTimeout(boot, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
