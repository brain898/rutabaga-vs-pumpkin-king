# The Revenge of Rutabaga

Ultimate AI-Powered Game Jam #5 参赛作品（72 小时，主题 PUMPKIN + RUTABAGA），赛后在 `overhaul` 分支做大改造。

俯视角房间肉鸽：最后一盏芜菁甘蓝灯笼 Swede 去夺回万圣夜。四章，每章 8 间房，进章先看整张分岔路线图（战斗 / 精英 / 宝箱 / 老虎机 / 商店 / 救援 / 挑战 / 篝火），每章末尾是守门首领，最后是南瓜王。前三章各救出一位被关起来的老灯笼，三位都救出来才看得到真结局。死亡或通关都会把「灯火」带回地窖营地，买永久升级；通关一次后可以开午夜模式（原来 jam 版每间房 30 秒的午夜时钟，加高难度）。

技术栈：Phaser 3.90 + Vite + 纯 JavaScript。

## 月夜试玩版

本机双击 `play.cmd`，浏览器会打开已构建的游戏。关闭命令窗口即可停止。存档按浏览器和网址隔离。改源码后用 `npm run build` 更新试玩版。

每章字卡后会自动显示路线图。点「进入房间」或按回车开始战斗。战斗中打开路线图会暂停，按 Tab、Esc 或点「关闭地图」返回。

吸血鬼和烛蛾咬人前，金圈会向外扩到红圈。快重合时按空格，翻滚中按右键，落地就能反击。脚下蓝弧是翻滚冷却，金弧是剩余必暴时间。

每次完美闪避获得 1.6 秒必暴和 20 点基础灯火。同一房间从第二次连续成功起刷新当前武器特技，飞斧会直接回手。第三次及以后每次再加 12 点基础灯火。受伤、翻滚落空或换房会中断连锁。一滚最多计一次。

构建后可用 `node tools/check-night.mjs` 验证五把武器、咬击判定、反击、路线图和环境声切换。声音专项用 `node tools/audio/check-music.mjs` 和 `node tools/audio/check-sfx.mjs`。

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

WASD 移动，鼠标瞄准，左键攻击（长剑按住是三连击），右键武器特技，空格翻滚（短暂无敌，翻滚躲过一次攻击 = 完美翻滚：子弹时间 + 必定暴击），Q 灯笼大招（灯火满了才能放），滚轮或 1、2 切换武器，E 使用（商店、篝火、老虎机、刻字石），按 Tab 或点右上角「地图」查看路线图，M 开关声音，ESC/P 暂停（可调音乐与音效音量）。

武器特技：长剑突刺、弓穿心箭、斧头回旋投掷、大锤震地、法杖咒环。篝火房和商店可以「雕刻」武器（每把两条路线二选一，+15% 伤害），宝箱房和老虎机出的强化版随机带一条。

行为卡分火、根、种子、灯四个流派，同一流派拿满 3 张触发套装效果（卡面上有「FIRE 1/3」这样的标签）。

手机横屏时，左右摇杆和战斗按钮在画面两侧的黑边。左摇杆移动，右摇杆拖出死区瞄准并连续攻击，松开停止攻击并保留瞄准方向；Roll 翻滚，Switch 切武器，Use 使用附近可交互的东西，点画面右上角「地图」看路线图，Lantern 放灯笼大招，Pause 暂停及调音量。Skill 是武器特技：按住拖动选择方向，松手放出；斧头以外轻点也能直接放，斧头轻点或拖回中心会取消。首次 START 尝试全屏和锁定横屏，浏览器不支持时正常继续。电脑可以用 `?touch=1` 强制显示触屏操控。

新版黑边布局与飞斧多点触摸验收：`node tools/1012-mobile-controls-test.mjs`；可把线上 URL 作为参数传入。结果及截图在 `tools/test/mobile-controls-local/` 或 `tools/test/mobile-controls-live/`。真机手感仍需人工试玩。

真机试玩：运行 `npm run dev -- --host`，手机和电脑连接同一 Wi-Fi，打开终端打印的 Network 地址。触屏自动验收运行 `node tools/test/touch/check.mjs`，截图和逐项结果保存在 `tools/test/touch/`；真机摇杆手感、视线遮挡、iOS Safari 声音和帧率需要人工验收。

