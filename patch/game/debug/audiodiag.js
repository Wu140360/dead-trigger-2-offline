// 音频诊断面板（仅 ?audiodiag 时由 index.html 加载）
//   ctx  : AudioContext 状态
//   原生  : 浏览器原生 AAC 是否可用
//   decode: 调用次数 / 原生失败次数
//   内置  : 内置解码器解出 / 缓存命中 / 失败
// 点面板会播一声 440Hz 测试音（判断是上下文不通还是引擎混音链不通）
(function () {
  'use strict';
  if (!/[?&]audiodiag\b/.test(location.search)) return;
  if (!window.DT2Audio) { console.warn('[audiodiag] DT2Audio 未就绪'); return; }

  var panel = document.createElement('div');
  panel.id = 'dt2-adiag';
  panel.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;padding:8px 10px;border-radius:4px;' +
    'background:rgba(0,0,0,.78);color:#f0d68a;font:12px/1.5 monospace;white-space:pre;cursor:pointer';
  panel.addEventListener('click', function () { window.DT2Audio.beep(); });
  document.body.appendChild(panel);

  function paint() {
    var s = window.DT2Audio.stats();
    var n = window.DT2Audio.nativeAac();
    panel.textContent =
      'ctx   : ' + window.DT2Audio.state() +
      '\n原生  : ' + (n === null ? '未测' : n ? '可用' : '不可用 → 内置接管') +
      '\ndecode: 调用 ' + s.calls + ' · 原生失败 ' + s.nativeFail +
      '\n内置  : 解出 ' + s.decoded + ' · 缓存命中 ' + s.cacheHits + ' · 失败 ' + s.failed +
      '\n>>> 点这里播测试音';
  }
  setInterval(paint, 500);
  paint();
})();
