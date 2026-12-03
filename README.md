# Dead Trigger 2 — 离线 WebGL 增强补丁

在 [cvan/DT2](https://github.com/cvan/DT2) 那套离线版（Unity 5 + Emscripten，无服务器、无 Facebook 登录）之上，
补三个页面级功能。**仓库里不放游戏本体**（约 880 MB），只放改动过的脚本、打包工具和文档。

当前 `main` 是**稳定基线 v1.0.0**：由原始游戏包 `DeadTrigger2Offline.zip` 重新构建，只包含在浏览器里
实测通过的改动。未验证的实验一律走支线分支，验证通过后才合并。

## 稳定版包含的修改

| 功能 | 文件 | 状态 |
|---|---|---|
| 鼠标视角跳变修复 | `mousefix.js` | 实测通过（Chromium 1174298） |
| 分辨率 / 帧率面板 | `display.js` + `index.html` + `server.js` | 实测通过（1080P 渲染 1033×1080，30 帧上限生效，面板可开合） |
| 触屏操控 | `touch.js` + 面板「操控」组 | 自动识别设备，可手动切 自动/键鼠/触屏 |
| 加金币 | 服务端后台 | 已移出客户端：金币由服务端管理后台发放 |

不包含（曾尝试但不成熟，见 `archive/v1-v9-experiments` 分支）：游戏内“+”点击拦截、科技升级修复、
H5 包格式调整、右键手势屏蔽。

## 目录结构

```
patch/game/           覆盖到游戏 game/ 目录
  index.html          入口页：canvas 容器 + 挂载三个脚本
  mousefix.js         Pointer Lock 原始位移 + 异常位移过滤
  display.js          可拖动悬浮按钮 + 分辨率/帧率面板（关卡内自动隐藏）
  cheats.js           加金币动作（供面板调用）
  server.js           离线服务端 + DT2Cheat.gold() + 任务状态标记
patch/README.txt      随游戏分发的说明
tools/build_package.py  按平台格式打包（config.json + game_files/）
tools/make_config.py    生成 config.json（名称/封面/分类/标签）
```

## 构建

原始游戏包（约 480 MB）以 Release 资产的形式挂在标签 **`base`** 下，不打进仓库。

**GitHub Actions（推荐）**：推送 `v*` 标签，或手动 Run workflow：

```
actions → package → Run workflow
  ├─ 下载 base 里的 DeadTrigger2Offline.zip
  ├─ 覆盖 patch/game/*（脚本 + index.html）
  ├─ 生成画质变体 data/files/quality/q0..q3.bin
  └─ 产出 死亡扳机2.zip 并挂到 Release
```

**本地构建**：

```bash
# 1) 解压原始包，得到 DeadTrigger2Offline/game
# 2) 覆盖补丁
cp patch/game/* DeadTrigger2Offline/game/
python tools/make_quality_variants.py DeadTrigger2Offline/game
# 3) 生成配置 + 打包
python tools/make_config.py promo.png config.json
python tools/build_package.py DeadTrigger2Offline/game config.json 死亡扳机2.zip
```

## 目录结构

```
patch/game/           覆盖到游戏 game/ 目录
  index.html          入口页（脚本清单）
  config.js           后台地址（?api= 可覆盖）
  gate.js             登录令牌 + 客户端报错上报
  net.js              云端请求桥接到 POST /api/route
  mousefix.js         鼠标视角跳变修复
  display.js          画质 / 抗锯齿 / 分辨率 / 帧率 / 操控模式面板
  touch.js            触屏模式：关手势、触摸坐标随分辨率缩放
  quality.js          画质档位（4 档）
  lazydata.js         原文件 + 画质 hook
  server.js           浏览器端运行时（服务端兜底）
tools/
  build_package.py    打平台包（config.json + game_files/）
  make_config.py      生成 config.json（名称/封面/分类/标签）
  make_quality_variants.py  生成 4 个画质变体
.github/workflows/package.yml   自动打包
```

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
