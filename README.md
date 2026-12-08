# Dead Trigger 2 — 离线 WebGL 增强补丁

在 [cvan/DT2](https://github.com/cvan/DT2) 那套离线版（Unity 5 + Emscripten）之上补的功能层。
游戏本体（约 457 MB）不进仓库，这里只放改动过的脚本、打包工具和文档。

原始包挂在 Release `base` 下（拆成 6 个 80 MB 分片）。

## 功能一览

| 功能 | 文件 | 说明 |
|---|---|---|
| 鼠标视角跳变修复 | `input/mousefix.js` | Pointer Lock 原始位移 + 异常位移过滤（Chromium 1174298） |
| 触屏模拟层 | `input/touch.js` + `input/controls.js` | 引擎层不支持触摸（见下），在页面层把触摸翻译成 WASD / movementX / 鼠标点击；按游戏 `PlayerControlsTouch` 的左右区模型组织 |
| 画面设置 | `ui/display.js` + `ui/quality.js` + `ui/ui.js` | 分辨率、帧率上限、画质 4 档、抗锯齿、全屏 |
| 安卓音频 | `audio/audio.js` `audio/mp4aac.js` `audio/aac-decoder.js` | 音频是 MP4 里的 AAC，安卓 WebView 没有解码器；用内置 faad2 接管 `decodeAudioData` |
| 竞技场成绩 | `ui/arena.js` + 服务端 | 记录每局死亡竞技场成绩，排行榜取每人最好一局（悬浮球 → 竞技场） |
| 助剂到期 | 服务端 `runtime` | 助剂记录到期后自动收回，避免加成长期生效 |
| 声音检测 | `audio/audiodetect.js` | 观测 WebAudio 的播放（分类/指纹/计数），供暂停判定使用，与解码解耦 |
| 服务器桥接 | `core/config.js` `core/gate.js` `core/net.js` `core/server.js` | 登录令牌、云端请求转到 `POST /api/route`、云命令本地实现 |

金币由服务端管理后台发放，客户端不再提供加金币入口。

## 目录结构

```
patch/game/
  index.html           入口页（脚本顺序决定模块加载时机）

  core/                启动与桥接
    config.js          运行配置
    net.js             请求拦截/改写
    gate.js            登录令牌注入、客户端报错上报
    server.js          云命令本地实现（存档等）
    lazydata.js        数据文件懒加载 + 预生成资源选择

  audio/               音频
    audio.js           解锁 + decodeAudioData 接管（MP4/AAC → faad2）+ 缓存
    audiodetect.js     声音检测（分类/指纹/计数/起播回调），与解码解耦
    mp4aac.js          纯函数：MP4(mp42) → ADTS
    aac-decoder.js     faad2 wasm（第三方，Apache-2.0）

  input/               输入
    touch.js           触屏模拟层 + 暂停检测
    controls.js        「操作」设置页
    mousefix.js        鼠标视角跳变修复

  ui/                  界面与画质
    ui.js              悬浮球面板 + 关卡状态事件
    arena.js           「竞技场」页签：我的最佳 + 排行榜
    display.js         分辨率/帧率「画面」设置页
    quality.js         画质档位

  debug/               调试工具（按 URL 参数动态加载，正常游玩不加载）
    touchdebug.js      触屏与暂停判定事件面板（可折叠）
    audiodiag.js       音频状态面板 + 测试音
```

## 各功能怎么工作

**鼠标视角跳变**：构建里调用的是无参 `requestPointerLock()`，Chrome 会对位移套上系统鼠标加速曲线，
高回报率鼠标会产生异常大的 `movementX/Y`。补丁改成 `requestPointerLock({unadjustedMovement:true})`，
不支持时回退，并丢弃单次超过 600px 的位移。

**分辨率 / 帧率**：Unity 的渲染尺寸取自 canvas 的 CSS 尺寸。补丁给容器套 CSS `zoom` 放大布局尺寸，
Unity 就按更大分辨率渲染，浏览器再缩回窗口；关键是把鼠标事件的
`clientX/clientY/movementX/movementY` 按同倍率一起放大，否则点击/瞄准会偏移。
档位：原生 / 自适应 / 1080P / 2K / 4K；帧率 不限 / 60 / 90 / 120 / 30。

**画质档位**：构建里烘焙了 4 档（MFLow / MFMedium / MFHigh / MFUltraHigh），Unity 启动时读一次
`globalgamemanagers` 的 `m_CurrentQuality`，之后不能热切换。所以 `tools/make_quality_variants.py`
生成 `data/files/quality/q0..q3.bin`（只改 1 字节），`ui/quality.js` 读用户选择并暴露
`__dt2QualityUrl()`，`core/lazydata.js` 在读取时替换对应变体 → 换档需重开页面。
抗锯齿是 WebGL 上下文属性，同样要重开；`quality.js` 在 Unity 创建上下文前接管 `getContext`。

**安卓音频**：APK 侧音频是 MP4 容器里的 AAC，安卓 WebView 的 `decodeAudioData` 不支持。
`audio.js` 接管 `decodeAudioData`，用 `mp4aac.js` 拆 MP4 → 拼 ADTS → `aac-decoder.js`（faad2 wasm）解码，
再包成 AudioBuffer 返回；解码结果按内容哈希缓存。原生能解时直接走原生。

**声音检测**：`audiodetect.js` 包装 `AudioBufferSourceNode.prototype.start/stop`，按
时长/循环/重播特征把播放分成 音效 / 音乐 / 点击音 / 内部静音 ping 四类，并给出"最近一次真实游戏声音"的时间。
它只看已解码的 AudioBuffer，不依赖 `audio.js`，两者可独立替换。

**触屏**：Unity 5.3 的 WebGL 平台层没有接触摸（`_emscripten_set_touchstart_callback` 只有定义、零调用），
`Input.GetTouch` 恒为空，但游戏 C# 侧其实带完整触屏代码（`InputDriverTouch`、`PlayerControlsTouch`、
`JoystickFloating/Fixed`）。引擎不给数据，只能在页面层翻译：左区摇杆合成 WASD，右区拖动发 `movementX/Y`，
轻点走"移光标→按下→隔帧抬起"的点击合成。细节见 [docs/触屏与暂停检测.md](docs/触屏与暂停检测.md)。

## 设置面板的接口规范

面板本身只认「页签 → 设置项」，功能模块不碰 DOM，只注册数据：

```js
DT2UI.section({
  id: 'video',
  title: '画面',
  items: [
    { id: 'res', type: 'segmented', title: '分辨率',
      options: [['native','原生'], ['1080','1080P']],
      value: function () { return cfg.res; },
      onSelect: function (v) { cfg.res = v; applyResolution(); },
      note: '重开页面后生效' },

    { id: 'sens', type: 'range', title: '灵敏度', min: 0.2, max: 3, step: 0.05, unit: '×',
      value: function () { return sens; },
      onInput: function (v) { sens = v; } },

    { id: 'msaa', type: 'toggle', title: '抗锯齿',
      value: function () { return cfg.msaa; },
      onToggle: function (on) { cfg.msaa = on; } },

    { id: 'fs', type: 'button', text: '全屏', onClick: function () { toggleFullscreen(); } },

    { id: 'status', type: 'note', domId: 'dt2-status', text: function () { return '当前帧率：--'; } },
  ],
});
```

约束：

- 面板宽度固定 264px、最大高度 76vh、可滚动，**每个设置项自己不要超过一行按钮**
- `value()` 必须同步返回，不要在里发请求
- 点击后默认整块重渲染；需要保留滚动位置时把 `refresh` 设为 `false`
- 关卡状态统一由 `ui.js` 轮询 `GET /api/game/state`，其它模块用 `DT2UI.inMission()` 读取

## 调试与日志

| URL 参数 | 作用 |
|---|---|
| `?touchdebug` | 触屏面板：位移统计、声音计数、暂停判定事件（可折叠） |
| `?audiodiag` | 音频面板：上下文状态、解码统计、测试音 |
| `?touchnative` | 完全不合成输入，用来验证引擎本身认不认触摸 |
| `?rearm` | 退出暂停后自动补一次点击（实验，尝试免去手动点一下） |
| `/admin` → 竞技场成绩 | 查看/删除成绩，验证去重与回退 |

调试代码统一放 `patch/game/debug/`，文件名与参数同名，`index.html` 按参数动态注入。
功能模块只通过 `window.DT2Audio`（解码）/ `window.DT2Sound`（声音检测）/ `window.DT2Input`（输入）暴露状态。

需要离线分析时，客户端会把采样上报到服务端两个独立文件（与游戏日志分开）：

```
POST /api/touch-log  → data/touch.log   暂停判定的关键节点
POST /api/audio-log  → data/audio.log   音频采样（A）与合成点击（C），按时间戳对齐
```

采样仅在带 `?touchdebug` / `?audioasm` 时启用。

## 已知问题

- **退出暂停后需要手动点一下屏幕才能转动视角。** 摇杆/开火不受影响，只有鼠标视角。
  实测 `look` 事件已发出（计数在涨）但画面不动，手动点一下即恢复 —— 引擎需要一个鼠标按下来重新接管视角，
  `?rearm` 是为绕过它做的实验开关。
- 分辨率档位依赖 CSS zoom，超宽屏/多显示器切换未充分验证；异常时选“原生”恢复。
- 金币与 HUD 数字之间有一次同步延迟（等下一次 `playerSynchro`）。
- 科技升级（`productionUpgrade`）仍是原版逻辑，表现待验证。
- **游戏自带的「顶级玩家」排行榜不可用**：它由 Google Play Games 驱动，WebGL 构建里插件原生层
  在打包时被剥离（asm 导入表无任何插件符号），面板会一直停在「正在获取排行榜」。
  排行榜改由悬浮球「竞技场」页签提供，数据来自服务端记录。

## 开发约定

**分支**

- `main`：只放实测通过的改动，合并前跑一遍下面的验证清单
- `feat/<主题>` / `experiment/<主题>`：未验证的改动，提交信息写清“未验证 + 复现步骤”
- `archive/*`：历史快照，只读

提交信息格式：`<范围>: <做了什么>`，正文写验证方式与结果。

**文档同步（合入 main 的必须项）**

改动不更新文档，视为没做完。对照表：

| 改动类型 | 要同步的内容 |
|---|---|
| 新增 / 删除功能 | 本 README「功能一览」+ `CHANGELOG.md` |
| 拆分 / 移动文件 | 本 README「目录结构」，以及引用旧路径的文档 |
| 判定逻辑、参数变化 | 对应 `docs/` 文档 + `CHANGELOG.md` |
| 新增调试参数或日志 | 本 README「调试与日志」 |
| 新增已知限制 | 本 README「已知问题」 |

文档索引：[README](README.md) · [CHANGELOG](CHANGELOG.md) · [触屏与暂停检测](docs/触屏与暂停检测.md)

**脚本缓存**

服务端对静态文件发 `Cache-Control: no-store`，脚本改了刷新即生效；`index.html` 里的
`?v=...` 是早期做法，保留但不再是必需。**不要用旧模板覆盖 `index.html`**（历史上因此退回旧版本号导致过登录失败）。

**改完输入/音频脚本先跑冒烟测试**

```bash
node tools/touch-smoke.js
```

用假 DOM 跑完整手势序列（关卡外点按/拖动、关卡内视角/摇杆、暂停键、菜单态点击与拖动、退出），
运行期 `ReferenceError` 这类静态检查抓不到的问题会在这里暴露。

**验证清单（合并到 main 前）**

- [ ] 标题页能进，藏身处能进，任务能开始
- [ ] 悬浮球能拖动、能开合，进关卡后隐藏
- [ ] 画面：切 1080P 后变清晰，点击位置正确（不偏移、不点不动）
- [ ] 画面：帧率上限生效（面板读数）
- [ ] 音频：安卓上枪声/音乐正常，不静音
- [ ] 触屏：摇杆前后左右正确，视角可转，开火/换弹/瞄准可用
- [ ] 触屏：暂停 → 按键与摇杆收起 → 继续后恢复
- [ ] 触屏：关卡外可拖地图、双指可缩放（不跳）
- [ ] 鼠标：转视角平滑，长时间移动不跳变

## 打包成 H5 游戏包

```bash
python tools/make_config.py [封面图.png]   # 生成 config.json
python tools/make_quality_variants.py      # 生成画质变体（可选）
python tools/build_package.py              # 生成 死亡扳机2.zip
```

包结构对齐 `斗地主.zip`：根目录 `config.json` + `game_files/`。

## 补丁包含的桥接脚本

`patch/game/core/` 里除功能脚本外，还带连服务器必需的三件套（与 `dt2-lan-server/client/` 同源）：

| 文件 | 作用 |
|---|---|
| `config.js` | 后台地址（`?api=http://...` 可覆盖） |
| `gate.js` | 登录令牌、客户端报错上报 |
| `net.js` | 把所有云端请求桥接到 `POST /api/route` |

少了 `gate.js` 客户端拿不到 token，`/api/route` 会 401，游戏里表现为「Facebook 登录失败」。

游戏内容版权归 MADFINGER Games 所有，本仓库仅存放私人使用的修改。
