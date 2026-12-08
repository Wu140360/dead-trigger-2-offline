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
    '#dt2-fab{position:fixed;z-index:42;width:44px;height:44px;border-radius:50%;',
    'background:radial-gradient(circle at 35% 30%,rgba(70,76,82,.96),rgba(16,18,20,.96));',
    'border:1px solid rgba(214,178,92,.55);color:#e8d9ae;font:20px/42px "Microsoft YaHei",sans-serif;',
    'text-align:center;cursor:grab;user-select:none;touch-action:none;box-shadow:0 4px 16px rgba(0,0,0,.5);',
    'opacity:.72;transition:opacity .15s}',
    '#dt2-fab:hover{opacity:1}',
    '#dt2-fab.dragging{cursor:grabbing;opacity:1}',
    // 面板：触屏优先，字号整体放大、留白收紧
    '#dt2-panel{position:fixed;z-index:41;width:min(360px,34vw);min-width:300px;max-height:84vh;overflow-y:auto;',
    'padding:14px 16px 18px;display:none;scrollbar-width:thin;',
    'background:linear-gradient(180deg,rgba(18,20,22,.975),rgba(8,9,10,.975));',
    'border:1px solid rgba(214,178,92,.45);border-radius:6px;color:#e8eaec;',
    'font:15px/1.55 "Microsoft YaHei",sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.6)}',
    '#dt2-panel .tabs{display:flex;gap:8px;margin:0 0 12px}',
    '#dt2-panel .tabs button{flex:1;padding:10px 0;border-radius:4px;border:1px solid rgba(255,255,255,.20);',
    'background:rgba(255,255,255,.05);color:#d6cfbd;font:15px inherit;cursor:pointer}',
    '#dt2-panel .tabs button.on{background:#c8a24a;border-color:#e0bf70;color:#1a1408;font-weight:600}',
    '#dt2-panel h4{margin:14px 0 8px;padding-bottom:6px;font-size:15px;font-weight:600;color:#d6b25c;',
    'letter-spacing:1px;border-bottom:1px solid rgba(214,178,92,.18)}',
    '#dt2-panel h4:first-of-type{margin-top:0}',
    '#dt2-panel .row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}',
    '#dt2-panel button.opt{flex:1 0 auto;min-width:64px;padding:9px 10px;border-radius:4px;cursor:pointer;',
    'border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.05);color:#e2e2e2;font:14px/1.25 inherit}',
    '#dt2-panel button.opt:hover{background:rgba(214,178,92,.22)}',
    '#dt2-panel button.opt.on{background:#c8a24a;border-color:#e0bf70;color:#1a1408;font-weight:600}',
    '#dt2-panel .note{color:#9aa3ab;font-size:13.5px;margin:0 0 10px;white-space:pre-line;line-height:1.6}',
    '#dt2-panel .range-row{align-items:center;gap:10px;flex-wrap:nowrap;margin-bottom:12px}',
    '#dt2-panel .range-row input[type=range]{flex:1;min-width:0;height:26px;touch-action:none;accent-color:#c8a24a}',
    '#dt2-panel .range-row input[type=number]{width:64px;padding:6px;border-radius:4px;',
    'border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);color:#e6e6e6;font:14px inherit}',
    '#dt2-panel .range-row .unit{color:#9aa3ab;font-size:13px;min-width:14px}',
    '#dt2-panel button.act{width:100%;padding:10px 0;margin:2px 0 12px;border-radius:4px;cursor:pointer;',
    'border:1px solid rgba(214,178,92,.5);background:rgba(214,178,92,.14);color:#e8d9ae;font:14px inherit}',
    '#dt2-panel button.act:hover{background:rgba(214,178,92,.26)}',
    '#dt2-toast{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:60;',
    'padding:10px 20px;border-radius:3px;background:rgba(0,0,0,.8);color:#f2e2b8;border:1px solid rgba(224,191,112,.5);',
    'font:14px/1.2 "Microsoft YaHei",sans-serif;opacity:0;transition:opacity .2s;pointer-events:none}',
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
    panel.innerHTML = '<div class="tabs">' + tabs + '</div>' + panes;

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
      return head + '<div class="row"><button class="opt' + (on ? ' on' : '') + '" data-item="' + it.id +
        '" data-toggle="1">' + (it.title ? (on ? '开' : '关') : it.text) + '</button></div>' +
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
