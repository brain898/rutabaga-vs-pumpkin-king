// 房间布局。单位：格（房间 15×10 格，左上角为 0,0）。
//
// 画面 960×640 = 整个房间。地面图四周画了栅栏和天空，栅栏内侧才是能走的区域。
// 能走的区域：左右各留 0.5 格、下边 0.5 格（和测试机的 30px 墙一致）；上边留 1 格，给出口门和 HUD。
// 所以实际可活动范围是 14 × 8.5 格。
//
// 改版 v3：门不再只在上方。上、左、右三面正中都可能有门（分岔门），玩家从对面那一边进下一间：
// 走上门 → 下一间从下边进；走左门 → 从右边进；走右门 → 从左边进。
export const ROOM = {
  walls: { left: 0.5, right: 0.5, top: 1, bottom: 0.5 },
  // 地面图里栅栏内侧在原图上的位置（0～1）。游戏把这块拉伸对齐到上面的可活动范围，栅栏外的部分露在四周。
  groundInterior: { x0: 0.045, y0: 0.135, x1: 0.955, y1: 0.86 },
  // 三面栅栏版底部敞开，地面一直延伸到画布底边；按原图比例显示。
  groundInteriorBy: {
    ground_level1: { x0: 0.045, y0: 0.145, x1: 0.955, y1: 0.975 },
    ground_level2: { x0: 0.045, y0: 0.145, x1: 0.955, y1: 0.975 },
    ground_level3: { x0: 0.045, y0: 0.145, x1: 0.955, y1: 0.975 },
    ground_level4: { x0: 0.045, y0: 0.145, x1: 0.955, y1: 0.975 },
  },
  // 门洞新版的侧门中心及可通行高度，按背景原图归一化坐标测量。
  groundSideGates: {
    ground_level1: { y: 0.488, gap: 0.11 },
    ground_level2: { y: 0.482, gap: 0.12 },
    ground_level3: { y: 0.50, gap: 0.13 },
    ground_level4: { y: 0.50, gap: 0.13 }, // 蜡烛磨坊以第三关地面图为底改的，门洞位置相同
  },
  /** 上门（旧的 gate）：x 是门中心，width 是门图宽度（格） */
  gate: { x: 7.5, width: 2.4 },
  /** 门的位置：top 在上边正中；left / right 在左右两边、可活动范围竖直方向的正中 */
  doors: {
    top: { x: 7.5, y: 1 },
    left: { x: 0.5, y: 5.25 },
    right: { x: 14.5, y: 5.25 },
  },
  /** 侧门图宽度（格）：没有专门的侧门图时，侧门是上门的图旋转 90°，按竖直方向的长度算 */
  sideDoorWidth: 2.2,
  /**
   * 专门的侧门图 gate_side_closed / gate_side_open（画的是左墙，右墙左右镜像），有图就用它：
   * height 显示高度（格）；postX 柱子中线在图宽里的位置（0～1）；gapY 门洞中心在图高里的位置；
   * gap 门洞长度（格），主角在门洞范围内碰到墙才算进门；dirt 开门后盖住门洞里那段栅栏的泥地颜色
   */
  sideGate: { height: 3.4, postX: 0.21, gapY: 0.51, gap: 1.2, dirt: 0x3e2a33 },
  /** 从哪一边进来，主角站在哪（格） */
  entries: {
    bottom: { x: 7.5, y: 8.6 },
    left: { x: 1.4, y: 5.4 },
    right: { x: 13.6, y: 5.4 },
  },
  playerStart: { x: 7.5, y: 8.6 },      // 旧字段，等于 entries.bottom
  minSpawnDist: 4.5,                    // 小怪出生点离主角至少 4.5 格（测试机同值）

  // 第二、三关地面图还没出时（清单里没有对应 key），在 ground_level1 上叠的色调，用来区分「南瓜田」「庄园」。有图了就不会用。
  groundTint: { ground_level2: 0xb7a0d8, ground_level3: 0x8a9bc4, ground_level4: 0xd8c08a },
  // 栅栏柱上芜菁甘蓝灯的位置（地面图上的 0～1 坐标），在上面叠一圈暖色光晕。按地面图 key 分，换新地面图要重新量。
  lamps: {
    ground_level1: [[0.240, 0.050], [0.756, 0.050], [0.039, 0.315], [0.044, 0.805], [0.959, 0.315], [0.953, 0.805]],
    ground_level2: [[0.239, 0.05], [0.757, 0.05], [0.037, 0.315], [0.044, 0.805], [0.959, 0.313], [0.953, 0.805]],
    ground_level3: [[0.244, 0.05], [0.759, 0.051], [0.04, 0.315], [0.043, 0.8], [0.96, 0.316], [0.959, 0.801]],
    ground_level4: [[0.244, 0.05], [0.759, 0.051], [0.04, 0.315], [0.043, 0.8], [0.96, 0.316], [0.959, 0.801]],
  },
  lampGlow: { radius: 1.3, color: 0xffa23a, alpha: 0.55 }, // 光晕半径（格）、颜色、基础透明度
  // 开门提示（门口的箭头）
  gateHint: { offsetY: 1.0, bob: 0.22, color: 0xffd36b },
  // 进入新一关（每关第 1 间）时屏幕中间显示的关卡名，停留秒数
  levelBanner: { hold: 1.5 },
};

