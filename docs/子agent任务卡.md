# 子 agent 任务卡

> 五张卡（A～E）可以同时开工，互不依赖。每张卡 + `docs/接口约定.md` 就是开工需要的全部信息。
> 路径都相对项目根 `D:\竞赛\game jam\`；代码在 `06-代码/game/`（下文的 `src/` 都指 `06-代码/game/src/`）。

## 所有卡共用的规则

1. **先读** `06-代码/game/docs/接口约定.md` 全文，再读本卡列出的设计文档章节。
2. **数值以 `02-方案/1010-数值与关卡设计v2.md`（下称 v2）为准**，全部从 `CONFIG` 读，不在代码里写死数字。标【建议】的数也照写。
3. **只改本卡「可以改的文件」**。公共文件（`src/core/**`、`src/entities/**`、`src/scenes/**`、`src/main.js`、`src/config/index.js`、`tools/**` 等）不许改，需要改就写进报告。
4. 行为能照搬数值测试机就照搬：`06-代码/1010-数值测试机/index.html`（下称测试机），里面的函数名本卡会注明。测试机 1 格 = 60 像素，游戏 1 格 = 64 像素，配置里都是「格」，用 `cells()` 换算。
5. 游戏内文字全部英文。
6. 不装新依赖、不改 `public/assets/`、不提交 git。
7. 交付前：`npm run build` 通过、`npm run smoke` 通过、按本卡验收标准在浏览器里逐条验证并截图（截图放 `06-代码/game/tools/test/<卡号>/`）。
8. 按接口约定第九节的格式写报告。

开发：`cd "06-代码/game"`，`npm run dev`，浏览器开 `http://localhost:5173/?room=1&god=1`。控制台里有 `__dev`（`give`、`spawn`、`killAll`、`run`），见接口约定第零节。

---

## A：武器（弓箭、斧头、大锤、法杖 + 强化版）

**目标**：5 把武器手感都对、数值和测试机一致；强化版换图且伤害 +30%。长剑已经实现（`src/weapons/sword.js`），是参考写法，可以打磨。

**可以改的文件**：`src/weapons/**`（新建 `bow.js`、`axe.js`、`hammer.js`、`staff.js`，在 `index.js` 注册）、`src/config/weapons.js`。

**要读**：
- v2 第一节（攻速换算、暴击）、第二节（武器表、强化版 +30%）、第九节（操作：左键攻击、右键投掷斧头、滚轮或 1/2 切武器）
- `02-方案/1009-美术与故事设计v1.md` 第一节第 2 小节（玩家攻击特效白色或金色）、第二节第 4 小节（武器造型、附带素材、强化版 Lantern 系列）、第三节第 3 小节（箭会被障碍物挡住）
- 测试机函数：`melee`、`shoot`、`attack`、`throwAxe`、`slam`、`updProj`（弹道和捡斧头）、`update` 里「前摇期间锁定方向」「捡斧头」两段

**用到的配置**：`CONFIG.weapons.<id>`（`aspd dmg range arc kb pspd tdmg trange tspd reach radius windup windMove slow slowDur pierce`）、`CONFIG.drops.enhPct`、`CONFIG.display.weapons`、`CONFIG.rules.axeThrowButton`。冷却用 `run.attackInterval(id)`，伤害一律 `hitTarget()`。

**要做**：
1. **弓箭**：左键按住连射，箭（`proj_arrow`）沿瞄准方向飞，速度 `pspd`、射程 `range` 格，命中第一个目标消失，被障碍物挡住；击退 `kb`。
2. **斧头**：左键近战挥砍（同长剑写法，`range` 1.5 格、`arc` 90°、`dmg` 20）。右键（`input.secondary`）投掷：斧头图旋转飞出，`tdmg` 30、`trange` 6 格、`tspd` 11 格/秒，命中目标或撞到障碍物/边界就落地。落地后：手上不显示（`hidden = true`）、左键和右键都不能用、发 `EV.WEAPON_STATE { slot, id, grayed: true }`；主角走到落地处（测试机：距离 < 主角半径 + 26 像素）捡回，发 `grayed: false`。切到别的武器再切回来，斧头仍在地上；离开房间时清掉（下个房间斧头在手上）。
3. **大锤**：左键开始前摇 `windup` 0.4 秒，前摇期间 `player.moveMult = windMove / 100`、`player.aimLocked = true`、手上大锤举起；前摇结束在「主角中心沿朝向 `reach` 格 + 主角半径」处砸地，半径 `radius` 格内全部命中（`inCircle`），击退 `kb`，画尘土圈，`shake`。冷却 = max(攻击间隔, 前摇)。
4. **法杖**：左键发紫色光球（`proj_orb`），`pspd` 9、射程 6 格，`pierce` 为 false 时命中一个就消失（true 时穿透，每个目标只打一次），命中给 `slow: { pct: slow, dur: slowDur }`（基类会把怪染蓝紫并减速）。
5. **强化版**：`enh = true` 时贴图用 `weapon_<id>_plus`（伤害加成 `hitTarget` 已经自动算，只要把 `enh` 传进去）。可以用代码加一点外发光，不出新图。
6. 每次攻击发 `EV.PLAYER_ATTACK { weapon, angle, kind }`（kind：`melee` / `shot` / `throw` / `slam`），之后接音效用。
7. **每把武器都要有出手动作**，不要只是图贴在手上转：用 `pose` 补间（接口约定第四节第 1 小节），参考长剑的「蓄力 → 挥出 → 停顿 → 收回」，并在每段设 `pose.frame`（0～3），主角有攻击帧时会摆出对应的挥砍姿势、武器握在画里的拳头上（接口约定第八节第 3 小节）。弓箭、法杖没有专门的攻击帧，可以只用第 1 帧（挥出，手臂前伸）或不设 frame。斧头近战同长剑；大锤是前摇时高举过头（`off` 往上、`reach` 收小）、砸下时猛挥到前下方；弓箭是拉弓时往后收一点再弹回；法杖是往前一戳。`CONFIG.display.weapons` 里的长度、握把位置调到手上看着对（长剑已调到 1.3 格）。侧面、背面时武器位置也要看一遍（主角已有三方向动画）。
8. 打磨（有时间再做）：挥砍弧光（`fx_slash`）大小和角度贴合 `arc`。

**验收**（浏览器，`?room=1&god=1`）：
- [ ] 控制台 `__dev.give('bow')`：左键按住连射，箭打中僵尸有伤害数字、击退；箭碰到石头消失；1 秒 1 发（攻速 50）。
- [ ] `__dev.give('axe')`：左键近战；右键扔出旋转的斧头，打中 30 伤害；落地后左下角武器格变灰、手上没斧头、左键无效；走过去捡回后恢复。
- [ ] `__dev.give('hammer')`：前摇 0.4 秒内移动明显变慢、朝向锁定；砸地一圈多目标同时受伤，击退明显，屏幕震动；2 秒一下。
- [ ] `__dev.give('staff')`：光球命中后怪变蓝紫、移动变慢 1.5 秒。
- [ ] `__dev.give('sword', true)` 等强化版：手上换成 Lantern 造型，伤害数字是普通版的 1.3 倍（长剑 15 → 19.5，显示 20）。
- [ ] 滚轮、1、2 键切换两栏武器，HUD 高亮跟着变。
- [ ] 测试机对照：每种武器打死一只 100 血小怪的下数和 v2 第二节的表一致（长剑 7 下、弓箭 4 下、斧头近战 5 下、大锤 3 下、法杖 15 下）。
- [ ] `npm run build`、`npm run smoke` 通过，控制台无报错。

**汇报**：按接口约定第九节；另外写出每把武器的实际攻击间隔（秒）和你对手感的判断（比如大锤前摇是否太长），只写观察，不改 v2 数值。

---

## B：小怪（吸血鬼、女巫、骷髅，打磨僵尸）

**目标**：四种小怪按 v2 实现，行为和测试机一致。僵尸已经实现（`src/enemies/zombie.js`），是参考写法。

**可以改的文件**：`src/enemies/**`（新建 `vampire.js`、`witch.js`、`skeleton.js`，在 `index.js` 注册）、`src/config/monsters.js`。

**要读**：
- v2 第三节（吸血鬼、僵尸、女巫，注意「采用【测】」那一列，B 方案那一列不做）、第四节（骷髅：回旋骨头 + 散架重组 7 条规则和数值表）、第十节「10/10 已拍板」
- `02-方案/1009-美术与故事设计v1.md` 第二节第 2 小节（四种怪的轮廓、骷髅规则原文）、第一节第 2 小节（敌人子弹用毒绿色）
- 测试机函数：`updMon`（vamp / zomb / witch 三段）、`separate`、`updProj`（敌方弹道）、`drawMon`（预警表现）

**用到的配置**：`CONFIG.monsters.vamp / zomb / witch / skel`（全部字段）、`CONFIG.display.monsters`。贴图：`enemy_vampire`、`enemy_witch`、`enemy_skeleton`、`skeleton_pile`、`proj_hex`（女巫毒南瓜）、`proj_bone`；走路动画已有（`enemy_*_walk`、`enemy_skeleton_walk_empty`），基类自动播放。

**要做**：
1. **吸血鬼**（类型 `vamp`）：照测试机。追玩家（`spd` 2.6）；身体边缘距离 ≤ `reach` 0.5 格且冷却好了 → 进入撕咬 0.25 秒，结束时还在范围内（+6 像素容差）就 `hurtPlayer(dmg)`，冷却 `cd` 1 秒。表现：撕咬时一圈红色预警；咬中时玩家身上短暂出现牙齿啃咬的效果（v2 第三节，代码画即可）。
2. **女巫**（类型 `witch`）：照测试机。离玩家 > `keep` + 30 像素就靠近，< `keep` − 30 像素就后退，中间就绕着玩家横移并偶尔换方向；冷却好且距离 < 11 格时朝玩家扔毒绿色小南瓜（`proj_hex`，放 `ctx.groups.enemyShots`），速度 `pspd` 5 格/秒、最远飞 14 格，碰到玩家 `player.hurt(this.dmg(cfg.dmg), x, y)` 后消失，碰到障碍物消失；冷却 `cd` 1.8 秒。施法时有个小动作（挤压或发光）。
3. **骷髅**（类型 `skel`）：v2 第四节全部 7 条规则。
   - 保持约 `keep` 4 格距离（写法参考女巫）；前摇 `windup` 0.4 秒后扔骨头（`proj_bone`，飞行时旋转，带毒绿光可用代码加）。骨头直线飞出 `boneRange` 5 格后折返，飞回骷髅**当前**位置，去程回程速度都是 `boneSpd`；去程、回程各能打中玩家一次（`dmg`）。骨头回手后再等 `cdAfterCatch` 0.8 秒才扔下一根。骨头在外面时 `this.view.setWalkVariant('empty')`，回手后 `setWalkVariant('')`。骨头穿过障碍物还是被挡住：v2 没写，你定，写进报告。
   - 散架：重写 `onZeroHp()`，第一次归零时不死，换成骨头堆（`this.view.setTexture('skeleton_pile')`），停止移动，`alive` 保持 true（门不开），持续 `pileTime` 3 秒，最后 `pileShake` 1 秒抖动（`view.jitter`）；还在飞的骨头直接消失；这一下**不发** `ENEMY_KILLED`。
   - 骨头堆期间被任何攻击打中一下（`takeHit` 被调用）就 `die()`（彻底消灭，正常掉落）。
   - 3 秒没被打：以 `reviveHp` 50 血站起来（换回 `enemy_skeleton`），继续行动；`maxRevives` 1 次用完后第二次归零直接 `die()`。
   - 骨头堆期间头顶血条隐藏。
4. **僵尸**：已照测试机实现。可以打磨表现（预警线粗细、冲撞时的挤压），不改行为。
5. 多只怪挤在一起时不要卡死（基类已经让怪之间互相推开）；怪被障碍物挡住时能绕开最好，至少不要永远卡在石头后面（简单做法：被 `body.blocked` 时沿切线方向滑一下）。

**验收**（浏览器）：
- [ ] `?room=1&god=1`：两只吸血鬼会冲过来贴身咬，约 1 秒一口，每口 10 血（关 god 看血条）。
- [ ] `?room=3&god=1`：女巫保持 5 格左右的距离绕着走，约 1.8 秒扔一个毒绿色小南瓜，被石头挡住；打中扣 8 血。
- [ ] `?room=2&god=1`：骷髅扔出的骨头飞 5 格后飞回骷髅手里（骷髅移动了也追着回去），去程回程各能打中一次；骨头在外面时骷髅空手走路；骨头回手前不会扔第二根。
- [ ] 把骷髅打到 0 血：变成骨头堆，门不开；3 秒内补一刀 → 碎掉，可能掉落；不补刀 → 最后 1 秒抖动，然后以 50 血站起来；再打死直接碎，不会再散架。
- [ ] `?room=4`（第二关）：怪的血量是 115（逐关变难，看伤害数字和血条）。
- [ ] 控制台没有「怪物 vamp/witch/skel 还没实现，先用 zomb 代替」的提示。
- [ ] `npm run build`、`npm run smoke` 通过。

**汇报**：按接口约定第九节；另外写出骨头和障碍物的处理方式、怪物卡墙的情况。

---

## C：南瓜王（两阶段）

**目标**：第 9 个房间的 Boss 战完整可玩。占位版在 `src/boss/pumpkin-king.js`（只会慢慢走、20% 血换二阶段图）。

**可以改的文件**：`src/boss/**`、`src/config/boss.js`。

**要读**：
- v2 第五节全部（招式表、出招顺序、狂暴规则、【建议】数值表）、第六节（Boss 房 = 南瓜王 + 2 骷髅）、第九节（通关）、第十节第 2 条
- `02-方案/1009-美术与故事设计v1.md` 第二节第 3 小节（体型约主角 3 倍、两阶段外观）、第四节第 1 小节（顶部 Boss 血条，HUD 由 E 画，你只发事件）
- `02-方案/1010-第二轮出图提示词.md` 第五节（`boss_bomb_armed` 用法）

**用到的配置**：`CONFIG.boss`（`hp enrageAt nearDist gap gapEnraged pattern patternEnraged stompWhenNear stompWhenNearEnraged contactDamage affectedByDifficulty charge.* bomb.* stomp.*`）、`CONFIG.display.boss`。贴图：`boss_phase1`、`boss_phase2`（走路动画 `boss_phase1_walk`、`boss_phase2_walk` 已有，`view.setTexture` 会自动换）、`proj_bomb`、`boss_bomb_armed`。

**要做**：
1. **出招循环**：普通阶段按 `pattern`（冲撞 → 冲撞 → 砸南瓜）循环，每招之间间隔 `gap` 5 秒；玩家在 `nearDist` 3 格内时优先践踏（`stompWhenNear`）。狂暴（血量 ≤ `enrageAt` 20%）：换 `boss_phase2`，循环换成 `patternEnraged`，间隔 `gapEnraged` 4 秒；近处是否仍优先践踏看 `stompWhenNearEnraged`（默认 true）。
2. **冲撞**：蓄力 `charge.windup` 2.5 秒（狂暴 1.5），期间画路径提示条由白变红（`telegraphLine`）、Boss 抖动泛红；然后以 `spd` 8 格/秒（狂暴 11）沿蓄力开始时锁定的方向冲，冲到墙或冲满 `maxDist` 8 格停下。冲撞中碰到玩家扣 `charge.dmg` 15（一次冲撞只打一次）。没撞到（含撞墙）原地呆 `missStun` 2 秒（狂暴 0 秒）。冲撞时 `solidToPlayer` 保持 false。
3. **砸南瓜**：在玩家当前位置画半径 `bomb.radius` 1.2 格的红圈（`telegraphCircle`），同时 Boss 扔出一个南瓜（`proj_bomb` 抛物线飞过去，落地后换成 `boss_bomb_armed`），`bomb.fall` 2.5 秒后爆炸，圈内玩家扣 `bomb.dmg` 15，爆炸用 `burst` + `shake`。狂暴后一次扔 `countEnraged` 2 个（第二个落点你定，比如玩家位置加一点偏移或预判，写进报告）。
4. **践踏**：周围半径 `stomp.radius` 2.5 格红圈预警，蓄力 `stomp.windup` 2 秒（狂暴 1），跳起砸下（挤压拉伸 + 大震屏），圈内玩家扣 `stomp.dmg` 20；整招 `stomp.total` 3 秒。
5. **身体接触不扣血**（`contactDamage` 0）；Boss 不吃击退（`knockbackable = false`）。
6. **事件**：受伤后发 `EV.BOSS_HP { hp, maxHp }`（占位版已有），进狂暴发 `EV.BOSS_PHASE { phase: 2 }`，HUD 靠这两个画 Boss 血条。
7. **死亡**：Boss 倒下时，房间里其余的怪（2 只骷髅）一起 `die({ drops: false })`，这样 RoomScene 会判定清场并进 VICTORY。死亡要有大一点的演出（多次 `burst`、震屏、慢动作或停顿都行，1.5 秒内完成）。
8. 南瓜王的弹道、预警在 `onDestroy()` 里清干净。

**验收**（浏览器，`?room=9&god=1`，关掉 god 再测一遍伤害）：
- [ ] 顶部出现 Boss 血条和名字，打 Boss 血条减少。
- [ ] 远处时依次看到：冲撞（2.5 秒白变红提示条 → 冲过去，撞墙后原地呆 2 秒）→ 冲撞 → 砸南瓜（脚下红圈，2.5 秒后炸），每招间隔约 5 秒。
- [ ] 贴近 3 格内会践踏：周围红圈 2 秒后砸下。
- [ ] 用 `__dev.ctx().enemies.find(e => e.type === 'king').hp = 299` 之类把血压到 20% 以下再打一下：换二阶段立绘，蓄力变快、冲撞不停顿、一次两个南瓜、间隔约 4 秒。
- [ ] 身体贴着 Boss 不掉血；只有招式扣血，数值对得上（15 / 15 / 20）。
- [ ] 打死 Boss：两只骷髅一起消失，约 1.5 秒后进 VICTORY 画面。
- [ ] `npm run build`、`npm run smoke` 通过（smoke 的最后一步就是 Boss 房）。

**汇报**：按接口约定第九节；另外写出用长剑和斧头各打一次的大概用时（v2 估计 55～75 秒），以及哪招最难躲。

---

## D：房间（布局、障碍物、可破坏物、门、掉落物）

**目标**：9 个房间各有不同的障碍物摆法，可破坏物能打碎，掉落物表现到位，门和地面按关卡切换。

**可以改的文件**：`src/room/**`、`src/config/room.js`、`src/config/levels.js`。

**要读**：
- v2 第六节（关卡表、逐关变难）、第七节（掉落率、心回血）
- `02-方案/1009-美术与故事设计v1.md` 第三节（房间、三关三种田、障碍物两类和视觉规则、能打碎的挨 2～3 下、小概率掉心或南瓜、箭和女巫子弹被挡、碎片粒子）、第四节第 5 小节（南瓜落地弹两下、靠近被吸过来；心轻轻上下浮动）
- `02-方案/1009-P0素材出图提示词.md` 第八节（出口门只在上边一扇）
- 测试机：`update` 里「掉落物」一段（吸附距离、速度、拾取距离）

**用到的配置**：`CONFIG.room`、`CONFIG.obstacles`、`CONFIG.layouts`、`CONFIG.bossLayout`、`CONFIG.levels`、`CONFIG.difficulty`、`CONFIG.drops.pumpkin / heart / heal`。贴图：`obs_*`、`gate_closed`、`gate_open`、`ground_level1`（第二、三关地面图还没出，`tex(scene, info.ground, 'ground_level1')` 已经做了回退）、`pickup_pumpkin`、`pickup_heart`。

**要做**：
1. **布局**：每个房间 3～6 个障碍物，打不碎的和打得碎的混着放。可以继续用固定摆法（给 9 个房间各写一套），也可以按规则随机生成；无论哪种都要保证：主角出生点（下边中间）附近 2 格内空着、出口门（上边中间）前 2 格空着、出生点到门之间有路、障碍物之间留够怪物通过的缝（≥ 1 格）。Boss 房保持空旷（冲撞需要空间）或只放边角。
2. **可破坏物**（干草捆、木条箱、菜篮、稻草人）：实现 Hittable 接口（`x y radius hittable takeHit`），放进 `ctx.breakables`，碰撞块（zone，`zone.entity = 对象`）放进 `ctx.groups.breakables`。挨 2～3 下碎（耐久做成配置字段），被打时闪白或晃一下，碎时碎片粒子（`burst` 或自己画浅木色碎片），碎后移除碰撞块。小概率掉心或南瓜（v1 只写了「小概率」，在 `config/room.js` 加字段，默认值你定，写进报告）。近战（`meleeArc` / `inCircle`）已经会扫到 `ctx.breakables`；玩家弹道碰到它会调 `onHitBreakable`，敌方弹道碰到会被挡住。
3. **地面**：按 `info.ground` 用对应关的地面图，没有就用 `ground_level1`；第二、三关在图出来之前可以给地面加不同色调（`setTint`）区分「南瓜田」「庄园」。
4. **门**：清场后 `openGate()` 已经换图，可以加开门动画（藤蔓消失、光晕）。门开后在门口加一个提示（例如向上的箭头或光），让玩家知道往哪走。
5. **掉落物**（`room/pickups.js`）：南瓜落地弹两下、心轻轻上下浮动；吸附距离、速度、拾取距离保持测试机数值。房间清场后要不要把剩下的掉落物自动吸过来，你定，写进报告。
6. **逐关变难**：已经在怪物基类里生效（读 `CONFIG.difficulty`），你只需确认第二、三关数值对。

**验收**（浏览器）：
- [ ] `?room=1` 到 `?room=9` 逐个打开，每个房间摆法不同，主角出生点和门前都空着，截图 9 张。
- [ ] 用长剑砍干草捆 2～3 下碎掉，有碎片；`__dev.give('bow')` 射木箱也能射碎；女巫的子弹会被箱子挡住（`__dev.spawn('witch')`，B 没完成时会是僵尸，这条可以等合并后再测）。
- [ ] 主角、怪都被障碍物挡住，不会穿过去。
- [ ] 打死怪掉的南瓜落地弹两下，靠近会被吸过来，HUD 南瓜数 +1；心回 20 血（先关 god 掉点血）。
- [ ] 清场后门打开并有提示，走进门进结算。
- [ ] 第二关（`?room=4`）地面和第一关能区分开（有图用图，没图用色调）。
- [ ] `npm run build`、`npm run smoke` 通过。

**汇报**：按接口约定第九节；另外附 9 个房间的截图路径，写出可破坏物掉落率的默认值。

---

## E：界面（HUD、结算、老虎机、开始/死亡/通关）

**目标**：所有界面按美术文档做到可以拿去提交的程度。占位版：`src/ui/hud.js`、`reward.js`（只有三选一）、`screens.js`。

**可以改的文件**：`src/ui/**`、`src/config/economy.js`（只加字段，比如卡牌文字、UI 用的配置；已有数值不改）。

**要读**：
- v2 第七节（重抽价格、老虎机价格、对子撞已有武器返还、三选一不重复）、第八节（卡牌权重）、第九节（死亡、通关文字）、第十节第 3、4 条（武器栏满时弹出「替换哪一把或放弃」）
- `02-方案/1009-设计文档v1.md` 第四节（结算流程、老虎机规则和三种结果）
- `02-方案/1009-美术与故事设计v1.md` 第四节（HUD 位置、结算界面布局、卡牌种子包造型、老虎机演出）、第五节（开场、结局、死亡文字）
- 测试机函数：`rollOffer`、`openSettle`、`renderSettle`、`pickCard`、`btnReroll`、`btnSpin` 和 `resolveSlot` 的点击处理

**用到的配置和接口**：`CONFIG.drops`（`rerollBase rerollInc rerollReset slotBase slotInc refund enhPct noDup`）、`CONFIG.cards`、`CONFIG.cardStats`、`CONFIG.rules.fullSlotsPolicy`、`CONFIG.weaponIds`、`CONFIG.weapons.<id>.name`；`run.pumpkins / spendPumpkins / addPumpkins / rerollCount / slotCount / applyCard / giveWeapon / replaceWeapon / weapons`；`core/cards.js` 的 `rollOffer`、`isRare`、`cardText`。事件：`HP_CHANGED`、`PUMPKINS_CHANGED`、`WEAPONS_CHANGED`、`WEAPON_STATE`、`BOSS_HP`、`BOSS_PHASE`。贴图：`ui_hpbar`、`ui_bossbar`、`ui_slot`、`card_common`、`card_rare`、`icon_*`、`slot_machine`、`weapon_*`、`weapon_*_plus`、`pickup_pumpkin`。

**要做**：
1. **HUD**（`hud.js`）：保持接口约定第二节的布局（上边条带：左血条、中 Boss 血条、右南瓜；左下武器格）。血条低于 30% 闪烁；受伤时血条抖一下；南瓜数变化时图标弹一下；当前武器格放大高亮、强化版武器格加金边；斧头扔出去（`WEAPON_STATE grayed`）格子变灰；Boss 血条只在 Boss 房出现，带王冠和「THE PUMPKIN KING」，狂暴时变色。
2. **结算界面**（`reward.js`），一个界面里放全（布局按美术文档第四节第 2 小节）：
   - 卡牌三选一：免费、必选一张（选了才能 Continue）；高档卡用 `card_rare`。**点卡只是选中，可以改选，点 Continue 时才调 `run.applyCard`**（已经这样实现，保持这个行为）。
   - 重抽：价格 = `rerollBase + rerollInc × run.rerollCount`，南瓜不够就不能点；点了扣南瓜、`run.rerollCount++`、刷新三张并清掉当前选中。
   - 老虎机：价格 = `slotBase + slotInc × run.slotCount`，南瓜够就能拉（选卡前后都能拉，可以拉多次）。三个卷轴滚动 5 把武器的图标，依次停下；结果：三个都不同 → 冒烟、「No luck」；两个相同 → 武器弹出、「+ AXE」；三个相同 → 金光闪屏、「JACKPOT」、给强化版。拿到武器调 `run.giveWeapon(id, enh)`：`duplicate` 且 `drops.refund` → 返还这次的南瓜并提示；`full` → 弹出选择框「替换第 1 栏 / 替换第 2 栏 / 放弃」（`rules.fullSlotsPolicy = 'ask'`），选了调 `run.replaceWeapon(slot, id, enh)`。
   - 右上显示当前南瓜数，花了实时更新。
   - Continue：选了卡且老虎机没在转、没有待选的替换框时才能点。
3. **开始画面**：标题 + 主角 + 开场故事（美术文档第五节）+ Start + 操作说明。封面图还没出，先用现有素材拼。
4. **死亡画面**：主角原地躺下（已有）后显示 GAME OVER、「You've been carved.」、本局数据（到第几间、打了多少怪），按钮「Return to Title」。
5. **通关画面**：VICTORY，然后黑屏白字「The Rutabaga defeated the Pumpkin King and took back everything.」（v2 第九节建议文本），按钮回标题。
6. 字体：可以换一个免费的手写感英文字体（放 `src/ui/` 里用 CSS `@font-face` 或 Phaser 加载，**只能用本地文件**，不能引外链；需要放字体文件到 `public/` 的话写进报告，由主 agent 放）。

**验收**（浏览器）：
- [ ] `?room=1&god=1`，控制台 `__dev.run.addPumpkins(20)`，`__dev.killAll()`，走进门：结算界面三张卡、重抽按钮显示「1」南瓜，重抽一次后变「2」；选中一张后还能改选别的，重抽会清掉选中。
- [ ] 老虎机连拉 10 次以上：三种结果的演出都出现过（三连概率 4%，可以临时在控制台改 `Math.random` 验证）；拿到新武器后 HUD 第 2 栏出现；两栏满后再出新武器弹出替换框，三个选项都能用；对子是已有武器时南瓜返还。
- [ ] 下一个房间里新武器在 HUD 里、能切换使用（A 没完成时新武器会用长剑的行为，正常）。
- [ ] 关 god 掉血：血条和数字同步，低于 30% 闪烁；捡心回血。
- [ ] 第 2 次进结算：重抽价格回到 1（`rerollReset`）。
- [ ] 死亡画面、通关画面（`?room=9&god=1` 然后 `__dev.killAll()`）文字和按钮都对。
- [ ] `npm run build`、`npm run smoke` 通过。**注意**：smoke 会点画面坐标 (480, 520) 开始游戏、(270, 330) 选第一张卡、(480, 560) Continue、(480, 430) 回标题。如果你挪了这些按钮，在报告里写新坐标，主 agent 合并时同步改 smoke。

**汇报**：按接口约定第九节；另外附结算界面、老虎机三种结果、替换框的截图路径。
