# CHANGELOG

## v2.1.0 — 安卓音频（2026-12-05）

- 逆向确认：游戏音频是 **MP4(mp42) 容器里的 AAC**；安卓 Chromium WebView 不带 AAC 解码器，
  `decodeAudioData` 一律 `EncodingError`，Unity 拿到空 buffer 后静默播放 → 整局没声音
- 接管 `AudioContext.prototype.decodeAudioData`：原生能解就用原生（桌面有硬件加速），
  失败后改用内置 faad2(wasm) 解码，之后该会话全部走内置
- `mp4aac.js`：拆 `moov/trak/mdia/minf/stbl`、`stsd→esds→ASC`、`stsz/stsc/stco` 取样本表，加 ADTS 头
- 解码结果按内容哈希缓存（64MB），faad2 实例串行使用；2 帧超短音效用 `flush()` 取回采样
- 音频上下文在首次真实手势里 `resume()` + 空缓冲解锁（合成事件不参与）
- 诊断工具移到 `debug/`，按 URL 参数动态加载


## v2.0.0 — 触屏与模块化（2026-12-03）

- **触屏操控**：`touch.js` 在页面层合成鼠标键盘输入（这个 WebGL 包是桌面构建，不含触摸逻辑）
  - 关卡内：左半屏浮动/固定摇杆（合成 WASD）、右半屏拖动转视角、开火/瞄准/换弹按钮，支持多指同时操作
  - 关卡外：轻点=点击、拖动=地图平移、双指=缩放（合成滚轮）
  - 战斗状态由服务端 `GET /api/game/state` 提供，只在该接口返回 `inMission` 时接管手势
- **设置面板模块化**：`ui.js` 提供 `DT2UI.section()` 标准接口
  - `display.js` 只注册「画面」页（画质 / 抗锯齿 / 分辨率 / 帧率 / 全屏）
  - `controls.js` 只注册「操作」页（操控方式 / 摇杆样式 / 按键位置）
  - 面板分页签、限高 76vh 可滚动，横屏不再截断
- **构建**：GitHub Actions 用 Release `base` 里的原始包（6 个分片）现打客户端包

## v1.0.0 — 稳定基线（2026-11-27）

- `mousefix.js`：Pointer Lock 原始位移 + 异常位移过滤，修掉视角跳变
- 分辨率 / 帧率面板：原生 / 自适应 / 1080P / 2K / 4K，帧率上限 30/60/90/120/不限
- 画质档位：逆向 `globalgamemanagers` 得到 4 档（MFLow/MFMedium/MFHigh/MFUltraHigh），
  预生成变体 + `lazydata.js` 在读取时替换；附带抗锯齿开关

## 已移除

- 「＋ 10,000 金币」按钮：金币改由服务端管理后台发放
- `cheats.js`：随按钮一起删除
