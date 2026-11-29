# CHANGELOG

## v1.0.0 — 稳定基线（2026-11-27）

从原始游戏包 `DeadTrigger2Offline.zip` 重新构建，只保留实测通过的三项改动：

- `mousefix.js`：Pointer Lock 原始位移修复 + 异常位移过滤
- `display.js`：可拖动悬浮按钮 + 分辨率（原生 / 自适应屏幕分辨率 / 1080P / 2K / 4K）+ 帧率上限
  （不限 / 60 / 90 / 120 / 30），关卡内自动隐藏
- `cheats.js` + `server.js`：面板“＋ 10,000 金币”，`DT2Cheat.gold()` 直接加存档金币

验证：标题页→藏身处正常；面板可开合；渲染读数随档位变化；金币 10 → 10,010 且 HUD 刷新。

## 未合并的实验（见 branch `archive/v1-v9-experiments`）

- 游戏内“+”点击拦截（命中区、`?golddebug`、任务状态判定）——坐标耦合太脆，放弃
- 科技升级修复（`productionUpgrade` 支持装备 ID、队列改挂工位、防重复扣费）——参数语义未确认
- H5 包格式调整（`game_type`、数字字段、去 `?v=` 查询串、viewport meta）——平台侧未复测
- 右键手势屏蔽（`contextmenu`/`auxclick` 等）——未实测

这些代码仍保留在归档分支里，验证后可选择性合回。

## feat/quality-settings（未合并，待实测）

- 逆向 `globalgamemanagers`：发现 4 档画质（MFLow/MFHigh/MFMedium/MFUltraHigh），默认 `m_CurrentQuality=0`
- 新增画质选择：预生成 4 个变体（只改 1 字节），lazydata 在读取时替换
- 新增抗锯齿开关（WebGL 上下文 `antialias`，需重开页面）
- 修复：分辨率缩放把 `movementX/Y` 也乘了倍数，指针锁定下视角灵敏度会随档位翻倍
