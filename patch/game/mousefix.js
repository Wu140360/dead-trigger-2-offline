// Mouse-look fixes for the Dead Trigger 2 WebGL build.
//
// 1. Raw pointer-lock movement.
//    By default Chrome runs pointer-lock movement through the OS mouse acceleration
//    curve. On many mice - especially high polling-rate ones - that produces occasional
//    oversized movementX/Y deltas, which the game turns into a sudden camera jump:
//    the classic "the view snaps while I keep moving the mouse" bug (crbug.com/1174298).
//    Asking for unadjusted movement makes Chrome report the raw device deltas instead.
//    Browsers that cannot do that fall back to the normal request.
//
// 2. Spike guard.
//    A single mouse event cannot physically carry hundreds of pixels of movement, so
//    anything above the limit is a browser artefact. Drop that event's motion instead
//    of letting the camera jump. This only matters if (1) is unavailable.
(function () {
  'use strict';

  var MAX_STEP = 600;          // per event, in CSS pixels
  var unadjustedOk = true;
  var stats = window.DT2MouseFix = { requests: 0, raw: 0, fallback: 0, dropped: 0 };

  function plainRequest(el) {
    var native = HTMLCanvasElement.prototype.__requestPointerLock;
    if (!native) return null;
    try {
      return native.call(el);
    } catch (e) {
      return null;
    }
  }

  // ---- 1. requestPointerLock({unadjustedMovement: true}) with fallback ----
  var nativeRequest = HTMLCanvasElement.prototype.requestPointerLock;
  if (nativeRequest) {
    HTMLCanvasElement.prototype.__requestPointerLock = nativeRequest;
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      var el = this;
      stats.requests++;
      if (!unadjustedOk) {
        stats.fallback++;
        return plainRequest(el);
      }
      var result;
      try {
        result = nativeRequest.call(el, { unadjustedMovement: true });
        stats.raw++;
      } catch (e) {
        unadjustedOk = false;
        stats.fallback++;
        return plainRequest(el);
      }
      if (result && typeof result.then === 'function') {
        // Chrome resolves once the lock is active and rejects when it is refused.
        result.catch(function (err) {
          // NotSupportedError: no raw movement on this platform, stop asking.
          // Anything else (no user gesture, document not focused, ...) is transient:
          // retry once without the option and keep raw movement for the next request.
          if (err && err.name === 'NotSupportedError') unadjustedOk = false;
          stats.fallback++;
          var retry = plainRequest(el);
          if (retry && typeof retry.catch === 'function') retry.catch(function () {});
        });
      }
      return result;
    };
  }

  // ---- 2. Drop impossible per-event movement ----
  window.addEventListener('mousemove', function (e) {
    if (!document.pointerLockElement) return;
    var dx = e.movementX, dy = e.movementY;
    if (Math.abs(dx) <= MAX_STEP && Math.abs(dy) <= MAX_STEP) return;
    stats.dropped++;
    try {
      Object.defineProperty(e, 'movementX', { value: 0, configurable: true });
      Object.defineProperty(e, 'movementY', { value: 0, configurable: true });
    } catch (ignore) {}
  }, true);

  // ---- 3. Keep the right button for aiming ----
  // Aiming is a right-button drag. Without this the browser shows the context menu, starts
  // a text/selection drag or lets a mouse-gesture add-on react to the right button.
  function stop(e) {
    // Never swallow the event itself: Unity still needs the right-button press/release for
    // aiming. Only the browser's default action is suppressed.
    if (e.type === 'mousedown' || e.type === 'mouseup') {
      if (e.button === 2 || e.button === 1) e.preventDefault();
      return;
    }
    e.preventDefault();
  }
  ['contextmenu', 'auxclick', 'dragstart', 'selectstart', 'gesturestart'].forEach(function (type) {
    window.addEventListener(type, stop, true);
  });
})();

