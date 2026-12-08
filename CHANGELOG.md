# CHANGELOG

> 每次合入 `main` 时同步更新本文件与相关文档（见 README「开发约定」）。

## v2.3.2 — 聊天记录按账号存储（2026-12-09）

- 聊天消息只记 `username`（账号）+ 文本 + 时间，不再固化昵称与等级
- 下发时按账号解析**当前**昵称（`fields.NickName` / `nickname`）与等级（`fields.PlayerRank`），
  所以改昵称后历史消息会跟着变
- `setUsrDataList` 写入 `NickName` 时同步账号字段，聊天解析才能取到最新值
- 发消息时把客户端上报的等级记到账号上，作为后续显示的等级来源

## v2.3.1 — 时区修复（2026-12-09）

- **助剂 1 小时显示 9 小时**：客户端把 `EndTime` 当 **UTC** 解析，而服务端写的是本地时间(+8)。
  改为统一按 UTC 存写（`fmtEndTime`/`parseEndTime`），并迁移了存档里已存在的助剂记录。
- **后台聊天时间戳差 8 小时**：聊天按 UTC 存储（`maxDays` 裁剪也依赖 UTC），
  后台展示时用 `localTime()` 转本地时间。

## v2.3.0 — 竞技场排行榜与面板重做（2026-12-09）

**助剂到期**

- 助剂是带 `EndTime` 的 `Equip.Boosters.*` 记录，到期后客户端只隐藏图标，效果仍生效
- 运行时 `sweepBoosters()`：`fullProfile`/`processTimers` 下发前把过期项移回 `Inventory`
- `tools/booster-test.js` 覆盖 过期/未到期/永久/武器不受影响 四种情况

**竞技场成绩与排行榜**

- 结算命令是 `batchCommand`，`missionEnd` 在 `param` 数组子项里（任务 id `Mission.arena_gas.ARENA`）
- 记录 score/kills/waves/time 到 `data/arena.json`；接口 `GET /api/game/arena` **每人只返回最好一局**
- 后台 `/admin` 新增「竞技场成绩」：刷新 / 删除单账号 / 清空，接口带管理员令牌

**悬浮球面板重做**

- 「一行一项」布局：左标签 / 右控件；选项 ≥4 时整行铺开
- 字号体系 12/13/15/17，数字 `tabular-nums`，间距 4pt 栅格
- 竞技场：我的最佳数据条 + 排行榜两列（玩家/分数），自己的行左侧金条
- 页签顺序 画面 → 操作 → 竞技场

**已知限制**：游戏自带「顶级玩家」面板不可用（GPGS 原生层在 WebGL 构建里被剥离）

## v2.2.0 — 触屏重建、音频解耦、目录整理（2026-12-08）

**触屏模拟层按游戏模型重建**

- 逆向结论修正：游戏 C# 层**有**完整触屏代码（`InputDriverTouch`、`PlayerControlsTouch`、
  `JoystickFloating/Fixed`、`GuiOptions`），但 Unity 5.3 WebGL 平台层零调用触摸回调、
  `touchSupported` 恒为 false，`Input.GetTouch` 永远为空 → 只能在页面层翻译
- 输入模型对齐 `PlayerControlsTouch`：leftArea/rightArea 两矩形、浮动/固定摇杆 + 死区、
  左手模式、Y 轴反转、灵敏度；关卡外恢复"单指拖地图 / 双指中点缩放"
- 视角只发 `movementX/Y`；点击走"移光标→按下→隔帧抬起"；开火/瞄准前把光标挪回屏幕中心

**暂停检测**

- 定位到按钮点击音：解码后 PCM 指纹 `5_2_1742779615` / 0.046s 双声道
  （1174 条音频采样 + 77 次点击统计，35/35 命中点击后 ~70ms）
