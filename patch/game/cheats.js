// Free gold for the offline build.
//
// The gold "+" opens a store page backed by the Madfinger payment service, which does not
// exist here, so it only leads to an empty payment screen. The button itself is a Unity UI
// element compiled into the game, so its C# handler cannot be replaced from the page; the
// closest equivalent is to intercept the click on that exact button: the event never
// reaches Unity (no payment page opens) and the gold is credited to the local profile, so
// the button behaves like an "add gold" button.
//
// Only the gold "+" is intercepted - the money "+" keeps opening the gold store.
//
// The hit box is tight on purpose. It is measured on the stock HUD and expressed as
// fractions of the canvas height, because the game's UI scales with height:
//   gold "+" centre ≈ 0.1255 H from the right edge, y 0.010 H .. 0.056 H
// Anything wider steals clicks from the rest of the top bar.
//
// Interception only happens in the hideout: the offline server knows when a mission is
// running (missionStart / missionEnd) and the pointer-lock check covers the remaining
// cases.
(function () {
  'use strict';

  var AMOUNT = 10000;
  var BOX = { center: 0.1188, halfW: 0.022, y1: 0.008, y2: 0.052 };

  function canvasSize() {
    var c = document.getElementById('canvas');
    return { w: c.clientWidth || window.innerWidth, h: c.clientHeight || window.innerHeight };
  }

  function onGoldButton(x, y) {
    var s = canvasSize();
    if (!s.h) return false;
    if (y < s.h * BOX.y1 || y > s.h * BOX.y2) return false;
    var cx = s.w - s.h * BOX.center;
    return x >= cx - s.h * BOX.halfW && x <= cx + s.h * BOX.halfW;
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

  function addGold() {
    if (!window.DT2Cheat) return false;
    var total = window.DT2Cheat.gold(AMOUNT);
    if (total === null || total === undefined) return false;
    toast('+' + AMOUNT.toLocaleString() + ' 金币（共 ' + total.toLocaleString() + '）');
    pokeSync();
    return true;
  }

  function grant(ev) {
    if (!addGold()) return false;
    ev.preventDefault();
    ev.stopPropagation();
    if (ev.stopImmediatePropagation) ev.stopImmediatePropagation();
    return true;
  }

  // Used by the floating settings panel.
  window.DT2Gold = { add: addGold };

  // Hideout only: the pointer is locked during missions, and the offline server tracks
  // missionStart / missionEnd for the cases where locking failed. The flag is cleared by
  // every hideout-only command, so it cannot stay stuck after leaving a mission early.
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

  // ?golddebug: report the click position and whether it hit, to calibrate the hit box.
  var DEBUG = /[?&]golddebug\b/.test(location.search);
  function debugInfo(e) {
    var s = canvasSize();
    var hit = onGoldButton(e.clientX, e.clientY);
    toast('点击 ' + Math.round(e.clientX) + ',' + Math.round(e.clientY) +
      ' / 画布 ' + s.w + '×' + s.h + (hit ? ' 命中' : ' 未命中'));
    try {
      fetch('/__probe?m=' + encodeURIComponent(JSON.stringify({
        k: 'gold', x: e.clientX, y: e.clientY, w: s.w, h: s.h, hit: hit,
        mission: window.DT2Cheat ? window.DT2Cheat.inMission() : null
      })), { keepalive: true }).catch(function () {});
    } catch (err) {}
  }

  // Capture phase on window, so the click never reaches the canvas / Unity.
  window.addEventListener('mousedown', function (e) {
    if (DEBUG && isCanvas(e) && e.clientY < window.innerHeight * 0.12) {
      debugInfo(e);
      if (onGoldButton(e.clientX, e.clientY)) grant(e);
      return;
    }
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
