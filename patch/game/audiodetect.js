// 声音检测：与音频解码完全解耦。
//
// 只做一件事——在 WebAudio 层观测"谁在播什么"：
//   - 包装 AudioBufferSourceNode.start/stop，拿到每次播放的时长、是否循环、PCM 指纹
//   - 分类：点击音（UI） / 内部静音 ping / 音效 sfx / 音乐 music
//   - 对外提供计数、最近一次"真正的游戏声音"时间、音源起播回调
//
// 依赖：无（不依赖 audio.js，也不依赖解码逻辑；只看已经解码好的 AudioBuffer）
// 使用方：touch.js（暂停检测）、debug/touchdebug.js（面板）
//
// 判定依据（实测，服务端按点击时间对齐统计）：
//   按钮点击音 = 指纹 5_2_1742779615 / 0.046s 双声道，35 次播放全部落在点击后 ~70ms
//   内部静音 ping = 我们自己播的 1 采样缓冲，时长≈0
(function () {
  'use strict';

  var stat = {
    starts: 0,        // 所有音源起播次数
    stops: 0,         // 音源被显式停止次数
    sfx: 0,           // 真实音效
    music: 0,         // 音乐 / 环境循环
    clickSounds: 0,   // 按钮点击音（UI）
    internal: 0,      // 内部静音 ping 等非游戏声音
  };

  var recent = [];        // 最近播放明细（面板/排查用）
  var lastSoundAt = 0;    // 最近一次真实游戏声音的时间戳
  var startHooks = [];    // 音源起播回调（事件驱动用）
  var seen = new WeakMap();

  // 实测得到的按钮点击音指纹；同时按时长区间兜底，避免不同解码器浮点差异
  var CLICK_FP = '5_2_1742779615';
  function isClickSound(fp, b) {
    if (fp === CLICK_FP) return true;
    try {
      if (b && b.numberOfChannels === 2 && b.duration > 0.032 && b.duration < 0.062) return true;
    } catch (e) {}
    return false;
  }

  // 用已解码的 PCM 做轻量指纹：时长 + 声道 + 8 个等距采样点的哈希
  function fingerprint(b) {
    try {
      var c0 = b.getChannelData(0);
      if (!c0 || !c0.length) return 'x';
      var step = Math.max(1, Math.floor(c0.length / 8)), h = 0;
      for (var i = 0; i < 8; i++) h = (h * 31 + Math.round((c0[i * step] || 0) * 1000)) | 0;
      return Math.round(b.duration * 100) + '_' + b.numberOfChannels + '_' + h;
    } catch (e) { return 'x'; }
  }

  // ---------------------------------------------------------------- 采样上报
  // 仅在 ?touchdebug / ?audioasm 下启用，用于离线分析（服务端 data/audio.log）
  var collect = /[?&](touchdebug|audioasm)\b/.test(location.search);
  var pending = [], flushTimer = null;

  function sample(row) {
    if (!collect) return;
    pending.push({ tag: 'A', data: row });
    if (pending.length >= 40) flushSample();
    else if (!flushTimer) flushTimer = setTimeout(flushSample, 600);
  }
  function flushSample() {
    flushTimer = null;
    if (!pending.length) return;
    var rows = pending.splice(0, pending.length);
    try {
      fetch('/api/audio-log', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: rows }),
      }).catch(function () {});
    } catch (e) {}
  }

  // ---------------------------------------------------------------- 挂钩
  (function hook() {
    try {
      var ABSN = window.AudioBufferSourceNode;
      if (!ABSN || !ABSN.prototype || ABSN.prototype.__dt2Sound) return;
      var st = ABSN.prototype.start, sp = ABSN.prototype.stop;

      if (st) ABSN.prototype.start = function () {
        stat.starts++;
        try {
          var b = this.buffer, now = (window.performance || Date).now();
          var fp = b ? fingerprint(b) : '';
          if (collect) sample({ t: Date.now(), fp: fp, d: b ? Math.round(b.duration * 1000) / 1000 : 0,
                                loop: !!this.loop });
          if (isClickSound(fp, b)) { stat.clickSounds++; }
          else if (b && b.duration < 0.02) { stat.internal++; }
          else if (b && b.duration) {
            var prev = seen.get(b);
            // 同一 buffer 在自身时长附近再次开始 = 循环/环境音（Unity 的循环常是播完再 start）
            var loopish = this.loop || (prev && now - prev < Math.max(3000, b.duration * 1200));
            seen.set(b, now);
            if (loopish || b.duration > 6) stat.music++;
            else stat.sfx++;
            lastSoundAt = Date.now();
            recent.push({ dur: Math.round(b.duration * 100) / 100, loop: !!this.loop, loopish: !!loopish });
            if (recent.length > 12) recent.shift();
          }
        } catch (e) {}
        for (var i = 0; i < startHooks.length; i++) { try { startHooks[i](); } catch (err) {} }
        return st.apply(this, arguments);
      };

      if (sp) ABSN.prototype.stop = function () {
        stat.stops++;
        return sp.apply(this, arguments);
      };
      ABSN.prototype.__dt2Sound = true;
    } catch (e) { console.warn('[sound] hook failed: ' + e.message); }
  })();

  // ---------------------------------------------------------------- 对外
  window.DT2Sound = {
    stats: function () {
      return {
        starts: stat.starts, stops: stat.stops,
        sfx: stat.sfx, music: stat.music,
        clickSounds: stat.clickSounds, internal: stat.internal,
        lastSoundAt: lastSoundAt,
      };
    },
    onSourceStart: function (fn) { if (typeof fn === 'function') startHooks.push(fn); },
    recent: function () { try { return recent.slice(); } catch (e) { return []; } },
    markClick: function () { /* 预留：时间窗归属，当前未启用 */ },
  };
})();
