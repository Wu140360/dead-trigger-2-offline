// 助剂到期清扫的离线验证：把带过期助剂的用户喂给 server.js 的 sweepBoosters。
// 用法：node tools/booster-test.js
const fs = require('fs');
const path = require('path');

const store = { _m: {}, getItem(k) { return this._m[k] || null; }, setItem(k, v) { this._m[k] = v; } };
const doc = { readyState: 'complete', addEventListener() {}, getElementById: () => null, createElement: () => ({ style: {} }) };

const search = { search: '' };
const fetchStub = () => Promise.resolve({ text: () => Promise.resolve('{}'), json: () => Promise.resolve({}) });
const win = {
  DT2Net: { log() {} },            // server.js 里的日志钩子
  DT2Gate: { token: () => '' },
  addEventListener() {},
  location: search,
  setTimeout: (fn) => fn(),
};

new Function('window', 'document', 'localStorage', 'fetch', 'location', 'console', 'setTimeout', 'setInterval',
  fs.readFileSync(path.join(__dirname, '..', 'patch', 'game', 'core', 'server.js'), 'utf8'))(
  win, doc, store, fetchStub, search, console, (fn) => fn(), () => 0);

const sweep = win.__dt2SweepBoosters;
if (typeof sweep !== 'function') { console.log('FAIL 未导出 sweepBoosters'); process.exit(1); }

const past = new Date(Date.now() - 86400e3);
const fmt = (d) => d.toISOString().slice(0, 19).replace('T', ' ');
const future = new Date(Date.now() + 86400e3);

const u = { user: { Storage: { Items: [
  { ItemID: 'Booster.Money-24h', Count: 1, Rank: 1, Location: 'Equip.Boosters.0', EndTime: fmt(past) },
  { ItemID: 'Booster.Damage-24h', Count: 1, Rank: 1, Location: 'Equip.Boosters.1', EndTime: fmt(future) },
  { ItemID: 'Booster.Speed-7d', Count: 1, Rank: 1, Location: 'Equip.Boosters.2', EndTime: '2026-12-01 08:19:34' },
  { ItemID: 'Booster.BaseHealth-Permanent', Count: 1, Rank: 1, Location: 'Equip.Boosters.3' },
  { ItemID: 'Weapon.CZ75', Count: 1, Rank: 1, Location: 'Equip.Weapons.1' },
] } } };

const moved = sweep(u);
const items = u.user.Storage.Items;
const by = (id) => items.find((i) => i.ItemID === id);

const checks = [
  ['过期的移回背包', by('Booster.Money-24h').Location === 'Inventory'],
  ['过期的清掉 EndTime', !by('Booster.Money-24h').EndTime],
  ['2026-12-01 也算过期', by('Booster.Speed-7d').Location === 'Inventory'],
  ['未到期的不动', by('Booster.Damage-24h').Location === 'Equip.Boosters.1'],
  ['永久的助剂不动', by('Booster.BaseHealth-Permanent').Location === 'Equip.Boosters.3'],
  ['武器不受影响', by('Weapon.CZ75').Location === 'Equip.Weapons.1'],
  ['返回值列出被移动的项', moved.length === 2],
];

let fail = 0;
for (const [name, ok] of checks) {
  console.log((ok ? '  ok   ' : '  FAIL ') + name);
  if (!ok) fail++;
}
if (fail) { console.log('\n有 ' + fail + ' 项失败'); process.exit(1); }
console.log('\n全部通过');
