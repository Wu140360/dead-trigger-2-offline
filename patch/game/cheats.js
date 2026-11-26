// Free gold for the offline build.
//
// The store pages are backed by the Madfinger payment service, which does not exist here,
// so both "+" buttons next to the money/gold counters only lead to empty store screens.
// Instead of adding a button of our own, clicks on those "+" buttons are caught: the click
// is swallowed (no store page opens) and gold is credited straight to the local profile.
//
// The hit boxes are tight on purpose. They are measured on the stock HUD and expressed as
// fractions of the canvas height, because the game's UI scales with height:
//   gold  "+" centre ≈ 0.125 H from the right edge
//   money "+" centre ≈ 0.266 H from the right edge
//   both            y 0.012 H .. 0.056 H
// Anything wider steals clicks from the rest of the top bar.
//
// Interception only happens in the hideout: the offline server knows when a mission is
// running (missionStart / missionEnd) and the pointer-lock check covers the remaining
// cases.
(function () {
  'use strict';

  var AMOUNT = 10000;
  var BOX = { halfW: 0.0175, y1: 0.012, y2: 0.056 };
  var CENTERS = [0.1255, 0.266];   // distance from the right edge, in canvas heights

  function canvasSize() {
    var c = document.getElementById('canvas');
    return { w: c.clientWidth || window.innerWidth, h: c.clientHeight || window.innerHeight };
  }

  function onGoldButton(x, y) {
    var s = canvasSize();
    if (!s.h) return false;
    if (y < s.h * BOX.y1 || y > s.h * BOX.y2) return false;
    for (var i = 0; i < CENTERS.length; i++) {
      var cx = s.w - s.h * CENTERS[i];
      if (x >= cx - s.h * BOX.halfW && x <= cx + s.h * BOX.halfW) return true;
    }
    return false;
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
    if (!window.DT2Cheat) return false;
    var total = window.DT2Cheat.gold(AMOUNT);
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

  // Hideout only: the pointer is locked during missions, and the offline server tracks
  // missionStart / missionEnd for the cases where locking failed.
  function active() {
    if (document.pointerLockElement) return false;
    var api = window.DT2Cheat;
    if (!api) return false;
    if (typeof api.inMission === 'function' && api.inMission()) return false;
    return true;
  }

  function isCanvas(e) {
    return e.target === document.getElementById('canvas');
  }

  // Capture phase on window, so the click never reaches the canvas / Unity.
  window.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || !isCanvas(e) || !active()) return;
    if (!onGoldButton(e.clientX, e.clientY)) return;
    grant(e);
  }, true);

  window.addEventListener('click', function (e) {
    if (!isCanvas(e) || !active()) return;
    if (!onGoldButton(e.clientX, e.clientY)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }, true);
})();
