// Lazy data loader for the offline build.
// Replaces Unity's single preloaded data package: every data file is registered in the
// Emscripten file system up front, and its bytes are fetched from the local server the first
// time the engine reads it (synchronous request, so the engine never sees a pending read).
(function () {
  'use strict';

  var RealXHR = window.__RealXMLHttpRequest || window.XMLHttpRequest;

  function fetchSync(url) {
    // 画质：Unity 只在启动时读一次 globalgamemanagers，换档就是换这个文件
    if (window.__dt2QualityUrl) { try { url = window.__dt2QualityUrl(url); } catch (e) {} }
    var x = new RealXHR();
    x.open('GET', url, false);
    x.overrideMimeType('text/plain; charset=x-user-defined');
    x.send(null);
    if (!(x.status >= 200 && x.status < 300)) throw new Error('HTTP ' + x.status + ' for ' + url);
    var s = x.responseText, n = s.length, out = new Uint8Array(n);
    for (var i = 0; i < n; i++) out[i] = s.charCodeAt(i) & 0xff;
    return out;
  }

  function mkdirs(path) {
    var parts = path.split('/').filter(Boolean), cur = '/';
    parts.forEach(function (p) {
      var next = cur + (cur === '/' ? '' : '/') + p;
      try { FS.mkdir(next); } catch (e) {}
      cur = next;
    });
  }

  function createLazy(dir, name, url, size) {
    var node = FS.createFile(dir, name, {}, true, false);
    node.contents = null;
    Object.defineProperty(node, 'usedBytes', { get: function () { return this.contents ? this.contents.length : size; } });
    function load() {
      if (!node.contents) {
        if (window.__lazyLog) console.log('[lazydata] load ' + url + ' ' + size);
        try { node.contents = fetchSync(url); } catch (e) { console.error('[lazydata]', e.message); throw new FS.ErrnoError(ERRNO_CODES.EIO); }
      }
    }
    node.__lazyUrl = url;
    var ops = {};
    Object.keys(node.stream_ops).forEach(function (key) {
      var fn = node.stream_ops[key];
      ops[key] = function () { load(); return fn.apply(null, arguments); };
    });
    ops.read = function (stream, buffer, offset, length, position) {
      load();
      var c = node.contents;
      if (position >= c.length) return 0;
      var n = Math.min(c.length - position, length);
      buffer.set(c.subarray(position, position + n), offset);
      return n;
    };
    node.stream_ops = ops;
  }


  // Debug: when the engine aborts on a missing method, report which method it was.
  window.addEventListener('error', function (ev) {
    if (!/abort\(/.test(String(ev.message)) || typeof HEAP32 === 'undefined') return;
    var mi = HEAP32[0];
    if (!mi) return;
    try {
      var name = Pointer_stringify(HEAP32[(mi + 8) >> 2]);
      var klass = HEAP32[(mi + 12) >> 2];
      var cname = Pointer_stringify(HEAP32[(klass + 8) >> 2]), ns = Pointer_stringify(HEAP32[(klass + 12) >> 2]);
      console.error('[debug] missing method: ' + (ns ? ns + '.' : '') + cname + '::' + name);
    } catch (e) { console.error('[debug] could not decode method info', e); }
  });

  Module.preRun = Module.preRun || [];
  Module.preRun.push(function () {
    if (window.__lazyLog && !FS.__openLog) {
      FS.__openLog = true;
      var realOpen = FS.open, realStat = FS.stat;
      FS.open = function (path) { console.log('[fs] open ' + path); return realOpen.apply(FS, arguments); };
      FS.stat = function (path) { console.log('[fs] stat ' + path); return realStat.apply(FS, arguments); };
    }
    Module.addRunDependency('dt2data');
    fetch(Module.dataIndexUrl).then(function (r) { return r.json(); }).then(function (index) {
      var preload = [];
      index.files.forEach(function (f) {
        var path = f[0], size = f[1], eager = f[2];
        var slash = path.lastIndexOf('/');
        var dir = slash > 0 ? path.slice(0, slash) : '/';
        var name = path.slice(slash + 1);
        mkdirs(dir);
        var url = index.base + path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
        if (eager) {
          preload.push(fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) {
            FS.createDataFile(dir, name, new Uint8Array(b), true, false, true);
          }));
        } else {
          createLazy(dir, name, url, size);
        }
      });
      return Promise.all(preload);
    }).then(function () {
      Module.removeRunDependency('dt2data');
    }).catch(function (e) {
      console.error('[lazydata] failed to set up data files', e);
    });
  });
})();
