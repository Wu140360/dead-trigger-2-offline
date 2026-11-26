# Dead Trigger 2 — 离线 WebGL 汉化/增强补丁

把 2017 年的 Dead Trigger 2 浏览器版（Unity 5 + Emscripten）跑成本地离线游戏，并在页面层补齐
鼠标手感、画面设置和内购。

游戏本体（约 880 MB）不放在仓库里，这里只保存改动过的页面脚本、打包工具和说明，方便对比版本。

## 目录

```
patch/game/            需要覆盖到游戏 game/ 目录的文件
  index.html           入口页：挂载 mousefix / display / cheats
  mousefix.js          Pointer Lock 原始位移（修复视角跳变）+ 异常位移过滤
  display.js           分辨率 / 帧率面板（暂停时出现，F2 呼出）
  cheats.js            金币“+”拦截，点击直接加金币
  server.js            离线服务端；新增 DT2Cheat.gold() 与最近登录用户记录
patch/README.txt       随游戏发布的说明
tools/build_package.py 按平台格式打包（config.json + game_files/）
tools/make_config.py   生成 config.json（名称、封面、分类、标签）
```

## 应用方式

1. 解压游戏包，得到 `DeadTrigger2Offline/game/`。
2. 把 `patch/game/*` 覆盖进去。
3. 用 `start.bat`（Windows）或 `./start.sh` 启动，浏览器打开 `http://127.0.0.1:8642/`。

## 各项改动的原理

### 1. 视角跳变（mousefix.js）

Unity WebGL 通过 Pointer Lock 取相对位移。构建里调用的是无参 `requestPointerLock()`，
Chrome 默认把位移套上系统鼠标加速曲线，高回报率鼠标会出现异常大的 `movementX/Y`
（Chromium bug 1174298），表现为“一直移动鼠标时视角突然跳一下”。

补丁改成 `requestPointerLock({unadjustedMovement: true})`，并在不支持时自动回退；另外把单次
事件里超过 600 px 的位移直接丢掉（物理上不可能，属于浏览器伪影）。

同一个文件里还压掉了右键的默认行为（`contextmenu`、中键自动滚动、选择拖拽），否则右键瞄准容易
被浏览器菜单或鼠标手势插件抢走。手势插件在页面之前就拿走了按键，只能在该页面上关掉插件。

### 2. 分辨率与帧率（display.js）

Unity 的渲染尺寸来自 canvas 的 CSS 尺寸。Windows 显示缩放 150% 时，1080p 屏幕的 CSS 尺寸只有
1280×720，游戏就按 720p 渲染再被浏览器放大。

做法：给 canvas 的容器套一个 CSS `zoom`（例如 1/1.5），布局尺寸变成 1920×1080，Unity 随之按
1080p 渲染，浏览器再缩回窗口大小显示。**关键的配套改动**是把鼠标事件的 `clientX/clientY/
movementX/movementY` 按同一倍率放大，否则游戏内部的点击/瞄准会整体偏移（这就是第一版“按钮全点不了”
的原因）。

档位：

- **原生**——完全不改，游戏按窗口 CSS 尺寸渲染
- **自适应屏幕分辨率**——按 `devicePixelRatio` 渲染（150% 缩放的 1080p 屏 → 1920×1080）
- **1080P / 2K / 4K**——按固定高度渲染，宽度按窗口比例

帧率：Unity 的主循环在 `requestAnimationFrame` 上，若游戏要求低帧率，emscripten 会改成
`setTimeout` 或按 `timingValue` 跳帧；补丁统一改回 rAF，并把 `timingValue` 置 1，再按用户选择的
上限做时间片跳帧。

界面：右上角一个**可拖动**的圆形按钮（位置记在 localStorage），点一下展开面板；按钮和面板在关卡内
（指针锁定或 `inMission`）会自动隐藏，不会挡住游戏。面板里同时有“＋10,000 金币”。F2 也能开关面板。

