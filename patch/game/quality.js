// 画质档位：Unity 在启动时读取 globalgamemanagers 里的 m_CurrentQuality，之后不再改变。
// 构建里烘焙了 4 档（MFLow / MFHigh / MFMedium / MFUltraHigh），默认停在第 0 档（MFLow）。
// 这里只做两件事：
//   1) 把用户选的档位存起来，并提供 __dt2QualityUrl() 让 lazydata 换成对应的预生成文件
//   2) 提前接管 WebGL 上下文，按需打开 MSAA（必须在 Unity 创建上下文之前）
//
// 预生成文件：tools/make_quality_variants.py -> data/files/quality/q0..q3.bin
(function () {
  'use strict';
  var KEY = 'dt2_quality';
  var LEVELS = { '0': 'MFLow', '1': 'MFHigh', '2': 'MFMedium', '3': 'MFUltraHigh' };

  function chosen() {
    var v = parseInt(localStorage.getItem(KEY) || '0', 10);
    return LEVELS.hasOwnProperty(String(v)) ? v : 0;
  }
  window.__dt2Quality = chosen();
  window.__dt2QualityName = LEVELS[String(window.__dt2Quality)];

  // lazydata 在读取每个数据文件时调用它；只替换 globalgamemanagers
  window.__dt2QualityUrl = function (url) {
    if (!/globalgamemanagers(\?|$)/.test(url)) return url;
    var q = chosen();
    if (!q) return url;                      // 0 档就是原文件
    var base = url.replace(/globalgamemanagers.*$/, 'quality/q' + q + '.bin');
    return base;
  };

  // 抗锯齿：Unity 通常以 antialias:false 建上下文，这里按设置强制打开。
  // 只在没有 MSAA 需求时保持原样，避免无谓的显存开销。
  var aa = localStorage.getItem('dt2_msaa') === '1';
  if (aa) {
    var real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
      if (type === 'webgl' || type === 'experimental-webgl') {
        attrs = Object.assign({}, attrs || {}, { antialias: true });
      }
      return real.call(this, type, attrs);
    };
  }
})();