恢复原版两首背景音乐。普通房和休息房沿用原战斗曲，南瓜王房切换到原首领曲，标题与营地只保留环境声。敌人靠近时只调强弱，保持音高。田野、炉火和地窖环境声跟随场景切换，音量随音效调节。混音参数在 `src/config/audio.js`。

## 试玩找 bug 用的网址参数

| 参数 | 作用 |
|---|---|
| `?level=2` | 直接从第 2 关第 1 间开始（1～4） |
| `?boss=1` | 直接进 Boss 房（南瓜王满血，先放登场对白，空格跳过） |
| `?boss=15` | 直接进二阶段，血量为最大血量的 15%，播放无敌吼叫；`?boss=50&phase=2` 可看半血二阶段 |
| `?god=1` | 不掉血 |
| `?debug=1` | 显示碰撞框 |
| `?secret=1` | 进隐藏房间（军械库）：武器栏扩成 5 格、全部武器到手；碰上排 / 下排台子换普通版 / 强化版，走到卡牌祭坛按 E 自选卡牌（左键加、右键减、Clear all 清空）；左门去第 1 关，右门去 Boss 房 |

可以组合，例如 http://localhost:5173/?boss=15&god=1 就是「满状态围观狂暴南瓜王」。

带上面任何一个参数开的局都不写局内存档，也不会清掉已有的存档。

浏览器控制台（F12）里有 `__dev`：`__dev.killAll()` 清掉当前房间的怪，`__dev.give('axe')` 拿一把武器，`__dev.run.addPumpkins(20)` 加南瓜，`__dev.goto('treasure')` 直接进一间宝箱房（还有 combat / elite / slots / shop / rest / rescue / challenge / guard / boss），`__dev.run.mode = 'midnight'` 之后进的战斗房有午夜时钟，`__dev.midnight()` 把时钟拨到最后 1 秒，`__dev.run.addLantern(100)` 灌满灯火，`__dev.perk('jack')` 拿一张行为卡，`__dev.secret()` 从任何画面跳进隐藏房间，`__dev.tuner()` 看数值导入生效没有，`__dev.stepsMix(0.1)` / `__dev.slotMix(0.3)` 边听边调脚步声、老虎机音效的音量。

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

音效手感的数值在 `src/config/audio.js`：脚步声的音量（`steps.volume`，改 0 就静音）、快慢（`steps.baseRate`，原始素材偏慢，默认加快到 1.12 倍）和随机浮动；老虎机抽奖音效的音量在 `slot.volume`。两个都能在浏览器控制台里边听边调：`__dev.stepsMix(0.05)` / `__dev.slotMix(0.3)`，满意了再把数填回 `src/config/audio.js`。

## 打包

```bash
npm run build    # 输出到 dist/，压成 zip 就能传 itch.io
npm run smoke    # 自动玩一遍主流程并截图（第一次要先 npx playwright install chromium）
```

构建后会自动压缩 `dist/` 中的图片，并更新素材清单。PNG 使用无损 WebP，尺寸、透明像素和动画帧保持不变，`public/` 原图保留。带内容哈希的图片可在 Pages 上长期缓存。

启动时先加载首页与开场故事，其余素材由独立场景后台加载，剧情播放期间也会继续下载。提前跳过剧情时会显示剩余加载进度，下载失败可点击或按 Enter 重试。战斗音乐在游戏图片准备好后预取，Boss 音乐进入 Boss 房时加载。

加载验证：`node tools/1012-loading-test.mjs` 检查提前跳过和下载失败重试；`node tools/1012-load-check.mjs` 在模拟 8 Mbps、80 ms 网络下测量冷启动，结果保存到 `tools/test/`。

## 大改造第一期（overhaul 分支）

新增的模块：

- `src/config/actions.js`：武器特技、灯笼大招、完美翻滚、精英词缀、雕刻的数值
- `src/config/meta.js`：灯火结算、营地升级、开局解锁的武器、午夜模式倍率
- `src/config/story.js`：角色、章节字卡、救援对话、首领登场对白、刻字石、两个结局，全部英文
- `src/core/route.js`：整关路线图 `genMap`；`src/core/save.js`：localStorage 存档（`__dev` 没有清存档的命令，控制台 `localStorage.removeItem('rutabaga.save.v1')`）
- `src/core/lantern.js`：灯笼大招、完美翻滚、子弹时间；`src/core/affixes.js`：精英词缀、守门首领
- `src/room/specials.js`：篝火、商店、救援笼子、刻字石、按 E 交互
- `src/ui/story.js`（对话框、章节字卡）、`map.js`（路线图）、`choices.js`（篝火 / 雕刻）、`cellar.js`（地窖营地）

