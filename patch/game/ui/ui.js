// 设置面板外壳 + 标准设置接口。
//
// 其它模块不直接操作 DOM，只注册「页签」和「设置项」，面板负责渲染与交互：
//
//   DT2UI.section({
//     id: 'video',                 // 唯一标识
//     title: '画面',                // 页签文字
//     items: [
//       { id: 'quality', type: 'segmented', title: '画质',
//         options: [['0','流畅'], ['2','均衡']],
//         value: function () { return '0'; },
//         onSelect: function (v) { ... },
//         note: '重开页面后生效' },
//       { id: 'msaa', type: 'toggle', title: '抗锯齿',
//         value: function () { return false; },
//         onToggle: function (on) { ... } },
//       { id: 'fs', type: 'button', title: '全屏', onClick: function () { ... } },
//     ]
//   });
//
// 设置项类型：segmented（分段按钮）/ toggle（开关按钮）/ button（普通按钮）/ note（说明文字）
(function () {
  'use strict';

  var sections = [];
  var byId = {};
  var current = null;

  // ---------------------------------------------------------------- 战斗状态
  var inMission = false, lastPoll = 0, POLL_MS = 800;

  // net.js 在 missionStart/missionEnd 时立刻广播，这里直接切状态（轮询只做兜底校正）
  function onMissionEvent(e) {
    var v = !!(e && e.detail && e.detail.in);
    if (v === inMission) return;
    inMission = v;
    syncVisibility();
    if (window.DT2Input && window.DT2Input.onMissionChange) window.DT2Input.onMissionChange(inMission);
  }

  function pollState() {
    var now = Date.now();
    if (now - lastPoll < POLL_MS) return;
    lastPoll = now;
    var token = '';
    try { token = localStorage.getItem('dt2_token') || ''; } catch (e) {}
    if (!token) return;
    fetch('/api/game/state', { headers: { 'X-DT2-Token': token } })
      .then(function (r) { return r.json(); })
      .then(function (s) {
        var was = inMission;
        inMission = !!s.inMission;
        if (was !== inMission) {
          syncVisibility();
          if (window.DT2Input && window.DT2Input.onMissionChange) window.DT2Input.onMissionChange(inMission);
        }
      })
      .catch(function () {});
  }

  // ---------------------------------------------------------------- 样式
  var CSS = [
    // ── 悬浮球：黄铜圈 + 内凹，按住有反馈
    '#dt2-fab{position:fixed;z-index:42;width:46px;height:46px;border-radius:50%;',
    'background:radial-gradient(circle at 34% 28%,#3a3527,#12130f 72%);',
    'border:1px solid rgba(216,180,90,.55);color:#e8cf92;font:19px/44px "Microsoft YaHei",sans-serif;',
    'text-align:center;cursor:grab;user-select:none;touch-action:none;',
    'box-shadow:0 4px 16px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);',
    'opacity:.8;transition:opacity .15s,transform .15s}',
    '#dt2-fab:hover{opacity:1}',
    '#dt2-fab:active{transform:scale(.94)}',
    '#dt2-fab.dragging{cursor:grabbing;opacity:1}',

    // ── 面板：炭黑 + 黄铜，仪表盘密度
    '#dt2-panel{position:fixed;z-index:41;width:min(360px,40vw);min-width:320px;max-height:86vh;overflow-y:auto;',
    'padding:0 0 16px;display:none;',
    'background:linear-gradient(180deg,#15181a 0%,#0e1011 100%);',
    'border:1px solid rgba(216,180,90,.35);border-radius:3px;color:#e9e6df;',
    'font:15px/1.5 "Microsoft YaHei",system-ui,sans-serif;',
    'box-shadow:0 12px 40px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.05)}',
    '#dt2-panel::-webkit-scrollbar{width:6px}',
    '#dt2-panel::-webkit-scrollbar-thumb{background:rgba(216,180,90,.3);border-radius:3px}',

    // 头部
    '#dt2-panel .hd{position:relative;display:flex;align-items:center;height:52px;padding:0 44px 0 16px;',
    'border-bottom:1px solid rgba(216,180,90,.18)}',
    '#dt2-panel .hd b{font-size:17px;font-weight:600;letter-spacing:3px;color:#efe7d2}',
    '#dt2-panel .hd b::before{content:"";display:inline-block;width:3px;height:15px;margin-right:9px;',
    'vertical-align:-2px;background:#d8b45a}',
    '#dt2-panel .hd .x{position:absolute;right:8px;top:10px;width:32px;height:32px;border:0;background:none;',
    'color:#98a0a6;font-size:22px;line-height:1;cursor:pointer}',
    '#dt2-panel .hd .x:active{color:#d8b45a}',

    // 页签：底部滑槽 + 金色下划线
    '#dt2-panel .tabs{display:flex;padding:0 8px;border-bottom:1px solid rgba(255,255,255,.07);position:sticky;top:0;',
    'background:#15181a;z-index:2}',
    '#dt2-panel .tabs button{flex:1;padding:12px 0 11px;border:0;border-bottom:2px solid transparent;',
    'background:none;color:#98a0a6;font:15px inherit;cursor:pointer;transition:color .15s,border-color .15s}',
    '#dt2-panel .tabs button.on{color:#f0d79a;border-bottom-color:#d8b45a;font-weight:600}',

    // 分组标题
    '#dt2-panel h4{margin:22px 16px 10px;font-size:12px;font-weight:600;color:#d8b45a;',
    'letter-spacing:2px;text-transform:none}',
    '#dt2-panel h4::after{content:"";display:block;height:1px;margin-top:8px;background:rgba(216,180,90,.14)}',
    '#dt2-panel [data-pane] > h4:first-child{margin-top:16px}',

    '#dt2-panel .row{display:flex;flex-wrap:wrap;gap:8px;padding:0 16px;margin-bottom:12px}',
    '#dt2-panel button.opt{flex:1 0 auto;min-height:42px;min-width:64px;padding:10px 12px;border-radius:3px;',
    'cursor:pointer;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.035);',
    'color:#dcd8cd;font:15px/1.2 inherit;transition:background .15s,border-color .15s,color .15s}',
    '#dt2-panel button.opt:active{background:rgba(216,180,90,.22)}',
    '#dt2-panel button.opt.on{background:#d8b45a;border-color:#efd694;color:#161207;font-weight:600}',

    // 开关：药丸
    '#dt2-panel button.sw{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:1}',
    '#dt2-panel button.sw i{position:relative;flex:0 0 auto;width:42px;height:24px;border-radius:12px;',
    'background:rgba(255,255,255,.12);transition:background .18s}',
    '#dt2-panel button.sw i::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;',
    'border-radius:50%;background:#8a8f93;transition:transform .18s,background .18s}',
    '#dt2-panel button.sw.on i{background:rgba(216,180,90,.85)}',
    '#dt2-panel button.sw.on i::after{transform:translateX(18px);background:#1a1608}',

    '#dt2-panel .note{color:#98a0a6;font-size:13px;margin:0 16px 12px;white-space:pre-line;line-height:1.6}',

    // 滑块
    '#dt2-panel .range-row{align-items:center;gap:10px;flex-wrap:nowrap;margin-bottom:14px}',
    '#dt2-panel .range-row input[type=range]{flex:1;min-width:0;height:26px;touch-action:none;accent-color:#d8b45a}',
    '#dt2-panel .range-row input[type=number]{width:62px;padding:7px 6px;border-radius:3px;text-align:right;',
    'font-variant-numeric:tabular-nums;border:1px solid rgba(255,255,255,.16);',
    'background:rgba(0,0,0,.3);color:#efe7d2;font:14px inherit}',
    '#dt2-panel .range-row .unit{color:#98a0a6;font-size:13px;min-width:12px}',

    // 底部主操作
    '#dt2-panel button.act{width:calc(100% - 32px);margin:4px 16px 0;min-height:44px;border-radius:3px;',
    'cursor:pointer;border:1px solid rgba(216,180,90,.45);background:rgba(216,180,90,.10);',
    'color:#f0d79a;font:15px inherit;letter-spacing:1px}',
    '#dt2-panel button.act:active{background:rgba(216,180,90,.24)}',

    '#dt2-toast{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:60;',
    'padding:11px 22px;border-radius:3px;background:rgba(10,11,12,.92);color:#f2e2b8;',
    'border:1px solid rgba(216,180,90,.45);font:15px/1.2 "Microsoft YaHei",sans-serif;',
    'opacity:0;transition:opacity .18s;pointer-events:none}',
  ].join('');

  var style, fab, panel, toast, toastTimer = null, cfg = { x: null, y: null };

  function windowSize() {
    return {
      w: window.innerWidth || document.documentElement.clientWidth || 960,
      h: window.innerHeight || document.documentElement.clientHeight || 540,
    };
  }

  // ---------------------------------------------------------------- 渲染
  function render() {
    var tabs = sections.map(function (s) {
      return '<button data-tab="' + s.id + '"' + (s.id === current ? ' class="on"' : '') + '>' + s.title + '</button>';
    }).join('');
    var panes = sections.map(function (s) {
      var body = s.items.map(function (it) { return renderItem(it); }).join('');
      return '<div data-pane="' + s.id + '"' + (s.id === current ? '' : ' style="display:none"') + '>' + body + '</div>';
    }).join('');
    panel.innerHTML = '<div class="hd"><b>设定</b><button class="x" aria-label="关闭">×</button></div>' +
      '<div class="tabs">' + tabs + '</div>' + panes;
    panel.querySelector('.hd .x').onclick = function () { closePanel(); };

    panel.querySelectorAll('.tabs button').forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        current = b.dataset.tab;
        render();
        positionPanel();
      };
    });
    s_bindItems();
  }

  function renderItem(it) {
    if (it.type === 'note') {
      var txt = typeof it.text === 'function' ? it.text() : (it.text || it.title);
      return '<div class="note"' + (it.domId ? ' id="' + it.domId + '"' : '') + '>' + txt + '</div>';
    }
    var head = it.title ? '<h4>' + it.title + '</h4>' : '';
    if (it.type === 'segmented') {
      var cur = it.value();
      var btns = it.options.map(function (o) {
        return '<button class="opt' + (String(o[0]) === String(cur) ? ' on' : '') + '" data-item="' + it.id +
          '" data-value="' + o[0] + '">' + o[1] + '</button>';
      }).join('');
      return head + '<div class="row">' + btns + '</div>' + (it.note ? '<div class="note">' + it.note + '</div>' : '');
    }
    if (it.type === 'toggle') {
      var on = !!it.value();
      return head + '<div class="row"><button class="opt sw' + (on ? ' on' : '') + '" data-item="' + it.id +
        '" data-toggle="1"><span>' + (it.text || it.title || '') + '</span><i></i></button></div>' +
        (it.note ? '<div class="note">' + it.note + '</div>' : '');
    }
    if (it.type === 'range') {
      var v = it.value();
      var unit = it.unit || '';
      return head +
        '<div class="row range-row">' +
          '<input type="range" data-range="' + it.id + '" min="' + it.min + '" max="' + it.max +
          '" step="' + (it.step || 0.05) + '" value="' + v + '">' +
          '<input type="number" data-num="' + it.id + '" min="' + it.min + '" max="' + it.max +
          '" step="' + (it.step || 0.05) + '" value="' + v + '"><span class="unit">' + unit + '</span>' +
        '</div>' + (it.note ? '<div class="note">' + it.note + '</div>' : '');
    }
    if (it.type === 'button') {
      return '<div class="row" style="margin-top:2px"><button class="opt" data-item="' + it.id + '" data-action="1">' +
        (it.text || it.title) + '</button></div>' + (it.note ? '<div class="note">' + it.note + '</div>' : '');
    }
    return '';
  }

  function findItem(id) {
    for (var i = 0; i < sections.length; i++) {
      for (var j = 0; j < sections[i].items.length; j++) {
        if (sections[i].items[j].id === id) return sections[i].items[j];
      }
    }
    return null;
  }

  function s_bindItems() {
    panel.querySelectorAll('[data-range]').forEach(function (slider) {
      var it = findItem(slider.dataset.range);
      if (!it) return;
      var num = panel.querySelector('[data-num="' + it.id + '"]');
      function apply(v) {
        v = Math.min(it.max, Math.max(it.min, parseFloat(v)));
        if (!isFinite(v)) return;
        if (it.onInput) it.onInput(v);
        if (num) num.value = v;
        slider.value = v;
      }
      slider.oninput = function () { apply(slider.value); };
      if (num) num.onchange = function () { apply(num.value); };
    });
    panel.querySelectorAll('[data-item]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var it = findItem(btn.dataset.item);
        if (!it) return;
        if (btn.dataset.toggle) { if (it.onToggle) it.onToggle(!it.value()); }
        else if (btn.dataset.action) { if (it.onClick) it.onClick(btn); }
        else if (btn.dataset.value !== undefined) { if (it.onSelect) it.onSelect(btn.dataset.value); }
        // 让调用方有机会刷新按钮状态
        if (it.refresh !== false) {
          var keep = panel.scrollTop;
          render();
          panel.scrollTop = keep;
        }
      };
    });
  }

  // ---------------------------------------------------------------- 面板
  function positionPanel() {
    if (!panel || panel.style.display !== 'block') return;
    var r = fab.getBoundingClientRect();
    var w = windowSize();
    var pw = panel.offsetWidth || 264, ph = panel.offsetHeight || 300;
    var x = r.left - pw - 10;
    if (x < 8) x = Math.min(w.w - pw - 8, r.right + 10);
    var y = Math.max(8, Math.min(w.h - ph - 8, r.top + r.height / 2 - ph / 2));
    panel.style.left = x + 'px';
    panel.style.top = y + 'px';
  }

  function openPanel() {
    if (inMission) return;
    panel.style.display = 'block';
    render();
    positionPanel();
  }
  function closePanel() { panel.style.display = 'none'; }
  function togglePanel() { if (panel.style.display === 'block') closePanel(); else openPanel(); }

  function syncVisibility() {
    var hide = inMission;
    fab.style.display = hide ? 'none' : 'block';
    if (hide) panel.style.display = 'none';
  }

  function toastShow(text) {
    if (!text) return;
    toast.textContent = text;
    toast.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.style.opacity = '0'; }, 1800);
  }

  // ---------------------------------------------------------------- 拖动
  function place(x, y) {
    var w = windowSize();
    x = Math.max(2, Math.min(w.w - 46, x));
    y = Math.max(2, Math.min(w.h - 46, y));
    fab.style.left = x + 'px';
    fab.style.top = y + 'px';
    fab.style.right = 'auto';
    fab.style.bottom = 'auto';
    cfg.x = x; cfg.y = y;
    try { localStorage.setItem('dt2_fab', JSON.stringify({ x: x, y: y })); } catch (e) {}
    positionPanel();
  }

  var drag = null;
  function startDrag(cx, cy) {
    var r = fab.getBoundingClientRect();
    drag = { ox: cx - r.left, oy: cy - r.top };
    window.__dt2Drag = true;
    fab.classList.add('dragging');
  }
  function moveDrag(cx, cy) {
    if (!drag) return;
    place(cx - drag.ox, cy - drag.oy);
  }
  function endDrag() {
    if (!drag) return;
    drag = null;
    window.__dt2Drag = false;
    fab.classList.remove('dragging');
  }

  // ---------------------------------------------------------------- 初始化
  function boot() {
    style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    fab = document.createElement('div');
    fab.id = 'dt2-fab';
    fab.textContent = '⚙';
    fab.title = '设置（可拖动）';

    panel = document.createElement('div');
    panel.id = 'dt2-panel';

    toast = document.createElement('div');
    toast.id = 'dt2-toast';

    document.body.appendChild(fab);
    document.body.appendChild(panel);
    document.body.appendChild(toast);

    var pos = { x: 8, y: 120 };
    try { var s = JSON.parse(localStorage.getItem('dt2_fab') || 'null'); if (s && typeof s.x === 'number') pos = s; } catch (e) {}
    place(pos.x, pos.y);

    fab.addEventListener('click', function (e) {
      if (window.__dt2Drag) return;
      e.stopPropagation();
      togglePanel();
    });
    fab.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      startDrag(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', function (e) { moveDrag(e.clientX, e.clientY); }, true);
    window.addEventListener('mouseup', function () { endDrag(); }, true);

    fab.addEventListener('touchstart', function (e) {
      var t = e.touches[0];
      if (t) startDrag(t.clientX, t.clientY);
    }, { passive: true });
    window.addEventListener('touchmove', function (e) {
      var t = e.touches[0];
      if (t && drag) moveDrag(t.clientX, t.clientY);
    }, { capture: true, passive: true });
    window.addEventListener('touchend', function () { endDrag(); }, true);

    window.addEventListener('keydown', function (e) {
      if (e.key === 'F2') { e.preventDefault(); togglePanel(); }
    }, true);
    window.addEventListener('resize', function () {
      if (cfg.x !== null) place(cfg.x, cfg.y);
      positionPanel();
    });

    document.addEventListener('dt2:mission', onMissionEvent);
    pollState();
    setInterval(pollState, POLL_MS);
    syncVisibility();
  }

  window.DT2UI = {
    section: function (s) {
      if (byId[s.id]) {                      // 重复注册：覆盖
        var i = sections.indexOf(byId[s.id]);
        if (i >= 0) sections.splice(i, 1);
      }
      byId[s.id] = s;
      sections.push(s);
      if (!current) current = s.id;
      if (panel) render();
      return s;
    },
    toast: toastShow,
    refresh: function () { if (panel && panel.style.display === 'block') render(); },
    open: openPanel, close: closePanel, toggle: togglePanel,
    inMission: function () { return inMission; },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
