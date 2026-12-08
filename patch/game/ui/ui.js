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
  // 面板：一行一项（左标签右控件），靠 hairline 分组，不放卡片
  var CSS = [
    '#dt2-fab{position:fixed;z-index:42;width:46px;height:46px;border-radius:50%;',
    'background:radial-gradient(circle at 34% 28%,#3a3527,#12130f 72%);',
    'border:1px solid rgba(216,180,90,.55);color:#e8cf92;font:19px/44px "Microsoft YaHei",sans-serif;',
    'text-align:center;cursor:grab;user-select:none;touch-action:none;',
    'box-shadow:0 4px 16px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.08);opacity:.8;transition:opacity .15s}',
    '#dt2-fab:hover{opacity:1}#dt2-fab.dragging{cursor:grabbing;opacity:1}',

    '#dt2-panel{position:fixed;z-index:41;width:min(348px,42vw);min-width:312px;max-height:86vh;overflow-y:auto;',
    'display:none;padding:0 0 14px;background:#0f1213;border:1px solid rgba(216,180,90,.32);border-radius:3px;',
    'color:#e9e6df;font:15px/1.45 "Microsoft YaHei",system-ui,sans-serif;',
    'box-shadow:0 14px 44px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.04)}',
    '#dt2-panel::-webkit-scrollbar{width:6px}#dt2-panel::-webkit-scrollbar-thumb{background:rgba(216,180,90,.28)}',

    // 头部
    '#dt2-panel .hd{display:flex;align-items:center;height:48px;padding:0 6px 0 16px;',
    'border-bottom:1px solid rgba(216,180,90,.16)}',
    '#dt2-panel .hd b{flex:1;font-size:16px;font-weight:600;letter-spacing:4px;color:#efe7d2}',
    '#dt2-panel .hd .x{width:36px;height:36px;border:0;background:none;color:#7f878d;font-size:21px;',
    'line-height:1;cursor:pointer;border-radius:3px}',
    '#dt2-panel .hd .x:active{background:rgba(255,255,255,.06);color:#d8b45a}',

    // 页签
    '#dt2-panel .tabs{display:flex;padding:0;border-bottom:1px solid rgba(255,255,255,.06);',
    'position:sticky;top:0;background:#0f1213;z-index:2}',
    '#dt2-panel .tabs button{flex:1;height:42px;border:0;border-bottom:2px solid transparent;background:none;',
    'color:#7f878d;font:14px inherit;cursor:pointer;transition:color .15s,border-color .15s}',
    '#dt2-panel .tabs button.on{color:#f0d79a;border-bottom-color:#d8b45a;font-weight:600}',

    // 分组标题：左侧短金条
    '#dt2-panel .sec{margin:16px 0 2px;padding:0 16px;font-size:11.5px;letter-spacing:2px;color:#d8b45a;',
    'display:flex;align-items:center;gap:8px}',
    '#dt2-panel .sec::after{content:"";flex:1;height:1px;background:rgba(216,180,90,.12);order:1}',
    '#dt2-panel .sec .acts{order:2;display:flex;gap:6px}',
    '#dt2-panel .sec .acts button{height:26px;padding:0 10px;border-radius:3px;cursor:pointer;',
    'border:1px solid rgba(216,180,90,.34);background:rgba(216,180,90,.07);color:#dcc59a;',
    'font:12.5px inherit;letter-spacing:0}',
    '#dt2-panel .sec .acts button:active{background:rgba(216,180,90,.22)}',

    // 单项：左标签 / 右控件
    '#dt2-panel .blk{border-bottom:1px solid rgba(255,255,255,.05)}',
    '#dt2-panel .it{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;',
    'min-height:48px;padding:8px 16px}',
    '#dt2-panel .it.stack{flex-direction:column;align-items:stretch;gap:8px}',
    '#dt2-panel .it .lb{flex:0 1 auto;min-width:0;font-size:15px;color:#e4e0d6;white-space:nowrap}',
    '#dt2-panel .it .lb small{display:block;font-size:12px;color:#7f878d;letter-spacing:.2px;margin-top:1px}',

    // 分段控件：紧凑轨道
    '#dt2-panel .seg{display:inline-flex;flex:0 1 auto;padding:2px;border-radius:3px;background:rgba(0,0,0,.4);',
    'border:1px solid rgba(255,255,255,.09)}',
    '#dt2-panel .it.stack .seg{display:flex;width:100%}',
    '#dt2-panel .seg button{flex:1 1 auto;min-width:0;height:32px;padding:0 12px;border:0;border-radius:2px;',
    'background:none;color:#b9b4a6;font:14px inherit;white-space:nowrap;cursor:pointer;',
    'transition:background .15s,color .15s}',
    '#dt2-panel .it.stack .seg button{font-size:13.5px;padding:0 6px}',
    '#dt2-panel .seg button.on{background:#d8b45a;color:#171307;font-weight:600}',

    // 开关
    '#dt2-panel .sw{position:relative;flex:0 0 auto;width:42px;height:24px;padding:0;border:0;border-radius:12px;',
    'background:rgba(255,255,255,.14);cursor:pointer;transition:background .18s}',
    '#dt2-panel .sw i{position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;',
    'background:#8a8f93;transition:transform .18s,background .18s}',
    '#dt2-panel .sw.on{background:rgba(216,180,90,.9)}',
    '#dt2-panel .sw.on i{transform:translateX(18px);background:#171307}',

    // 滑块：标签行 + 轨道行
    '#dt2-panel .rg{padding:8px 16px 12px;border-bottom:1px solid rgba(255,255,255,.05)}',
    '#dt2-panel .rg .top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}',
    '#dt2-panel .rg .val{display:flex;align-items:baseline;gap:4px;color:#f0d79a;font-size:15px;',
    'font-variant-numeric:tabular-nums}',
    '#dt2-panel .rg input[type=number]{width:52px;padding:0;border:0;background:none;text-align:right;',
    'color:#f0d79a;font:15px inherit;font-variant-numeric:tabular-nums}',
    '#dt2-panel .rg .unit{color:#7f878d;font-size:12px}',
    '#dt2-panel .rg input[type=range]{width:100%;height:24px;margin:0;touch-action:none;accent-color:#d8b45a}',

    // 文本按钮行
    '#dt2-panel .btns{display:flex;justify-content:flex-end;gap:8px;padding:10px 16px 0}',
    '#dt2-panel .btn{height:34px;padding:0 16px;border-radius:3px;cursor:pointer;',
    'border:1px solid rgba(216,180,90,.38);background:rgba(216,180,90,.08);color:#e8cf92;font:14px inherit;',
    'transition:background .15s,border-color .15s}',
    '#dt2-panel .btn:active{background:rgba(216,180,90,.22)}',

    '#dt2-panel .stat{margin:12px 16px 4px;padding:10px 12px;border-left:3px solid #d8b45a;',
    'background:rgba(216,180,90,.07);color:#c9bfa4;font-size:13px;line-height:1.5}',
    '#dt2-panel .stat b{color:#f0d79a;font-size:18px;font-variant-numeric:tabular-nums;margin:0 2px}',
    '#dt2-panel .note{color:#7f878d;font-size:12.5px;margin:8px 16px 0;white-space:pre-line;line-height:1.6}',
    '#dt2-panel .hint{color:#757d83;font-size:12.5px;line-height:1.55;padding:0 16px 10px;margin-top:-4px}',

    '#dt2-toast{position:fixed;left:50%;top:16%;transform:translateX(-50%);z-index:60;padding:11px 22px;',
    'border-radius:3px;background:rgba(10,11,12,.92);color:#f2e2b8;border:1px solid rgba(216,180,90,.45);',
    'font:15px/1.2 "Microsoft YaHei",sans-serif;opacity:0;transition:opacity .18s;pointer-events:none}',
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
      var body = s.items.map(function (it) {
        var sec = '';
        if (it.sec) {
          var acts = (it.secActions || []).map(function (b, i) {
            return '<button data-sec-act="' + it.id + ':' + i + '">' + b.text + '</button>';
          }).join('');
          sec = '<div class="sec">' + it.sec + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
        }
        return sec + renderItem(it);
      }).join('');
      return '<div data-pane="' + s.id + '"' + (s.id === current ? '' : ' style="display:none"') + '>' + body + '</div>';
    }).join('');
    panel.innerHTML = '<div class="hd"><b>设置</b><button class="x" aria-label="关闭">×</button></div>' +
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
    if (it.type === 'stat') {
      var st = typeof it.text === 'function' ? it.text() : (it.text || '');
      return '<div class="stat"' + (it.domId ? ' id="' + it.domId + '"' : '') + '>' + st + '</div>';
    }
    if (it.type === 'actions') {
      var acts = (it.items || []).map(function (b, i) {
        return '<button class="btn" data-act="' + it.id + ':' + i + '">' + b.text + '</button>';
      }).join('');
      return '<div class="blk"><div class="btns">' + acts + '</div>' +
        (it.note ? '<div class="hint">' + it.note + '</div>' : '') + '</div>';
    }

    var lbl = '<div class="lb">' + (it.title || it.text || '') + '</div>';
    var hint = it.note ? '<div class="hint">' + it.note + '</div>' : '';

    if (it.type === 'segmented') {
      var cur = it.value();
      var btns = it.options.map(function (o) {
        return '<button class="' + (String(o[0]) === String(cur) ? 'on' : '') + '" data-item="' + it.id +
          '" data-value="' + o[0] + '">' + o[1] + '</button>';
      }).join('');
      var stack = it.options.length >= 4 ? ' stack' : '';
      return '<div class="blk"><div class="it' + stack + '">' + lbl + '<div class="seg">' + btns + '</div></div>' +
        hint + '</div>';
    }
    if (it.type === 'toggle') {
      var on = !!it.value();
      return '<div class="blk"><div class="it">' + lbl +
        '<button class="sw' + (on ? ' on' : '') + '" data-item="' + it.id + '" data-toggle="1" aria-label="' +
        (it.title || '') + '"><i></i></button></div>' + hint + '</div>';
    }
    if (it.type === 'range') {
      var v = it.value(), unit = it.unit || '';
      return '<div class="blk"><div class="rg">' +
        '<div class="top">' + lbl + '<div class="val"><input type="number" data-num="' + it.id +
        '" min="' + it.min + '" max="' + it.max + '" step="' + (it.step || 0.05) + '" value="' + v +
        '"><span class="unit">' + unit + '</span></div></div>' +
        '<input type="range" data-range="' + it.id + '" min="' + it.min + '" max="' + it.max +
        '" step="' + (it.step || 0.05) + '" value="' + v + '"></div>' + hint + '</div>';
    }
    if (it.type === 'button') {
      return '<div class="blk"><div class="btns"><button class="btn" data-item="' + it.id +
        '" data-action="1">' + (it.text || it.title) + '</button></div>' + hint + '</div>';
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
    panel.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var parts = String(btn.dataset.act).split(':');
        var it = findItem(parts[0]);
        var act = it && (it.items || [])[parseInt(parts[1], 10)];
        if (act && act.onClick) act.onClick();
        if (it && it.refresh !== false) { var keep = panel.scrollTop; render(); panel.scrollTop = keep; }
      };
    });
    panel.querySelectorAll('[data-sec-act]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.stopPropagation();
        var parts = String(btn.dataset.secAct).split(':');
        var it = findItem(parts[0]);
        var act = it && (it.secActions || [])[parseInt(parts[1], 10)];
        if (act && act.onClick) act.onClick();
        if (it && it.refresh !== false) { var keep = panel.scrollTop; render(); panel.scrollTop = keep; }
      };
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
      sections.sort(function (a, b) { return (a.order || 99) - (b.order || 99); });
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
