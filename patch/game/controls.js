// 「操作」页：按游戏 GuiOptions 的设置项组织
//   E_ControlScheme   Floating / Fixed   → 摇杆样式
//   DeadZone                              → 摇杆死区
//   leftArea/rightArea                    → 左右分界
//   leftHandAiming                        → 左手模式
//   invertYAxis                           → Y 轴反转
//   internalSensitivity                   → 视角灵敏度
(function () {
  'use strict';

  var INPUT = [['auto', '自动'], ['mouse', '键鼠'], ['touch', '触屏']];
  var STICK = [['float', '浮动'], ['fixed', '固定']];

  function api() { return window.DT2Input || null; }
  function i() { var a = api(); return a || {}; }
  function ui() { return window.DT2UI || null; }

  function register() {
    if (!ui()) return;

    var editing = false;

    ui().section({
      id: 'input',
      title: '操作',
      items: [
        { id: 'mode', type: 'segmented', title: '操控方式', options: INPUT,
          value: function () { return localStorage.getItem('dt2_input') || 'auto'; },
          onSelect: function (v) { if (i().set) i().set(v); },
          note: '切换后页面会重新加载' },

        { id: 'scheme', type: 'segmented', title: '摇杆样式', options: STICK,
          value: function () { return i().scheme ? i().scheme() : 'float'; },
          onSelect: function (v) { if (i().setScheme) i().setScheme(v); },
          note: '浮动：按在哪里圆心在哪里 / 固定：左下常驻' },

        { id: 'deadzone', type: 'range', title: '摇杆死区', min: 0, max: 50, step: 1, unit: '%',
          value: function () { return Math.round((i().deadzone ? i().deadzone() : 0.15) * 100); },
          onInput: function (v) { if (i().setDeadzone) i().setDeadzone(v / 100); } },

        { id: 'split', type: 'range', title: '左右分界', min: 25, max: 70, step: 1, unit: '%',
          value: function () { return Math.round((i().split ? i().split() : 0.45) * 100); },
          onInput: function (v) { if (i().setSplit) i().setSplit(v / 100); },
          note: '左区=移动，右区=视角' },

        { id: 'leftHand', type: 'toggle', text: '左手模式',
          value: function () { return !!(i().leftHand && i().leftHand()); },
          onToggle: function (on) { if (i().setLeftHand) i().setLeftHand(on); },
          note: '左右区互换' },

        { id: 'invertY', type: 'toggle', text: 'Y 轴反转',
          value: function () { return !!(i().invertY && i().invertY()); },
          onToggle: function (on) { if (i().setInvertY) i().setInvertY(on); } },

        { id: 'sens', type: 'range', title: '视角灵敏度', min: 0.2, max: 3, step: 0.05, unit: '×',
          value: function () { return (i().sens ? i().sens() : 1.25).toFixed(2); },
          onInput: function (v) { if (i().setSens) i().setSens(v); },
          note: '只影响触屏拖动视角' },

        { id: 'custom', type: 'button', text: '自定义按键',
          onClick: function (btn) {
            if (!i().customize) { ui().toast('当前不是触屏模式'); return; }
            editing = !editing;
            i().customize(editing);
            btn.textContent = editing ? '完成（退出编辑）' : '自定义按键';
            if (editing) ui().close();
          },
          note: '拖动按钮改位置，拖右下角把手改大小' },

        { id: 'reset', type: 'button', text: '恢复默认布局',
          onClick: function () {
            if (i().resetLayout) i().resetLayout();
            ui().toast('按键布局已恢复默认');
          } },
      ],
    });
  }

  function boot() {
    if (ui()) register();
    else setTimeout(boot, 100);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
