// 操作相关设置：操控方式（自动/键鼠/触屏）、摇杆样式、按键位置自定义。
// 实际的触摸手势与输入合成在 touch.js，这里只做设置项。
(function () {
  'use strict';

  var INPUT = [['auto', '自动'], ['mouse', '键鼠'], ['touch', '触屏']];
  var STICK = [['float', '浮动'], ['fixed', '固定']];

  function api() { return window.DT2Input || null; }

  function register() {
    if (!window.DT2UI) return;

    var custom = { on: false };

    window.DT2UI.section({
      id: 'input',
      title: '操作',
      items: [
        { id: 'inputMode', type: 'segmented', title: '操控方式', options: INPUT,
          value: function () {
            var a = api();
            if (!a) return 'mouse';
            var v = localStorage.getItem('dt2_input') || 'auto';
            return v;
          },
          onSelect: function (v) { if (api()) api().set(v); },
          note: '触屏模式会关闭浏览器手势' },

        { id: 'stickStyle', type: 'segmented', title: '摇杆样式', options: STICK,
          value: function () {
            var a = api();
            return a && a.stick ? a.stick() : 'float';
          },
          onSelect: function (v) {
            var a = api();
            if (a && a.setStick) a.setStick(v);
            if (window.DT2UI) window.DT2UI.toast('摇杆：' + (v === 'fixed' ? '固定' : '浮动'));
          },
          note: '固定：常驻左下角；浮动：按在哪里圆心在哪里' },

        { id: 'customBtn', type: 'button', text: '自定义按键位置',
          onClick: function (btn) {
            var a = api();
            if (!a || !a.customize) { window.DT2UI.toast('当前不是触屏模式'); return; }
            custom.on = !custom.on;
            a.customize(custom.on);
            btn.textContent = custom.on ? '完成（退出编辑）' : '自定义按键位置';
            if (custom.on) window.DT2UI.close();
          },
          note: '进入后可拖动开火/瞄准/换弹按钮' },
      ],
    });
  }

  function boot() {
    if (window.DT2UI) register();
    else setTimeout(boot, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
