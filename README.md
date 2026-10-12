# The Revenge of Rutabaga

Ultimate AI-Powered Game Jam #5 参赛作品（72 小时，主题 PUMPKIN + RUTABAGA）。以撒式俯视房间肉鸽：芜菁甘蓝灯笼人打南瓜头小怪，3 关、每关 5 间房，每关至少 3 场战斗，每清完一间选一扇门（战斗 / 精英 / 宝箱 / 老虎机），赶在午夜前打完，最后打南瓜王。第一管 1500 血打空后恢复 750 血并无敌吼叫 0.8 秒，二阶段再次打空后通关。

技术栈：Phaser 3.90 + Vite + 纯 JavaScript。

## 下载和运行

需要先装 [Node.js](https://nodejs.org/)（20 以上，推荐 LTS）和 Git。

```bash
git clone https://github.com/brain898/rutabaga-vs-pumpkin-king.git
cd rutabaga-vs-pumpkin-king
npm install
npm run dev
```

浏览器打开终端里显示的地址（一般是 http://localhost:5173）。

更新到最新版：在项目目录里 `git pull`，如果 `package.json` 变了再 `npm install`。

## 操作

WASD 移动，鼠标瞄准，左键攻击（长剑按住是三连击），空格翻滚（短暂无敌），右键投掷（斧头），滚轮或 1、2 切换武器，E 使用（老虎机），M 开关声音，ESC/P 暂停（可调音乐与音效音量）。

手机横屏：左摇杆移动，右摇杆拖出死区瞄准并连续攻击，松开停止攻击并保留瞄准方向；Roll 翻滚，Throw 投斧（仅斧头显示），Switch 切武器，Use 使用附近的老虎机或卡牌祭坛，Pause 暂停及调音量。首次 START 尝试全屏和锁定横屏，浏览器不支持时正常继续。电脑可以用 `?touch=1` 强制显示触屏操控。

真机试玩：运行 `npm run dev -- --host`，手机和电脑连接同一 Wi-Fi，打开终端打印的 Network 地址。触屏自动验收运行 `node tools/test/touch/check.mjs`，截图和逐项结果保存在 `tools/test/touch/`；真机摇杆手感、视线遮挡、iOS Safari 声音和帧率需要人工验收。

背景音乐：`public/music/` 里的战斗曲和 Boss 曲，由 `src/core/music.js` 无缝循环播放，怪越靠近越急促；曲目和音量在 `src/config/audio.js`，自检用 `node tools/audio/check-music.mjs`。

## 试玩找 bug 用的网址参数

| 参数 | 作用 |
|---|---|
| `?level=2` | 直接从第 2 关第 1 间开始（1～3） |
| `?boss=1` | 直接进 Boss 房（南瓜王满血） |
| `?boss=15` | 直接进二阶段，血量为最大血量的 15%，播放无敌吼叫；`?boss=50&phase=2` 可看半血二阶段 |
| `?god=1` | 不掉血 |
| `?debug=1` | 显示碰撞框 |
| `?secret=1` | 进隐藏房间（军械库）：武器栏扩成 5 格、全部武器到手；碰上排 / 下排台子换普通版 / 强化版，走到卡牌祭坛按 E 自选卡牌（左键加、右键减、Clear all 清空）；左门去第 1 关，右门去 Boss 房 |

可以组合，例如 http://localhost:5173/?boss=15&god=1 就是「满状态围观狂暴南瓜王」。

浏览器控制台（F12）里有 `__dev`：`__dev.killAll()` 清掉当前房间的怪，`__dev.give('axe')` 拿一把武器，`__dev.run.addPumpkins(20)` 加南瓜，`__dev.goto('treasure')` 直接进一间宝箱房（还有 combat / elite / slots / guard / boss），`__dev.midnight()` 把午夜时钟拨到最后 1 秒，`__dev.perk('jack')` 拿一张行为卡，`__dev.secret()` 从任何画面跳进隐藏房间，`__dev.tuner()` 看数值导入生效没有，`__dev.stepsMix(0.1)` / `__dev.slotMix(0.3)` 边听边调脚步声、老虎机音效的音量。

**专门测南瓜王的**（不用打三关）：

| 命令 | 作用 |
|---|---|
| `__dev.boss()` | 从任何画面跳进 Boss 房，武器和血量保留 |
| `__dev.bossPhase2()` | 直接进二阶段，默认恢复到最大血量的 50%，播放无敌吼叫 |
| `__dev.bossHp(15)` | 南瓜王血量设成 15%，保持当前阶段 |
| `__dev.bossAttack('bomb')` | 强制它出某一招：`charge` 冲撞 / `bomb` 扔南瓜 / `stomp` 践踏 |
| `__dev.restart()` | 重开当前房间（死了、通关了都能一键再来；死了的话血回满） |

## 调数值

数值都在 `src/config/`，有两条导入路径：

**A. 网页测试机**（僵尸 / 吸血鬼 / 女巫 / 武器 / 掉落 / 卡牌）：用[数值测试机](https://pumpkin-tuner.pages.dev)调好后点「导出数值文本」，把整段（含最后一行的 `PT1:...`）粘贴到 `src/config/tuner-paste.js` 的反引号里，保存后刷新游戏。不想动文件就把 `#PT1:...` 接到游戏网址后面（`http://localhost:5173/#PT1:xxxx`），只对这次打开有效。

**B. 本地可视化页**（僵尸 / 南瓜王）：`npm run dev` 之后打开 <http://localhost:5173/tuner.html>，拖滑块直接看推导值（冲刺距离、一轮用时、理论 DPS、各武器击杀耗时、Boss 两阶段出招循环甘特图……）。
定好数之后两种拿走方式：
- 点「生成导入码」→ 粘到 `tuner-paste.js`（和 A 同一条路，可复制分享链接）；
- 点「生成可粘贴的代码片段」→ 直接替换 `monsters.js` 里的 `zomb:` 那行，或按列出的清单改 `boss.js`。

⚠️ 优先级是 **配置文件默认值 → `tuner-paste.js` 的导入码 → 网址 `#PT1:`**，后面的盖前面的。
所以 `tuner-paste.js` 里留着导入码时，它会盖掉你在 `monsters.js` 里手改的 zomb/vamp/witch；南瓜王不在网页测试机的字段表里，只有 B 生成的导入码能带上 `boss`。
导入生效的话，标题画面左下角会显示 `Tuner values loaded (N changes)`，控制台也会打印 `[tuner] 从…导入测试机数值，改动 N 项`。

音效手感的数值在 `src/config/audio.js`：脚步声的音量（`steps.volume`，改 0 就静音）、快慢（`steps.baseRate`，原始素材偏慢，默认加快到 1.3 倍）和随机浮动；老虎机抽奖音效的音量在 `slot.volume`。两个都能在浏览器控制台里边听边调：`__dev.stepsMix(0.05)` / `__dev.slotMix(0.3)`，满意了再把数填回 `src/config/audio.js`。

## 打包

```bash
npm run build    # 输出到 dist/，压成 zip 就能传 itch.io
npm run smoke    # 自动玩一遍主流程并截图（第一次要先 npx playwright install chromium）
```

## 给开发者

- 模块分工、接口、事件、坐标约定：`docs/接口约定.md`
- 各模块的任务说明：`docs/子agent任务卡.md`
- 游戏素材已经处理好放在 `public/assets/`，直接能玩。`npm run assets` 需要本仓库外的原始素材目录（`../../03-素材/`），只有主开发机器上能跑。
- 走路脚步声：`assets-src/audio/` 里的 5 个单步是从一段森林脚步 foley 录音里自动切出来的（`node tools/build-steps.mjs --src <原始 wav>`），
  经过 `npm run assets -- --only-sounds` 同步到 `public/assets/`。游戏里什么时候响由走路动画的落脚帧决定（`src/core/actor-view.js`），
  多快由移速决定（`src/core/steps.js`），所以走路快，脚步又密又脆。
- 结算界面的老虎机音效是合成的，不用素材文件（`src/ui/slot-sfx.js`）：拉杆棘轮、转动的咔哒（卷轴停下就变稀）、三次停下、
  中奖上行三音、三个一样的号角、没中的泄气声。改动后在控制台用 `__dev.slotMix()` 试音量最省事。
- 数值可视化页面 `tuner.html`（只在 `npm run dev` 里能打开，`npm run build` 不会把它打进包里）：僵尸和小怪横向对比、
  僵尸的各武器击杀耗时、南瓜王两阶段的出招循环甘特图、招式伤害 vs 玩家血量。推导公式和 `core/run-state.js`、`core/combat.js` 一致。
