// Gold helper for the offline build.
//
// The store pages behind the "+" buttons are backed by the Madfinger payment service, which
// does not exist here, so they stay empty. The floating settings panel (display.js) offers a
// "＋ 10,000 金币" action that credits gold straight to the local profile; this file owns
// that action so the panel stays free of server details.
(function () {
  'use strict';

  var AMOUNT = 10000;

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
    if (total === null || total === undefined) {
      toast('还没有进入游戏存档');
      return false;
    }
    toast('+' + AMOUNT.toLocaleString() + ' 金币（共 ' + total.toLocaleString() + '）');
    pokeSync();
    return true;
  }

  window.DT2Gold = { add: addGold };
})();
