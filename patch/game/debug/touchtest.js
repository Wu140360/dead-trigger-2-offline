// 合成触摸探针（仅 ?touchtest）：
// 直接向 canvas 派发真实的 TouchEvent 序列，观察引擎是否把触摸喂进 Input
// （若 Unity 的 simulateMouseWithTouches 或触摸输入有效，会看到视角转动/UI 反应）
(function () {
  'use strict';
  if (!/[?&]touchtest\b/.test(location.search)) return;

  var canvas = document.getElementById('canvas');
  if (!canvas) return;

  function makeTouch(x, y, id) {
    var t = new Touch({ identifier: id, target: canvas, clientX: x, clientY: y, pageX: x, pageY: y,
      screenX: x, screenY: y, radiusX: 12, radiusY: 12, force: 1 });
    return t;
  }

  function fire(type, touches) {
    var ev = new TouchEvent(type, { bubbles: true, cancelable: true, touches: touches,
      targetTouches: touches, changedTouches: touches });
    canvas.dispatchEvent(ev);
  }

  var n = 0, x0 = 0, y0 = 0;
  setInterval(function () {
    var w = window.innerWidth, h = window.innerHeight;
    if (!n) { x0 = Math.round(w * 0.6); y0 = Math.round(h * 0.5); }
    n++;
    var x = x0 + ((n % 20) - 10) * 8;
    var t = makeTouch(x, y0, 1);
    if (n === 1) fire('touchstart', [t]);
    fire('touchmove', [t]);
    if (n % 20 === 0) fire('touchend', []);
    console.log('[touchtest] dispatched ' + n + ' at ' + x + ',' + y0);
  }, 60);

  var tip = document.createElement('div');
  tip.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;padding:8px 10px;border-radius:4px;' +
    'background:rgba(0,0,0,.78);color:#f0d68a;font:12px/1.5 monospace;white-space:pre;pointer-events:none';
  tip.textContent = '合成触摸探针运行中\n若视角在自行左右摆动 → 引擎认触摸\n若完全没反应 → 引擎不喂触摸';
  document.body.appendChild(tip);
})();
