# Dead Trigger 2 — 离线 WebGL 增强补丁

在 [cvan/DT2](https://github.com/cvan/DT2) 那套离线版（Unity 5 + Emscripten）之上补的功能层：
游戏本体（约 457 MB 压缩包）不进仓库，只放改动过的脚本、打包工具和文档。

原始包挂在 Release `base` 下（拆成 6 个 80 MB 分片，GitHub 直传大文件会被断流）。

## 当前包含的修改

| 功能 | 文件 | 说明 |
|---|---|---|
| 鼠标视角跳变修复 | `mousefix.js` | Pointer Lock 原始位移 + 异常位移过滤（Chromium 1174298） |
| 画面设置 | `display.js` + `ui.js` | 分辨率（原生/自适应/1080P/2K/4K）、帧率上限、画质 4 档、抗锯齿、全屏 |
| 触屏操控 | `touch.js` + `controls.js` | 关卡内虚拟摇杆/视角/动作按钮（多指），关卡外轻点=点击、拖动=平移、双指=缩放 |
| 服务器桥接 | `config.js` `gate.js` `net.js` `server.js` | 登录令牌、云端请求转到 `POST /api/route` |
| 安卓音频 | `audio.js` `mp4aac.js` `aac-decoder.js` | 音频是 MP4 里的 AAC，安卓 WebView 没有 AAC 解码器；用内置 faad2 接管 `decodeAudioData` |
| 触屏模拟层 | `touch.js` `controls.js` | 引擎层不支持触摸，在页面层把触摸翻译成 WASD / movementX / 鼠标点击；按游戏 `PlayerControlsTouch` 的左右区模型组织 |

金币不再由客户端发放，改由服务端管理后台操作。

## 目录结构

```
patch/game/            覆盖到游戏 game/ 目录
  # 桥接（连服务器必需）
  config.js            后台地址（?api= 可覆盖）
  gate.js              登录令牌 + 客户端报错上报
  net.js               云端请求桥接到 POST /api/route
  server.js            浏览器端运行时（服务端兜底）

  # 界面框架
  ui.js                面板外壳 + 标准设置接口（DT2UI.section）
  display.js           画面：分辨率 / 帧率 / 画质 / 抗锯齿 / 全屏
  controls.js          操作：操控方式 / 摇杆样式 / 按键位置

  # 音频
  audio.js             音频接管：解锁上下文、接管 decodeAudioData、缓存
  mp4aac.js            纯函数：MP4(mp42) → ADTS
  aac-decoder.js       faad2 wasm（第三方，Apache-2.0）

  # 输入与画质
  mousefix.js          鼠标视角跳变修复
  touch.js             触屏手势：虚拟摇杆 / 视角 / 动作按钮 / 模拟点击
  quality.js           画质档位（4 档，启动前替换 globalgamemanagers）
  lazydata.js          原文件 + 画质 hook

  index.html           入口页（脚本顺序：桥接 → UnityLoader → 画质 → 音频 → UI → 功能）

  debug/               调试工具（只在 URL 带参数时由 index.html 动态加载）
    audiodiag.js       ?audiodiag 音频状态面板 + 测试音
    touchdebug.js      ?touchdebug 触屏统计 + 暂停判定事件（可折叠）
    touchdebug.js      ?touchdebug 触屏手势统计面板

tools/
  build_package.py     打平台包（config.json + game_files/）
  make_config.py       生成 config.json（名称/封面/分类/标签）
  make_quality_variants.py  生成 4 个画质变体
.github/workflows/package.yml   自动打包
```

## 设置面板的接口规范

面板本身只认「页签 → 设置项」，功能模块不碰 DOM，只注册数据：

```js
DT2UI.section({
  id: 'video',            // 页签唯一标识
  title: '画面',           // 页签文字
  items: [
    // 分段选择（画质/分辨率/帧率这类）
    { id: 'res', type: 'segmented', title: '分辨率',
      options: [['native','原生'], ['1080','1080P']],
      value: function () { return cfg.res; },      // 读取当前值
      onSelect: function (v) { cfg.res = v; applyResolution(); },
      note: '重开页面后生效' },                     // 可选：说明文字

    // 开关（返回 true/false）
    { id: 'msaa', type: 'toggle', title: '抗锯齿',
      value: function () { return cfg.msaa; },
      onToggle: function (on) { cfg.msaa = on; } },

    // 普通按钮
    { id: 'fs', type: 'button', text: '全屏', onClick: function () { toggleFullscreen(); } },

    // 只读状态行（domId 便于定时更新内容）
    { id: 'status', type: 'note', domId: 'dt2-status', text: function () { return '当前帧率：--'; } },
  ],
});
```

约束：

- 面板宽度固定 264px、最大高度 76vh、可滚动，所以**每个设置项自己不要超过一行按钮**
- `value()` 必须同步返回，不要在里发请求
- 点击后默认整块重渲染；如果需要保留滚动位置或特殊处理，把 `refresh` 设为 `false` 自己处理
- 战斗状态统一由 `ui.js` 轮询 `GET /api/game/state`，其它模块用 `DT2UI.inMission()` 读取

## 相关文档

- [触屏与暂停检测](docs/触屏与暂停检测.md)：区域模型、视角/点击合成、暂停判定的完整流程与参数

## 调试工具约定

调试代码不写进功能模块，统一放 `patch/game/debug/`：

- 文件名与 URL 参数同名：`debug/audiodiag.js` ← `?audiodiag`
- `index.html` 里的加载器按参数动态注入，正常游玩不会加载
- 功能模块只通过 `window.DT2Audio` / `window.DT2Input` 暴露状态，不自己画面板

新增调试工具时，在 `index.html` 的 `want` 表里加一行即可。

## 分支约定

`main` 只放验证过的代码；实验性改动走支线，实测通过后再合并。

## 相关文档

- [触屏与暂停检测](docs/触屏与暂停检测.md)：区域模型、视角/点击合成、暂停判定的完整流程与参数

## 调试工具约定

调试代码不写进功能模块，统一放 `patch/game/debug/`：

- 文件名与 URL 参数同名：`debug/audiodiag.js` ← `?audiodiag`
- `index.html` 里的加载器按参数动态注入，正常游玩不会加载
- 功能模块只通过 `window.DT2Audio` / `window.DT2Input` 暴露状态，不自己画面板

新增调试工具时，在 `index.html` 的 `want` 表里加一行即可。

## 分支约定

`main` 只放验证过的代码；实验性改动走支线，实测通过后再合并。

## 三个功能怎么工作

**鼠标视角跳变**：构建里调用的是无参 `requestPointerLock()`，Chrome 会把位移套上系统鼠标加速曲线，
高回报率鼠标会出现异常大的 `movementX/Y`。补丁改成 `requestPointerLock({unadjustedMovement:true})`
并在不支持时回退，同时丢弃单次超过 600 px 的位移。

**分辨率 / 帧率**：Unity 的渲染尺寸取自 canvas 的 CSS 尺寸。补丁给容器套 CSS `zoom` 放大布局尺寸，
Unity 就按更大分辨率渲染，浏览器再缩回窗口；关键是同时把鼠标事件的 `clientX/clientY/movementX/movementY`
按同倍率放大，否则点击/瞄准会整体偏移。档位：原生（不改）/ 自适应屏幕分辨率（按 devicePixelRatio）/
1080P / 2K / 4K；帧率上限 不限 / 60 / 90 / 120 / 30。按钮可拖动，位置记在 localStorage，关卡内（鼠标锁定
或服务端标记任务中）自动隐藏。

**加金币**：面板里的“＋ 10,000 金币”调用 `DT2Cheat.gold()`，直接给离线存档加金币并提示；游戏内右上角
两个“+”保持原样。金币数字要等下一次 `playerSynchro` 才刷新（打开世界地图、进出任务或刷新页面）。

## 打包成 H5 游戏包

```bash
python tools/make_config.py [封面图.png]   # 生成 config.json
python tools/build_package.py              # 生成 死亡扳机2.zip
```

包结构对齐 `斗地主.zip` / `真死神VS火影绊_H5游戏包.zip`：根目录 `config.json` + `game_files/`。

## 分支与版本管理

- `main`：**只放实测通过的改动**。每次合并前必须在浏览器里跑过下面的验证清单。
- `experiment/<主题>`：任何未验证的想法（例如科技升级修复、H5 平台兼容调整）在这里开发，
  提交信息写清“未验证 + 复现步骤”，验证通过后再合回 `main`。
- `archive/*`：历史快照，只读。`archive/v1-v9-experiments` 保存了 v1–v9 的全部尝试（含被回滚的改动）。

提交信息格式：`<范围>: <做了什么>` + 正文写“验证方式/结果”。

## 验证清单（合并到 main 前）

- [ ] 标题页能进，藏身处能进，任务能开始
- [ ] 悬浮按钮能拖动、能开合，进入关卡后隐藏
- [ ] 切到 1080P 后画面变清晰，点击按钮位置正确（不是全点不动或偏移）
- [ ] 帧率上限 30 生效（面板读数）
- [ ] 面板加金币后 HUD 数字增加
- [ ] 鼠标转视角平滑，长时间移动不跳变

## 已知问题

- 分辨率档位依赖 CSS zoom，超宽屏/多显示器切换未充分验证；异常时选“原生”即可恢复。
- 金币与 HUD 刷新之间有一次同步延迟。
- 科技升级（`productionUpgrade`）在 stable 里仍是原版逻辑，升级后的表现待验证，相关改动在支线。

游戏内容版权归 MADFINGER Games 所有，本仓库仅存放私人使用的修改。

## 画质档位（feat/quality-settings 分支，待实测）

游戏构建里烘焙了 4 档画质，默认停在最低档：

| 序号 | 名称 | 阴影 | 纹理 | 骨骼 | 粒子预算 |
|---|---|---|---|---|---|
| 0 | MFLow | 关 | 半 | 2 | 4 |
| 2 | MFMedium | 关 | 全 | 4 | 8 |
| 1 | MFHigh | 开 | 全 | 4 | 16 |
| 3 | MFUltraHigh | 开 | 全 | 4 | 64 |

Unity 在启动时读一次 `globalgamemanagers` 的 `m_CurrentQuality`，之后不能热切换。所以：

1. `tools/make_quality_variants.py` 生成 `data/files/quality/q0..q3.bin`（只改 1 个字节）
2. `patch/game/quality.js` 读用户选择，暴露 `__dt2QualityUrl()`
3. `patch/game/lazydata.js`（原文件 + 一处 hook）在读取时把 `globalgamemanagers` 换成对应变体
4. `patch/game/display.js` 面板里选档位，提示「重开页面生效」

抗锯齿是 WebGL 上下文属性，同样必须重开页面；`quality.js` 会在 Unity 创建上下文前接管 `getContext`。

## 改脚本后一定要改版本号

`index.html` 里每个脚本都带 `?v=...`。浏览器按完整 URL 缓存，**只改文件不改版本号，玩家拿到的还是旧脚本**。
（画质补丁那次就因为覆盖 index.html 把版本号退回了旧值，导致登录失败。）

改完 `patch/game/*.js` 后，把对应的 `?v=` 统一换成一个新值，例如：

```html
<script src="server.js?v=20261129b"></script>
```

## 补丁包含的桥接脚本

`patch/game/` 里除了三个功能脚本，还带上了连服务器必需的三件套（复制自 `dt2-lan-server/client/`）：

| 文件 | 作用 |
|---|---|
| `config.js` | 后台地址（`?api=http://...` 可覆盖） |
| `gate.js` | 登录令牌、客户端报错上报 |
| `net.js` | 把所有云端请求桥接到 `POST /api/route` |

少了 `gate.js` 客户端拿不到 token，`/api/route` 会 401，游戏里表现为「Facebook 登录失败」。
