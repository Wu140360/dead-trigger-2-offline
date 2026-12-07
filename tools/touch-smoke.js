// 触屏层冒烟测试：用假 DOM 跑一遍 触摸→手势→抬手 的完整路径，
// 捕获"变量未声明"这类只在运行时才暴露的错误（曾导致 Unity 弹错误框）。
// 用法：node tools/touch-smoke.js
const fs = require('fs');
const path = require('path');

function mkEl(tag) {
  const el = {
    tagName: tag, style: { setProperty() {} }, dataset: {}, textContent: '', innerHTML: '',
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    appendChild(c) { return c; }, addEventListener() {}, getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    querySelector() { return mkEl('div'); }, querySelectorAll() { return []; }, closest() { return null; },
    focus() {}, dispatchEvent() {},
  };
  return el;
}

const handlers = {};
const doc = {
  readyState: 'complete', hidden: false,
  documentElement: mkEl('html'), body: mkEl('body'), head: mkEl('head'),
  createElement: mkEl, getElementById: () => mkEl('canvas'),
  addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
  querySelector: () => null, querySelectorAll: () => [],
  dispatchEvent() { return true; },
};
const win = {
  innerWidth: 900, innerHeight: 500, matchMedia: () => ({ matches: true }),
  addEventListener(type, fn) { (handlers['win:' + type] = handlers['win:' + type] || []).push(fn); },
  dispatchEvent() {}, performance: { now: () => Date.now() },
};
const store = { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = v; } };

global.window = win; global.document = doc; global.localStorage = store;
global.navigator = { maxTouchPoints: 5 }; global.location = { search: '?touchdebug', reload() {} };
global.fetch = () => Promise.resolve({ json: () => ({ inMission: false }) });

// 声音检测桩：让暂停判定能走到"静默 300ms → 收起"
let sfx = 0, music = 0, clicks = 0, lastSound = 0;
win.DT2Sound = { stats: () => ({ sfx, music, clickSounds: clicks, lastSoundAt: lastSound, starts: 0, stops: 0, internal: 0 }),
  onSourceStart() {}, recent: () => [] };

// 定时器桩：手动驱动（interval 回调可以 tick 一次）
let intervals = [];
let seq = 1;
const fakeSetInterval = (fn) => { const id = seq++; intervals.push({ id, fn }); return id; };
const fakeClearInterval = (id) => { intervals = intervals.filter((x) => x.id !== id); };
function tick() { intervals.slice().forEach((x) => { if (intervals.includes(x)) x.fn(); }); }
const timeouts = [];
const fakeSetTimeout = (fn) => { timeouts.push(fn); return timeouts.length; };
function flush() { while (timeouts.length) timeouts.shift()(); }

const src = fs.readFileSync(path.join(__dirname, '..', 'patch', 'game', 'input', 'touch.js'), 'utf8');
new Function('window', 'document', 'localStorage', 'navigator', 'location', 'console',
  'MouseEvent', 'KeyboardEvent', 'WheelEvent', 'fetch', 'requestAnimationFrame', 'performance',
  'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', src)(
  win, doc, store, { maxTouchPoints: 5 }, location, console,
  function () {}, function () {}, function () {}, fetch, (fn) => fn(), win.performance,
  fakeSetInterval, fakeClearInterval, fakeSetTimeout, () => 0);

function fire(type, x, y, id) {
  const t = { identifier: id || 1, clientX: x, clientY: y, target: mkEl('canvas') };
  const ev = { changedTouches: [t], touches: type === 'touchend' ? [] : [t],
    preventDefault() {}, isTrusted: true, target: mkEl('canvas') };
  (handlers[type] || []).forEach((fn) => fn(ev));
}

let fail = 0;
function run(name, fn) {
  try { fn(); console.log('  ok   ' + name); }
  catch (e) { fail++; console.log('  FAIL ' + name + ' → ' + e.message); }
}

console.log('触屏冒烟测试');
run('关卡外：轻点', () => { fire('touchstart', 200, 300); fire('touchend', 200, 300); });
run('关卡外：拖动', () => { fire('touchstart', 200, 300); fire('touchmove', 240, 320); fire('touchend', 240, 320); });
run('进入关卡', () => { win.DT2Input.onMissionChange(true); });
run('关卡内：视角拖动', () => { fire('touchstart', 700, 300); fire('touchmove', 740, 300); fire('touchend', 740, 300); });
run('关卡内：摇杆推动', () => { fire('touchstart', 150, 400); fire('touchmove', 150, 360); fire('touchend', 150, 360); });
run('暂停键：点击', () => {
  fire('touchstart', 60, 45); fire('touchend', 60, 45);
  clicks++;                       // 模拟这次点击被 UI 接住（播放点击音）
  flush();                        // 推进 pauseTap 的 250ms 确认
  tick();                         // 静默轮询 → 收起
  if (!win.DT2Input.stats().menu) throw new Error('未进入菜单态 stats=' + JSON.stringify(win.DT2Input.stats()));
});
run('菜单态：点菜单按钮（曾因未声明变量崩 Unity）', () => {
  fire('touchstart', 700, 300); fire('touchend', 700, 300);
});
run('菜单态：再点一次', () => { fire('touchstart', 700, 300); fire('touchend', 700, 300); });
run('菜单态：拖动应直接转视角（退出后无需再点）', () => {
  const before = win.DT2Input.stats().look;
  fire('touchstart', 700, 300); fire('touchmove', 760, 300); fire('touchend', 760, 300);
  if (win.DT2Input.stats().look <= before) throw new Error('拖动未产生视角位移');
});
run('暂停键：再点（切回）', () => {
  if (!win.DT2Input.stats().menu) throw new Error('进入该用例时已不在菜单态（前一步误退出）');
  fire('touchstart', 60, 45);
  const s1 = win.DT2Input.stats().menu;
  fire('touchend', 60, 45);
  const s2 = win.DT2Input.stats().menu;
  flush();
  const s3 = win.DT2Input.stats().menu;
  tick();
  const s4 = win.DT2Input.stats().menu;
  if (s4) throw new Error('未退出菜单态 menu: ' + [s1, s2, s3, s4].join('→') + ' 事件: ' + JSON.stringify(win.DT2Input.stats().ev));
});
run('退出关卡', () => { win.DT2Input.onMissionChange(false); });
run('对外接口', () => { win.DT2Input.stats(); win.DT2Input.sens(); win.DT2Input.setSens(1.5); });

if (fail) { console.log('\n有 ' + fail + ' 项失败'); process.exit(1); }
console.log('\n全部通过');