流程：标题 → 第一次玩放开场故事后直接开局，之后进地窖营地 → 出发 → 每章第一间先放章节字卡 → 首领房先放登场对白 → 死亡或通关结算灯火 → 回营地。

## 大改造第二期（美术）

新角色原图在 `03-素材/1105-改造美术/`：`原始出图/` 是接口直出的绿底图，`定稿/` 是去底后的立绘和四宫格，build-assets 从 `定稿/` 读（ACTORS 和 ANIM_OVERRIDE_DIRS 里都登记了）。出图提示词和问题记录在同目录的 `出图记录.md`。

- `tools/1105-chroma-key.mjs`：去绿底。只从画布边缘做连通填充，不会抠掉角色身上的蓝绿叶子；`--align-feet` 把四宫格四帧的脚底挪到同一基线
- `tools/1105-check-sprites.mjs`：原图验收（四角透明、每格一个主体、不跨格、脚底基线）
- 伙伴：`neep`、`mangel`、`wick`，立绘 + `_idle` 待机。CAST 的 `scale` 是站在营地和笼子里相对主角的身高
- 守门首领：`warden`（第 1 章，僵尸冲撞 AI）、`hexmother`（第 2 章，女巫远程 AI），立绘 + `_walk`、`_walk_side`、`_attack`。levels.js 里 champion 的 `texture` 指定首领用哪张图，有它就不再按词缀染色。攻击四宫格的帧序跟随沿用的 AI：warden 是后仰蓄力、冲出、全速冲撞、撞墙坐地；hexmother 是举灯、蓄力、甩出、收势
- 横图：`cellar_bg`（营地背景）、`chapter_1`～`chapter_4`（章节字卡底图，1536×1024，不去底），在 GROUNDS 里登记。chapter_3 和 chapter_4 分别是第三章 The Candle Mill 和第四章 Manor
- 第 4 章（批次 4）：第三关插入 The Candle Mill，庄园顺延为第四关，第四关不设救援房（route.js 在 RESCUES 没有这一关的伙伴时不摆）。新地面 `ground_level4` 以第三关三面门洞版为参考改的，门洞、灯柱坐标沿用 ground_level3。守门首领 Wax Miller（怪物 id `miller`，图 waxmiller）是专门的震地 AI（enemies/wax-miller.js）：逼近、举磨盘蓄力亮红圈、砸地出冲击波并溅出减速蜡池、收势硬直；新小怪 `drip` 蜡滴（图 waxdrip，沿用僵尸冲撞，冲撞停下时留减速蜡池，蜡池在 core/affixes.js 的 ctx.dropWax）、`moth` 蜡烛蛾（图 candlemoth，沿用吸血鬼）。Zombie、Vampire 构造函数多了 type 参数，子类只换 id

## 局内存档和中文

- **局内存档**（`src/core/run-save.js`）：每走进一间房把本局状态写进 localStorage（`rutabaga.run.v1`），关掉游戏再打开，标题画面的大按钮变成「继续」，从存档那间房门口重打（血量、南瓜都是进门时的）。死亡、通关、开新局时清掉。标题上的「重新开始」要点两下才放弃存档；暂停菜单的「回到标题」不会丢存档。局外进度（灯火、营地升级）照旧在 `core/save.js`
- **中文**（`src/core/i18n.js` + `src/config/zh.js`）：英文原文照旧写在各模块里，`zh.js` 按原文查表；带数字、名字拼起来的句子写在 `ZH_PATTERNS`。i18n 给 Phaser 的 `Text.setText` 套了一层翻译，新加文字不用改调用处，只要往 `zh.js` 补一条。例外两类要手动调 `t()`：打字机逐字显示的文字（`ui/story.js`、`ui/intro.js`）和 DOM 文字（`ui/touch.js`）
- 语言默认跟浏览器（`zh*` 就是中文），标题右上角、暂停菜单都能切，记在 localStorage（`rutabaga.lang`）。控制台 `__dev.i18nMissing()` 列出中文模式下还没翻译到的英文，`__dev.lang('en')` 切语言
- 改了英文原文要同步改 `zh.js` 的键，否则中文模式下那句会显示英文
- 开场旁白配音仍是英文，中文模式下字幕是中文

