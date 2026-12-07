// 音频接管：让安卓浏览器也能出声。
//
// 背景：这个 WebGL 构建把音频存成 MP4(mp42) 容器里的 AAC，
// 而安卓的 Chromium WebView（Edge）不带 AAC 解码器，decodeAudioData 一律 EncodingError，
// Unity 拿到空 buffer 后静默播放 → 整局没声音。
//
// 做法：拦截 AudioContext.prototype.decodeAudioData
//   1. 桌面浏览器原生能解，先让原生解（它有硬件加速，比 wasm 快）
//   2. 原生失败（安卓）→ 用内置 faad2(wasm) 解 → 包成 AudioBuffer 交回 Unity
//   3. 第一次失败后记住"原生不可用"，后续直接走内置，不再白试
//   4. 解码结果按内容哈希缓存；faad2 实例有状态，解码请求串行排队
//   5. 音频上下文需要在用户手势里 resume（自动播放策略），这里一并处理
//
// 依赖：mp4aac.js（拆 MP4 → ADTS）、aac-decoder.js（faad2 wasm，UMD 全局 aac-decoder）
(function () {
  'use strict';

  var CACHE_MAX = 64 * 1024 * 1024;      // 解码缓存上限
  var REPORT_DEDUPE = {};                // 同一文件只上报一次

  var stat = {
    calls: 0,        // decodeAudioData 被调用次数
    nativeFail: 0,   // 原生解码失败次数
    decoded: 0,      // 内置解码成功次数
    cacheHits: 0,
    failed: 0,       // 内置解码也失败
    starts: 0,       // 音频源开始播放次数
    stops: 0,        // 音频源被显式停止次数
    clickSounds: 0,  // 归因为点击/UI 音的声音（已从 sfx/music 中剔除）
    uiSounds: 0,     // 按指纹识别出的 UI 音种类数
    internal: 0,     // 内部静音 ping 等非游戏声音
    sfx: 0,          // 短音效（buffer ≤6s 且不循环）开始次数
    music: 0,        // 长音频/循环（背景音乐）开始次数
  };

  var recent = [];         // 最近播放明细（模块级，供 DT2Audio.recent() 读取）
  var lastSoundAt = 0;     // 最近一次"真正的游戏声音"（非点击音、非内部 ping）
  var nativeAac = null;    // null=未知 / true=可用 / false=不可用
  var decoder = null;      // faad2 实例
  var queue = Promise.resolve();
  var cache = new Map(), cacheBytes = 0;

  // ------------------------------------------------------------------ 工具
  function isMp4(buf) {
    try {
      var u = new Uint8Array(buf, 0, 8);
      return u[4] === 0x66 && u[5] === 0x74 && u[6] === 0x79 && u[7] === 0x70;   // 'ftyp'
    } catch (e) { return false; }
  }
  function hex(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += ('0' + u8[i].toString(16)).slice(-2);
    return s;
  }
  function keyOf(ab) {
    var b = new Uint8Array(ab), n = Math.min(64, b.length), h = 0;
    for (var i = 0; i < n; i++) h = (h * 31 + b[i]) | 0;
    return ab.byteLength + ':' + h;
  }
  function report(msg, dedupeKey) {
    if (dedupeKey) {
      if (REPORT_DEDUPE[dedupeKey]) return;
      REPORT_DEDUPE[dedupeKey] = 1;
    }
    try {
      fetch('/api/client-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ level: 'audfail', msg: msg.slice(0, 400) }),
      });
    } catch (e) {}
  }

  // ------------------------------------------------------------------ 解码
  // 统计 WebAudio 的播放/停止：暂停游戏会把正在播的音源全部 stop，
  // 这是页面侧唯一能观测到的"暂停"副作用。
  var startHooks = [];

  (function hookAudioCounters() {
    try {
      var ABSN = window.AudioBufferSourceNode;
      if (!ABSN || !ABSN.prototype || ABSN.prototype.__dt2Count) return;
      var st = ABSN.prototype.start, sp = ABSN.prototype.stop;
      var seen = new WeakMap();       // buffer → 上次开始播放的时间
      var clickUntil = 0;             // 已停用（时间窗识别关闭）
      // 实测得到的按钮点击音指纹（服务端按点击时间对齐统计出来的，
      // 35 次播放 35 次都落在点击后 ~70ms）。时长区间放宽，避免不同解码器浮点差异。
      var CLICK_FP = '5_2_1742779615';
      function isClickSound(fp, b) {
        if (fp === CLICK_FP) return true;
        try {
          if (b && b.numberOfChannels === 2 && b.duration > 0.032 && b.duration < 0.062) return true;
        } catch (e) {}
        return false;
      }
      var collect = /[?&](touchdebug|audioasm)\b/.test(location.search);   // 采样仅在调试参数下启用
      var pending = [], flushTimer = null;

      // 采样上报：每 600ms 或攒够 40 条发一次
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
      var fpStats = new Map();        // 音频指纹 → {n: 播放次数, click: 被判为点击音的次数}

      // 用已解码的 PCM 做轻量指纹：时长 + 声道 + 8 个采样点哈希。
      // 同一个音效每次播放指纹都一样，据此可以认出"那个点击音"。
      function fingerprint(b) {
        try {
          var d = Math.round(b.duration * 100);
          var c0 = b.getChannelData(0);
          if (!c0 || !c0.length) return 'x';
          var step = Math.max(1, Math.floor(c0.length / 8)), h = 0;
          for (var i = 0; i < 8; i++) h = (h * 31 + Math.round((c0[i * step] || 0) * 1000)) | 0;
          return d + '_' + b.numberOfChannels + '_' + h;
        } catch (e) { return 'x'; }
      }
      if (st) ABSN.prototype.start = function () {
        stat.starts++;
        try {
          var b = this.buffer, now = (window.performance || Date).now();
          // 我们刚合成过点击 → 这段时间内起播的声音归属于点击，不计入 sfx/music
          var fp = b ? fingerprint(b) : '';
          var rec = fpStats.get(fp);
          if (!rec) { rec = { n: 0, click: 0 }; fpStats.set(fp, rec); }
          rec.n++;
          if (collect) sample({ t: Date.now(), fp: fp, d: b ? Math.round(b.duration * 1000) / 1000 : 0,
                               loop: !!this.loop, kind: (rec.n > 1 ? 'r' : 'n') });
          // 点击音：不计入 sfx / music，从源头保证声学判据干净
          if (isClickSound(fp, b)) { stat.clickSounds++; return st.apply(this, arguments); }
          // 我们自己播的静音 ping（1 个采样，时长≈0）不是游戏音效，不能计入 sfx
          if (b && b.duration < 0.02) { stat.internal++; return st.apply(this, arguments); }
          if (b && b.duration) {
            var prev = seen.get(b);
            // 同一个 buffer 在它的时长附近再次开始 = 循环/环境音（Unity 的循环常是"播完再 start"）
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
      ABSN.prototype.__dt2Count = true;
    } catch (e) {}
  })();

  function getDecoder() {
    var lib = window['aac-decoder'];
    if (!lib || !lib.AACDecoder) return Promise.reject(new Error('aac-decoder 未加载'));
    if (!decoder) {
      decoder = new lib.AACDecoder();
      return decoder.ready.then(function () { return decoder; });
    }
    return Promise.resolve(decoder);
  }

  function toBuffer(ctx, out) {
    var n = out.channelData.length, len = out.samplesDecoded;
    var buf = ctx.createBuffer(n, len, out.sampleRate);
    for (var i = 0; i < n; i++) {
      if (buf.copyToChannel) buf.copyToChannel(out.channelData[i], i);
      else buf.getChannelData(i).set(out.channelData[i]);
    }
    return buf;
  }

  async function decodeMp4(ctx, arrayBuffer) {
    var info = window.Mp4Aac.demux(arrayBuffer);
    if (!info) {
      stat.failed++;
      report('demux failed: size=' + arrayBuffer.byteLength, 'dm:' + arrayBuffer.byteLength);
      return null;
    }
    var dec = await getDecoder();
    await dec.reset();
    var out = await dec.decode(info.adts);
    if (!out || !out.samplesDecoded) {
      // faad2 内部有缓冲：2 帧这种超短片段要 flush 才吐采样
      var tail = await dec.flush();
      if (tail && tail.samplesDecoded) out = tail;
    }
    if (!out || !out.samplesDecoded) {
      stat.failed++;
      report('decode empty: size=' + arrayBuffer.byteLength + ' asc=' + hex(info.asc) +
        ' frames=' + info.frames + ' adts=' + info.adts.length, 'de:' + arrayBuffer.byteLength);
      return null;
    }
    return toBuffer(ctx, out);
  }

  // 串行 + 缓存：faad2 实例有内部状态，并发会串音；同一文件只解一次
  function decodeCached(ctx, arrayBuffer) {
    var key = keyOf(arrayBuffer);
    var hit = cache.get(key);
    if (hit) { stat.cacheHits++; return Promise.resolve(hit); }

    var run = function () {
      return decodeMp4(ctx, arrayBuffer).then(function (buf) {
        if (buf) {
          stat.decoded++;
          if (cacheBytes + arrayBuffer.byteLength < CACHE_MAX) {
            cache.set(key, buf);
            cacheBytes += arrayBuffer.byteLength;
          }
        }
        return buf;
      }, function (e) {
        stat.failed++;
        report('decode throw: size=' + arrayBuffer.byteLength + ' err=' + (e && e.message),
          'dt:' + arrayBuffer.byteLength);
        return null;
      });
    };
    queue = queue.then(run, run);
    return queue;
  }

  // ------------------------------------------------------------------ 钩子
  function hookDecode() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !AC.prototype || AC.prototype.__dt2Decode || !AC.prototype.decodeAudioData) return;
    var orig = AC.prototype.decodeAudioData;

    AC.prototype.decodeAudioData = function (data, success, failure) {
      stat.calls++;
      var ctx = this, settled = false;

      // Unity 可能在原生解码后 detach 这块内存，先复制一份
      var copy = null;
      try { if (data && data.byteLength) copy = data.slice(0); } catch (e) {}

      function done(buf, force) {
        if (settled && !force) return buf;
        if (nativeAac === null && !force) nativeAac = true;
        settled = true;
        if (success) { try { success(buf); } catch (e) {} }
        return buf;
      }
      function giveUp(e) {
        if (settled) return null;
        settled = true;
        if (failure) { try { failure(e); } catch (x) {} }
        return null;
      }
      function useBuiltin() {
        settled = true;                       // 占位，异步成功后再交
        decodeCached(ctx, copy).then(function (buf) {
          if (buf) return done(buf, true);
          return giveUp(null);
        });
        return null;
      }

      // 已知原生不支持 AAC：直接走内置
      if (nativeAac === false && copy && isMp4(copy) && window.Mp4Aac) return useBuiltin();

      return orig.call(this, data, done, function (e) {
        stat.nativeFail++;
        if (copy && isMp4(copy) && window.Mp4Aac) {
          if (nativeAac === null) {
            nativeAac = false;
            console.log('[audio] 原生 AAC 不可用，改由内置解码器接管');
          }
          return useBuiltin();
        }
        return giveUp(e);
      });
    };
    AC.prototype.__dt2Decode = true;
  }

  // ------------------------------------------------------------------ 解锁
  var contexts = [];

  function hookContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || AC.__dt2Wrapped) return;
    var Wrapped = function () {
      var c = new AC();
      contexts.push(c);
      return c;
    };
    Wrapped.prototype = AC.prototype;
    if (window.AudioContext) window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
    AC.__dt2Wrapped = true;
  }

  function allContexts() {
    var out = contexts.slice();
    try { if (window.Module && Module.audioContext) out.push(Module.audioContext); } catch (e) {}
    return out;
  }

  function silentPing(c) {
    try {
      var src = c.createBufferSource();
      src.buffer = c.createBuffer(1, 1, c.sampleRate || 22050);
      src.connect(c.destination);
      src.start(0);
    } catch (e) {}
  }

  // 静音 ping 只作为"顽固引擎"的兜底：每个上下文一生只播一次（1 个采样、几乎无声），
  // 正常情况下靠 resume() 就够了，不再每次手势都制造音源。
  function resume(reason) {
    allContexts().forEach(function (c) {
      if (!c || !c.resume) return;
      if (c.state === 'running') return;          // 已经在跑，什么都不用做
      c.resume().then(function () {
        if (!c.__dt2Pinged) { c.__dt2Pinged = true; silentPing(c); }
        if (/diag/.test(location.search)) console.log('[audio] resumed by ' + reason);
      }).catch(function () {});
    });
  }

  ['touchstart', 'touchend', 'pointerdown', 'mousedown', 'click', 'keydown'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      if (e && e.isTrusted === false) return;      // 合成事件不能解锁
      resume(t);
    }, { capture: true, passive: true });
  });

  // ------------------------------------------------------------------ 对外接口
  // 诊断面板移到 debug/audiodiag.js，这里只暴露状态与测试音
  function beep() {
    var c = allContexts()[0];
    if (!c) return;
    try {
      if (c.state !== 'running' && c.resume) c.resume();
      var osc = c.createOscillator(), g = c.createGain();
      g.gain.value = 0.25;
      osc.type = 'sine';
      osc.frequency.value = 440;
      osc.connect(g);
      g.connect(c.destination);
      osc.start();
      osc.stop(c.currentTime + 0.8);
    } catch (e) {}
  }

  // ------------------------------------------------------------------ 启动
  hookContext();
  hookDecode();
  setTimeout(hookDecode, 2000);      // 万一 AudioContext 在 2 秒后才创建

  window.DT2Audio = {
    state: function () { var c = allContexts()[0]; return c ? c.state : 'none'; },
    nativeAac: function () { return nativeAac; },
    stats: function () {
      return { calls: stat.calls, nativeFail: stat.nativeFail, decoded: stat.decoded,
               cacheHits: stat.cacheHits, failed: stat.failed,
               starts: stat.starts, stops: stat.stops, sfx: stat.sfx, music: stat.music,
               clickSounds: stat.clickSounds, internal: stat.internal, lastSoundAt: lastSoundAt };
    },
    resume: function () { resume('manual'); },
    beep: beep,
    // 每个音源开始播放时回调（暂停检测用，事件驱动，无需轮询）
    onSourceStart: function (fn) { if (typeof fn === 'function') startHooks.push(fn); },
    recent: function () { try { return recent.slice(); } catch (e) { return []; } },
    // 我们发起了点击：接下来 ms 内起播的声音都算点击音
    markClick: function () { /* 时间窗识别已关闭 */ },
  };
})();