- 进入：点暂停区 → 用点击音确认点中 → 等静默 ≥300ms → 收起按键与摇杆
- 退出：音源起播事件驱动，`dSfx≥1 || dMusic≥1` 即恢复（点击音与内部 ping 已剔除）
- 踩坑记录：自己播的 1 采样静音 ping 被计入 sfx（一次触摸 2~4 个），把恢复判据打穿

**音频模块解耦**

- `audio.js` 只负责解锁与 `decodeAudioData` 接管（386→278 行）
- 新增 `audiodetect.js`：只观测 WebAudio 播放（分类/指纹/计数/起播回调），与解码零依赖
- 静音 ping 改为"每个上下文一生一次"，不再每次手势创建音源

**工程整理**

- `patch/game/` 按功能分目录：`core/` `audio/` `input/` `ui/` `debug/`
- 新增 `tools/touch-smoke.js`：假 DOM 跑完整手势序列，防 `ReferenceError` 这类运行期错误
- 新增 `docs/触屏与暂停检测.md`

**已知限制**：退出暂停后需手动点一下屏幕才能转视角（引擎侧需要一个鼠标按下重新接管）

## v2.1.0 — 安卓音频（2026-12-05）

- 逆向确认：游戏音频是 **MP4(mp42) 容器里的 AAC**；安卓 Chromium WebView 不带 AAC 解码器，
  `decodeAudioData` 一律 `EncodingError`，Unity 拿到空 buffer 后静默播放 → 整局没声音
- 接管 `AudioContext.prototype.decodeAudioData`：原生能解就用原生（桌面有硬件加速），
  失败后改用内置 faad2(wasm) 解码，之后该会话全部走内置
- `mp4aac.js`：拆 `moov/trak/mdia/minf/stbl`、`stsd→esds→ASC`、`stsz/stsc/stco` 取样本表，加 ADTS 头
- 解码结果按内容哈希缓存（64MB），faad2 实例串行使用；2 帧超短音效用 `flush()` 取回采样
- 音频上下文在首次真实手势里 `resume()` 解锁（合成事件不参与）
- 诊断工具移到 `debug/`，按 URL 参数动态加载

## v2.0.0 — 触屏与模块化（2026-12-03）

- **触屏操控**：`touch.js` 在页面层合成鼠标键盘输入
  - 关卡内：左半屏摇杆（合成 WASD）、右半屏拖动转视角、开火/瞄准/换弹，支持多指
  - 关卡外：轻点=点击、拖动=地图平移、双指=缩放
  - 战斗状态由服务端 `GET /api/game/state` 提供，只在该接口返回 `inMission` 时接管手势
  - 当时的判断是"这个 WebGL 包是桌面构建、不含触摸逻辑"——**已在 v2.2.0 修正**：
    游戏层有触屏代码，缺的是引擎支持
- **设置面板模块化**：`ui.js` 提供 `DT2UI.section()` 标准接口，`display.js` 注册「画面」页、
  `controls.js` 注册「操作」页；面板分页签、限高 76vh 可滚动
- **构建**：GitHub Actions 用 Release `base` 里的原始包（6 个分片）现打客户端包

## v1.0.0 — 稳定基线（2026-11-27）

- `mousefix.js`：Pointer Lock 原始位移 + 异常位移过滤，修掉视角跳变
- 分辨率 / 帧率面板：原生 / 自适应 / 1080P / 2K / 4K，帧率上限 30/60/90/120/不限
- 画质档位：逆向 `globalgamemanagers` 得到 4 档（MFLow/MFMedium/MFHigh/MFUltraHigh），
  预生成变体 + `lazydata.js` 在读取时替换；附带抗锯齿开关

## 已移除

- 「＋ 10,000 金币」按钮与 `cheats.js`：金币改由服务端管理后台发放
- 进关卡后补一次右键的"唤醒"逻辑：实测对引擎无效（v2.2.0）
- `debug/touchtest.js`：一次性探针，结论已定（引擎不支持原生触摸）