## 美术精修：UI 零件和死亡演出（11/05）

- **UI 零件**（`src/ui/kit.js`）：按钮、面板、营地升级卡、滑条把手原来是纯色矩形，现在用 canvas 在运行时画木板（黄铜包边、木纹、铆钉、顶部高光）和木框面板（内凹深色底、金色细线、四角包角），按种类、尺寸、状态缓存成贴图，按 2 倍像素画。`style.js` 的 `button()` 接口不变，所有按钮自动换新样式，悬停换亮一档并放大 4%，按下压一下。暂停面板、音量滑条、营地卡片、死亡画面的数据框都用 kit 的 `panel()` / `slotBar()`
- **血条**（`ui/hud.js`）：上亮下暗两层填充、顶部高光线、末端亮边，掉血时浅橙残影停 0.35 秒再追上
- **主角死亡演出**（`src/core/death-fx.js`）：死亡四帧 `hero_death`（受击、眩晕倒下、X 眼躺地、灯灭变灰，定稿 `03-素材/1105-改造美术/定稿/hero_death_sheet.png`，build-assets 的 `death` 类型）。流程约 3 秒：受击闪白顿一下 → 往后仰再倒下 → 落地扬土震屏 → 身上的灯火越闪越弱 → 最后一亮熄灭、冒烟、飘火星 → 四周收黑进死亡画面。期间房间冻结（`RoomScene.dying`：怪物和弹幕停住、物理暂停），HUD 淡出，镜头推近主角，WebGL 下画面褪色。倒地后按任意键或点一下跳过。各段时刻在 death-fx.js 开头的 `T`
- **死亡画面**（`ui/screens.js` 的 `buildGameOver`）：本章章节图压暗推镜做底，中间是熄灭的主角躺在冷光里偶尔冒烟，红字标题带光晕，数据放木框面板，两个按钮并排（再来一局在左，回到地窖在右）

## 战斗动作补帧（11/05）

攻击、翻滚、怪物出招、Boss 招式的美术只有 4 帧，原来整段动作只切 3～4 次图。这次没有重画，在代码里补帧与帧之间的画面，参数都在 `config/anim.js`：

- **换帧过渡**（`core/actor-view.js` 的 `updateBlend`）：每个角色多一张过渡立绘，画面换图时上一张图叠在上面淡出。按状态切帧（攻击、翻滚、招式，以及走路、待机、攻击之间互切）用 `blend.poseMs`（55 毫秒）；同一条走路、待机动画往下走一帧按帧时长的比例（4 帧 0.6、8 帧 0.45、16 帧不过渡）。左右转身不过渡。全部填 0 关闭
- **出招身体跟随**（`entities/player.js`）：主角身体跟着武器 tween 的 `reach`、`off` 连续动，往后收时后仰，挥出时前送并跟着转一点，幅度 `attackLunge`、`attackTilt`
- **翻滚连续转**：两张球形帧期间球体绕球心转 `rollSpin` 圈，转满正好接上落地帧

## 给开发者

- 模块分工、接口、事件、坐标约定：`docs/接口约定.md`
- 各模块的任务说明：`docs/子agent任务卡.md`
- 游戏素材已经处理好放在 `public/assets/`，直接能玩。`npm run assets` 需要本仓库外的原始素材目录（`../../03-素材/`），只有主开发机器上能跑。
- 声音原始分轨位于本机 `../../03-素材/1227-声音/`。需要重新混音时，在项目根目录运行 `python tools/audio/prepare-night.py`，依赖 NumPy、SciPy、SoundFile 和 FFmpeg。随后运行 `npm run assets -- --only-sounds` 和 `npm run build`。常规构建不需要原始分轨。
- `assets-src/audio/` 有 42 个动作和事件音效、5 个泥地脚步和 3 个石地脚步。脚步跟随动画落脚帧，短音效优先播放采样，部分事件保留加载期间的合成后备。旧版生成脚本会覆盖同名采样。
- 数值可视化页面 `tuner.html`（只在 `npm run dev` 里能打开，`npm run build` 不会把它打进包里）：僵尸和小怪横向对比、
  僵尸的各武器击杀耗时、南瓜王两阶段的出招循环甘特图、招式伤害 vs 玩家血量。推导公式和 `core/run-state.js`、`core/combat.js` 一致。