### 3. 金币（cheats.js + server.js）

金币计数器旁边的“+”原本跳转到 Madfinger 支付页，离线环境下页面是空的。这个按钮是 Unity 编译进
包里的 UI 元素，C# 的回调没法从网页侧替换，所以补丁在**事件捕获阶段把落在该按钮上的这一下点击
吃掉**：事件不再传给 Unity（支付页不弹），同时给存档加 10000 金币并提示 —— 对玩家来说就是这个
按钮变成了“加金币”。

只处理金币这一个“+”，金钱的“+”保持原样（仍打开购买金子页）。

命中区是一个贴合“+”图标的小方框（距右边缘 0.1188H，半宽 0.022H，纵向 0.008–0.052H；H 为画布
高度）。坐标是直接从 499×522 的 1:1 截图上量的：金币“+”中心在 (437, 9)，即 62/522 = 0.1188H。
用 H 而不是 W，是因为实测 UI 按高度缩放（499×522 下偏移 62 px，正好等于 90.4 × 522/720）。

拦截只在藏身处生效：任务中鼠标会被锁定；`server.js` 用 `missionStart` 置位，`missionEnd`、
`onlineStatusSet(Hideout)` 以及所有只会在藏身处出现的命令（`playerSynchro`、`production*`、
`trans*`、`storage*`、`questClaimRewards`）都会复位，避免中途退出任务后标记卡死导致金币失效。

排查：`index.html?golddebug` 会在点击顶部区域时弹出一行“点击 x,y / 画布 W×H 命中|未命中”，
如果某台机器上点“+”没反应，把这行内容发回来就能直接校准。

金币改的是离线服务端存档，界面数字要等下一次 `playerSynchro` 才刷新（打开世界地图、进出任务或
刷新页面）。

## 打包（H5 游戏包）

参照 `真死神VS火影绊_H5游戏包.zip` 的结构：

```
config.json          name / cover_path / category_id / sort_order / is_hidden /
                     is_landscape / tag / game_type="H5"
game_files/          index.html + 全部资源（相对路径，可放在任意子目录下托管）
```

几点和第一版的差别，都是平台加载失败的可能原因：

- 必须有 `"game_type": "H5"`，否则平台不按网页游戏启动。
- `category_id`/`sort_order`/`is_hidden`/`is_landscape` 用数字（和参考包一致）。
- `index.html` 去掉了 `?v=xxxx` 版本查询串：部分静态服务器会把查询串当文件名的一部分返回 404。
- 补上了 `viewport` / `screen-orientation` / `x5-*` 等 H5 包通用 meta，内嵌 WebView 里不会按
  980px 排版。

## 版本

- v1 鼠标视角跳变修复（mousefix.js）
- v2 画面设置面板、金币拦截、按平台格式打包
- v3 右键瞄准不再触发浏览器手势；设置面板改为仅 F2 打开；按 H5 游戏包格式重打包（game_type、
  数字字段、去查询串、补 meta）
- v4 金币命中区缩成两个贴合“+”的小方框，并且只在藏身处生效（关卡内不再触发）
- v5 只拦截金币“+”，金钱“+”保持原样
- v6 修复任务标记卡死导致金币失效；按 1:1 截图重新校准命中区；新增 ?golddebug
- v7 设置与加金币合并为一个可拖动悬浮按钮，关卡内自动隐藏；分辨率档位改为 原生 / 自适应屏幕
  分辨率 / 1080P / 2K / 4K

## 已知问题

- 分辨率预设依赖 CSS zoom，未在超宽屏/多显示器切换下充分验证；异常时按 F2 选“自动”即可恢复。
- 金币到账与 HUD 刷新之间有延迟（见上）。
- 游戏内设置界面是 Unity 编译产物，无法直接往里加控件；面板改为“暂停时出现”，不额外挂常驻按钮。

游戏内容版权归 MADFINGER Games 所有，本仓库仅存放私人使用的修改。