// 障碍物显示和碰撞尺寸（格）。body 是脚下的碰撞矩形，宽 × 高。
// solid: true = 打不碎（石头、树桩、石墙）；false = 打得碎，hits = 挨几下碎（任意武器一次命中算一下）。
// kind：打碎时的特殊作用（改版 v3，「每种障碍一个动词」）：
//   bomb  炸药南瓜：挨一下点燃，fuse 秒后爆炸（见 OBSTACLE_FX.bomb），能连锁
//   hay   干草捆：碎的时候扬起一团草屑雾，雾里的怪减速
//   loot  木条箱、菜篮：碎了必掉东西
//   decoy 稻草人：挨一下就嘲讽周围的近战怪，它们改去打稻草人
// 打不碎的障碍物：挡女巫法球和骨头；僵尸冲撞撞上去会眩晕（config/monsters.js 的 zomb.wallStun）。
// 美术 v4 新增：围墙套件（obs_wall_* / obs_pillar）和堆放组合（obs_pile_* / obs_cart），都打不碎。
//   竖墙 obs_wall_vert 的碰撞框从脚底往上 1.9 格（碰撞框本来就是从脚底往上长的）。
//   light：自带灯的物件在哪发光，[dx, dy, 半径]（格，相对脚底；见 NIGHT）。
export const OBSTACLES = {
  obs_wall_long: { width: 3.0, body: [2.8, 0.6], solid: true },
  obs_wall_short: { width: 1.6, body: [1.4, 0.55], solid: true },
  obs_wall_vert: { width: 0.9, body: [0.7, 1.9], solid: true },
  obs_wall_ruin: { width: 2.2, body: [1.7, 0.6], solid: true },
  obs_pillar: { width: 1.0, body: [0.8, 0.6], solid: true, light: [0, -1.5, 1.4] },
  obs_pile_pumpkin: { width: 2.2, body: [1.8, 0.7], solid: true, light: [-0.3, -0.45, 1.3] },
  obs_pile_rutabaga: { width: 2.0, body: [1.6, 0.7], solid: true },
  obs_cart: { width: 2.6, body: [2.2, 0.75], solid: true },
  obs_pile_hay: { width: 2.0, body: [1.7, 0.65], solid: true },
  obs_pile_crates: { width: 2.0, body: [1.7, 0.65], solid: true },
  obs_pile_logs: { width: 2.2, body: [1.9, 0.6], solid: true },
  // 木栅栏、荆棘篱笆（美术 v4 第二批）。荆棘篱笆现在只挡路，不扎人（扎人是新玩法，没做）。
  // 篱笆拐角是 L 形，碰撞只算下面横的一段，模板里暂时没用
  obs_fence_long: { width: 3.0, body: [2.8, 0.45], solid: true },
  obs_fence_short: { width: 1.5, body: [1.3, 0.45], solid: true },
  obs_fence_vert: { width: 0.8, body: [0.45, 2.0], solid: true },
  obs_hedge: { width: 2.3, body: [2.1, 0.6], solid: true },
  obs_hedge_corner: { width: 2.0, body: [1.8, 0.6], solid: true },
  // 旧单件（v3），模板里已经换成上面的新件，宝箱房的台子还在用树桩
  obs_boulder: { width: 1.3, body: [1.0, 0.55], solid: true },
  obs_stump: { width: 1.3, body: [0.8, 0.5], solid: true },
  obs_wall: { width: 1.8, body: [1.6, 0.55], solid: true },
  // 可破坏物（美术 v4 换成带土底的新图，宽度跟着放大；打掉一半耐久换 `_hit` 图，炸药南瓜点燃换 obs_bomb_lit）
  obs_hay: { width: 1.35, body: [1.0, 0.55], solid: false, hits: 2, chip: 0xe6c46a, kind: 'hay' },
  obs_crate: { width: 1.2, body: [0.85, 0.5], solid: false, hits: 2, chip: 0xc9965a, kind: 'loot' },
  obs_basket: { width: 1.1, body: [0.9, 0.5], solid: false, hits: 2, chip: 0xd9b36b, kind: 'loot' },
  obs_scarecrow: { width: 1.2, body: [0.5, 0.4], solid: false, hits: 4, chip: 0xd8b66a, kind: 'decoy' },
  obs_bomb: { width: 1.1, body: [0.7, 0.45], solid: false, hits: 1, chip: 0xff8a1f, kind: 'bomb' },
};

