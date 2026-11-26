// Free gold for the offline build.
//
// The store pages are backed by the Madfinger payment service, which does not exist here,
// so both "+" buttons next to the money/gold counters only lead to empty store screens.
// Instead of adding a button of our own, clicks on those "+" buttons are caught in the
// top-right HUD strip: the click is swallowed (no store page opens) and gold is credited
// straight to the local profile.
//
// The strip is expressed in fractions of the canvas height so it follows the HUD at any
// resolution: the currency buttons sit roughly 0.30H .. 0.10H from the right edge and above
// 0.075H. The store pages' own "back" button sits further right (about 0.08H) and keeps
// working.
(function () {
  'use strict';

  var AMOUNT = 10000;

  function canvasSize() {
    var c = document.getElementById('canvas');
    return { w: c.clientWidth || window.innerWidth, h: c.clientHeight || window.innerHeight };
  }

  function inGoldStrip(x, y) {
    var s = canvasSize();
    if (!s.h) return false;
    return y <= s.h * 0.075 && x >= s.w - s.h * 0.30 && x <= s.w - s.h * 0.095;
  }

  function toast(text) {
    if (window.DT2Toast) window.DT2Toast(text);
  }

  // Unity fires OnApplicationFocus on these events; the client re-synchronises the profile
  // when it thinks the app came back to the foreground.
  function pokeSync() {
    try {
      window.dispatchEvent(new Event('blur'));
      setTimeout(function () {
        window.dispatchEvent(new Event('focus'));
        document.dispatchEvent(new Event('visibilitychange'));
      }, 120);
    } catch (e) {}
  }

  function grant(ev) {
    var s = canvasSize();
    var dbg = { k: 'gold', x: ev && ev.clientX, y: ev && ev.clientY, w: s.w, h: s.h, api: !!window.DT2Cheat };
    if (!window.DT2Cheat) {
      dbg.ret = 'no-api';
      report(dbg);
      return false;
    }
    var total = window.DT2Cheat.gold(AMOUNT);
    dbg.ret = total;
    report(dbg);
    if (total === null || total === undefined) return false;
    if (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    }
    toast('+' + AMOUNT.toLocaleString() + ' 金币（共 ' + total.toLocaleString() + '）');
    pokeSync();
    return true;
  }

  function report(o) {
    try { fetch('/__probe?m=' + encodeURIComponent(JSON.stringify(o)), { keepalive: true }).catch(function () {}); } catch (e) {}
  }

  function isCanvas(e) {
    return e.target === document.getElementById('canvas');
  }

  // Capture phase on window, so the click never reaches the canvas / Unity.
  window.addEventListener('mousedown', function (e) {
    if (document.pointerLockElement) return;   // in a mission: no HUD to intercept
    if (!isCanvas(e) || e.button !== 0) return;
    if (!inGoldStrip(e.clientX, e.clientY)) {
      report({ k: 'gold-miss', x: e.clientX, y: e.clientY, tgt: e.target && e.target.id });
      return;
    }
    grant(e);
  }, true);

  window.addEventListener('click', function (e) {
    if (document.pointerLockElement) return;
    if (!isCanvas(e) || !inGoldStrip(e.clientX, e.clientY)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }, true);
})();
