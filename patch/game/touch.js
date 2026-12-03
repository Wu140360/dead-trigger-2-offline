// 触屏 / 键鼠 两种操控模式。
//
// Unity 这个 WebGL 构建本身带触摸输入（Game 里 JoystickBase 用 FingerID 取 Input.touches），
// 所以触屏模式下不需要模拟鼠标——只要保证：
//   1) 页面不吃掉手势（touch-action:none、禁止双击缩放）
//   2) 触摸坐标和"分辨率缩放"用同一套倍率（canvas 被 CSS zoom 放大过）
//   3) 面板按钮不被触摸穿透误触
//
// 模式存在 localStorage.dt2_input：auto / touch / mouse，默认 auto（有触摸点就按触屏）。
(function () {
  'use strict';
  var KEY = 'dt2_input';

  function hasTouch() {
    return (navigator.maxTouchPoints || 0) > 0 ||
      'ontouchstart' in window ||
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

  function resolutionFactor() {
    // display.js 把 stage 用 zoom 放大后渲染，触摸坐标要同样放大回去
    var stage = document.getElementById('dt2-stage');
    if (!stage) return 1;
    var z = parseFloat(stage.style.zoom || '1');
    return z > 0 ? 1 / z : 1;
  }

  function scaleTouch(e) {
    var f = resolutionFactor();
    if (f === 1) return;
    ['touches', 'changedTouches', 'targetTouches'].forEach(function (list) {
      var arr = e[list];
      if (!arr) return;
      for (var i = 0; i < arr.length; i++) {
        var t = arr[i];
        ['clientX', 'clientY', 'pageX', 'pageY', 'screenX', 'screenY'].forEach(function (k) {
          try {
            var v = t[k];
            if (typeof v === 'number') Object.defineProperty(t, k, { value: v * f, configurable: true });
          } catch (err) {}
        });
      }
    });
  }

  function apply() {
    var m = mode();
    window.__dt2Input = m;
    var touch = m === 'touch';
    document.documentElement.classList.toggle('dt2-touch', touch);
    document.documentElement.classList.toggle('dt2-mouse', !touch);

    var canvas = document.getElementById('canvas');
    if (canvas) {
      // 触摸模式下必须关掉浏览器手势，否则拖动视角会被当成滚动/缩放
      canvas.style.touchAction = touch ? 'none' : '';
      canvas.style.webkitUserSelect = 'none';
    }
    var stage = document.getElementById('dt2-stage');
    if (stage) stage.style.touchAction = touch ? 'none' : '';

    if (touch) {
      document.addEventListener('touchstart', scaleTouch, { capture: true, passive: true });
      document.addEventListener('touchmove', scaleTouch, { capture: true, passive: true });
      document.addEventListener('touchend', scaleTouch, { capture: true, passive: true });
      // 双击缩放会打断摇杆操作
      document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { capture: true });
    }
    console.log('[touch] mode = ' + m + (hasTouch() ? ' (device has touch)' : ' (no touch points)'));
  }

  window.DT2Input = {
    mode: mode,
    hasTouch: hasTouch,
    set: function (v) {
      try { localStorage.setItem(KEY, v); } catch (e) {}
      apply();
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();
})();