/** 障碍物和可破坏物底下的接地阴影：宽 = 碰撞框宽 × w，高 = 格数 h，透明度 alpha */
export const OBSTACLE_SHADOW = { w: 1.15, h: 0.42, alpha: 0.32 };

/**
 * 地面贴花（美术 v4）：每间房在空地上随机撒，不碰撞，压在所有东西下面。
 * count 个数范围；size 显示宽度范围（格）；gap 贴花之间、离障碍物的最小距离（格）；keepOut 门和入口周围留空（格）
 */
export const DECALS = {
  keys: ['decal_grass', 'decal_leaves', 'decal_sprouts', 'decal_puddle', 'decal_straw', 'decal_mushrooms', 'decal_ruts', 'decal_seeds'],
  count: [7, 10], size: [1.1, 1.5], gap: 1.6, keepOut: 1.4, alpha: 0.92,
  /** 这些地面图不撒贴花：贴花都带一块泥土底，第 3 关庄园是石板地，撒上去像补丁 */
  skipGrounds: ['ground_level3'],
};

/**
 * 夜色和灯光（美术 v4）：全屏叠一层乘法色调把场景压暗，灯笼、灯柱、主角的烛光用叠加光点亮，四角压暗。
 * tint：各关的夜色（越暗越晚）；late：午夜时钟走到头时的夜色（随时钟渐变过去）；midnight：到了午夜（怪物狂暴）的颜色。
 * player：主角身上的烛光，血越少光圈越小；vignette：四角压暗的强度。
 */
export const NIGHT = {
  enabled: true,
  tint: { 1: 0xe2d4ec, 2: 0xc8b8e0, 3: 0xd6c4d0, 4: 0xb4a8d6 }, // 3 蜡烛磨坊偏暖，4 庄园最暗
  late: 0xa898cc,
  midnight: 0xc89aa8,
  boss: 0xb8a4d0,
  player: { radius: 2.8, color: 0xffb35a, alpha: 0.2, minScale: 0.7 },
  lamp: { color: 0xffa23a, alpha: 0.32 },
  vignette: 0.5,
};

/** 障碍物作用的数值【建议】 */
export const OBSTACLE_FX = {
  bomb: { fuse: 0.9, radius: 1.8, dmg: 60, playerDmg: 15 },
  hay: { radius: 1.6, dur: 3, slow: 50 },
  loot: { pumpkin: 70, heart: 30 },      // 二选一，加起来 100
  decoy: { radius: 3.5, dur: 3, types: ['vamp', 'zomb', 'drip', 'moth'] }, // 蜡滴、蜡烛蛾沿用僵尸、吸血鬼的近战，也吃嘲讽
};

// 可破坏物打碎后的掉落（百分数）。loot 类必掉，见 OBSTACLE_FX.loot；其余每个各掷一次南瓜和心。
export const BREAKABLE_DROPS = { pumpkin: 15, heart: 5 };

/**
 * 房间模板（改版 v3）：先定这间的战斗问题，再摆障碍。按这间刷的怪抽模板：
 *   有僵尸 → zomb（长廊、石墙，引它撞墙）；有女巫或骷髅 → ranged（柱子，绕柱躲弹）；怪多 → swarm（炸药南瓜、稻草人）；any 都能用。
 * x、y 是障碍物脚底中心的格坐标。约束（tools/test/D/check-layouts.mjs 检查）：三扇门和三个入口 2 格内空着、
 * 障碍物之间的缝 ≥ 1 格（围起来的宝箱除外）、任意入口到任意门都有路。
 */
export const TEMPLATES = {
  // 第一间教学房：两颗炸药南瓜夹着中路，吸血鬼追过来时打一下南瓜；上方一根灯柱，两个上角堆着收成
  tutorial: {
    tags: [],
    obstacles: [
      { key: 'obs_bomb', x: 5.4, y: 4.8 }, { key: 'obs_bomb', x: 9.6, y: 4.8 },
      { key: 'obs_pillar', x: 7.5, y: 3.7 }, { key: 'obs_hay', x: 4.0, y: 7.8 }, { key: 'obs_crate', x: 11.0, y: 7.8 },
      { key: 'obs_pile_pumpkin', x: 2.6, y: 2.7 }, { key: 'obs_pile_rutabaga', x: 12.4, y: 2.7 },
    ],
  },
  // 长廊：四道长石墙围出一条横路，僵尸冲撞容易撞墙
  corridor: {
    tags: ['zomb'],
    obstacles: [
      { key: 'obs_wall_long', x: 4.6, y: 3.6 }, { key: 'obs_wall_long', x: 10.4, y: 3.6 },
      { key: 'obs_wall_long', x: 4.6, y: 7.0 }, { key: 'obs_wall_ruin', x: 10.4, y: 7.0 }, { key: 'obs_crate', x: 7.5, y: 5.5 },
    ],
  },
  // 柱廊：2×2 灯柱，绕柱躲女巫和骷髅
  pillars: {
    tags: ['ranged'],
    obstacles: [
      { key: 'obs_pillar', x: 4.8, y: 3.8 }, { key: 'obs_pillar', x: 10.2, y: 3.8 },
      { key: 'obs_pillar', x: 4.8, y: 7.0 }, { key: 'obs_pillar', x: 10.2, y: 7.0 }, { key: 'obs_hay', x: 7.5, y: 5.5 },
    ],
  },
  // 火药库：三颗炸药南瓜，把怪群引过去一起炸；两个上角是南瓜堆和芜菁甘蓝堆
  powder: {
    tags: ['swarm', 'any'],
    obstacles: [
      { key: 'obs_bomb', x: 5.0, y: 4.4 }, { key: 'obs_bomb', x: 10.0, y: 4.4 }, { key: 'obs_bomb', x: 7.5, y: 6.2 },
      { key: 'obs_hay', x: 3.6, y: 8.0 }, { key: 'obs_crate', x: 11.6, y: 8.0 },
      { key: 'obs_pile_pumpkin', x: 2.6, y: 2.7 }, { key: 'obs_pile_rutabaga', x: 12.4, y: 2.7 },
    ],
  },
  // 草垛圈：中间一个木条箱被干草捆围住，拆开才拿得到；上角是柴堆和箱桶堆
  haycircle: {
    tags: ['any'],
    obstacles: [
      { key: 'obs_crate', x: 7.5, y: 5.5 },
      { key: 'obs_hay', x: 6.2, y: 5.6 }, { key: 'obs_hay', x: 8.8, y: 5.6 }, { key: 'obs_hay', x: 7.5, y: 4.5 }, { key: 'obs_hay', x: 7.5, y: 6.5 },
      { key: 'obs_pile_logs', x: 3.6, y: 3.2 }, { key: 'obs_pile_crates', x: 11.4, y: 3.2 },
    ],
  },
  // 稻草人田：两个稻草人分散近战怪，先去杀远程；上方一道荆棘篱笆当掩体
  scarecrows: {
    tags: ['swarm', 'ranged'],
    obstacles: [
      { key: 'obs_scarecrow', x: 4.4, y: 5.6 }, { key: 'obs_scarecrow', x: 10.6, y: 5.6 },
      { key: 'obs_hedge', x: 7.5, y: 4.0 }, { key: 'obs_bomb', x: 3.6, y: 8.0 }, { key: 'obs_crate', x: 11.6, y: 8.0 },
    ],
  },
  // 牧场：上方两段木栅栏，下方两道竖栅栏隔出三条道，中间一个稻草人
  pasture: {
    tags: ['zomb', 'any'],
    obstacles: [
      { key: 'obs_fence_long', x: 4.2, y: 3.4 }, { key: 'obs_fence_long', x: 10.8, y: 3.4 },
      { key: 'obs_fence_vert', x: 4.6, y: 7.6 }, { key: 'obs_fence_vert', x: 10.4, y: 7.6 },
      { key: 'obs_scarecrow', x: 7.5, y: 5.6 }, { key: 'obs_hay', x: 2.6, y: 8.2 }, { key: 'obs_pile_logs', x: 12.6, y: 8.6 },
    ],
  },
  // 迷阵：上方两道长墙、中间一道，下方两道竖墙
  maze: {
    tags: ['zomb', 'any'],
    obstacles: [
      { key: 'obs_wall_long', x: 4.0, y: 3.4 }, { key: 'obs_wall_long', x: 11.0, y: 3.4 }, { key: 'obs_wall_long', x: 7.5, y: 5.2 },
      { key: 'obs_wall_vert', x: 4.6, y: 7.6 }, { key: 'obs_wall_vert', x: 10.4, y: 7.6 },
    ],
  },
  // 石环：残墙、两段短墙、一根灯柱围成一圈掩体
  ring: {
    tags: ['ranged'],
    obstacles: [
      { key: 'obs_wall_ruin', x: 7.5, y: 3.8 }, { key: 'obs_wall_short', x: 5.2, y: 5.4 }, { key: 'obs_wall_short', x: 9.8, y: 5.4 },
      { key: 'obs_pillar', x: 7.5, y: 6.5 }, { key: 'obs_hay', x: 3.4, y: 8.0 }, { key: 'obs_bomb', x: 11.6, y: 8.0 },
    ],
  },
  // 雷区：灯柱和炸药南瓜交错，中间一道长墙
  bombfield: {
    tags: ['zomb', 'swarm'],
    obstacles: [
      { key: 'obs_pillar', x: 4.2, y: 4.0 }, { key: 'obs_pillar', x: 10.8, y: 4.0 }, { key: 'obs_wall_long', x: 7.5, y: 5.3 },
      { key: 'obs_bomb', x: 4.2, y: 7.0 }, { key: 'obs_bomb', x: 10.8, y: 7.0 },
    ],
  },
  // 丰收集市：四个角各一大堆收成，中间空地留给翻滚
  open: {
    tags: ['any', 'swarm'],
    obstacles: [
      { key: 'obs_pile_pumpkin', x: 2.6, y: 2.7 }, { key: 'obs_pile_rutabaga', x: 12.4, y: 2.7 },
      { key: 'obs_pile_hay', x: 2.7, y: 8.6 }, { key: 'obs_pile_crates', x: 12.3, y: 8.6 },
    ],
  },
  // 残墙院：一道长墙加两道竖墙围成缺口朝下的院子，院里一个木条箱；躲进去挡女巫和骷髅
  courtyard: {
    tags: ['ranged'],
    obstacles: [
      { key: 'obs_wall_long', x: 7.5, y: 3.8 }, { key: 'obs_wall_vert', x: 4.8, y: 6.2 }, { key: 'obs_wall_vert', x: 10.2, y: 6.2 },
      { key: 'obs_crate', x: 7.5, y: 5.4 }, { key: 'obs_wall_ruin', x: 2.8, y: 8.6 }, { key: 'obs_pile_pumpkin', x: 12.2, y: 8.6 },
    ],
  },
  // 翻车现场：翻倒的板车撒了一地芜菁甘蓝，旁边一颗炸药南瓜
  wreck: {
    tags: ['swarm', 'any'],
    obstacles: [
      { key: 'obs_cart', x: 6.0, y: 5.6 }, { key: 'obs_bomb', x: 9.4, y: 5.2 },
      { key: 'obs_wall_short', x: 3.6, y: 3.0 }, { key: 'obs_wall_ruin', x: 11.6, y: 3.0 },
      { key: 'obs_hay', x: 10.8, y: 8.0 }, { key: 'obs_crate', x: 3.6, y: 8.0 },
    ],
  },
  // 宝箱房、老虎机房：四个角放收成和板车当装饰
  calm: {
    tags: [],
    obstacles: [
      { key: 'obs_pile_logs', x: 2.8, y: 2.7 }, { key: 'obs_pile_rutabaga', x: 12.4, y: 2.7 },
      { key: 'obs_cart', x: 2.9, y: 8.6 }, { key: 'obs_pile_pumpkin', x: 12.3, y: 8.6 },
    ],
  },
};

/** Boss 房：只在四个边角放一点，中间留给南瓜王冲撞；上方两根灯柱照亮 */
export const BOSS_LAYOUT = [
  { key: 'obs_pillar', x: 1.7, y: 2.8 }, { key: 'obs_pillar', x: 13.3, y: 2.8 },
  { key: 'obs_crate', x: 1.6, y: 9.0 }, { key: 'obs_crate', x: 13.4, y: 9.0 },
];

/** 旧的 9 套固定摆法已由 TEMPLATES 取代，保留空数组给旧代码引用 */
export const LAYOUTS = [];
