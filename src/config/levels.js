// 关卡和路线（大改造第一期：整关路线图 + 新房间类型；午夜时钟改成通关后才开的午夜模式）。
// 每关走 length 间房：第 1 间固定（first），倒数第 2 间固定篝火，最后 1 间固定（last：守门首领或 Boss 房），
// 中间按路线图选门，门上标着下一间是什么（战斗 / 精英 / 宝箱 / 老虎机 / 商店 / 救援 / 挑战），不回头。
// 怪物组合：spawns = { 类型 id: 数量 }。类型 id：vamp 吸血鬼、zomb 僵尸、witch 女巫、skel 骷髅、drip 蜡滴、moth 蜡烛蛾、miller 蜡磨坊主（只作首领）、king 南瓜王。
// 第二期批次 4：第三关插入 The Candle Mill（地面图 ground_level4），庄园顺延为第四关、不设救援房（story.js 的 RESCUES 只有三位）。
// hpMul / atkMul：这一关怪物的血量、攻击倍率（替代 v2 的「每关 +15%」，第一关降血让开局不那么硬）【建议】。
// 午夜模式里时钟每间战斗房重置，时长和分档增益见 MIDNIGHT。
export const LEVELS = [
  {
    name: 'The Rutabaga Field',
    ground: 'ground_level1',
    length: 8, // 第 1 间 + 5 排分岔 + 篝火 + 守门首领
    hpMul: 0.7, atkMul: 1,
    first: { type: 'combat', spawns: { vamp: 2 }, layout: 'tutorial' },
    // 守门首领：champion 是一只放大的精英怪，有自己的名字和 Boss 血条；texture 换成首领自己的图（不染色）；spawns 是一起出来的小怪
    last: {
      type: 'guard', spawns: { vamp: 2 },
      champion: { type: 'zomb', cast: 'warden', texture: 'warden', hp: 1000, size: 1.8, affixes: ['armored'] },
    },
    combat: [{ vamp: 2, zomb: 1 }, { vamp: 1, zomb: 1, skel: 1 }, { zomb: 1, vamp: 1, witch: 1 }, { vamp: 3 }],
    elite: [{ vamp: 3, zomb: 1, witch: 1 }, { zomb: 2, vamp: 1, skel: 1 }],
    /** 战斗房第二波的概率（%），第 depth 排起才有 */
    wave2: { chance: 30, from: 3 },
    /** 精英房里几只带词缀、每只几条词缀 */
    elites: { count: 1, affixes: 1 },
    /** 救援房：三小波 */
    rescue: [{ vamp: 2 }, { zomb: 1, vamp: 1 }, { vamp: 2, witch: 1 }],
    /** 第 1 排里一定有宝箱房（首关保底拿第二把武器） */
    treasureAt: 1,
  },
  {
    name: 'The Pumpkin Patch',
    ground: 'ground_level2',
    length: 8,
    hpMul: 1, atkMul: 1.1,
    first: { type: 'combat', spawns: { vamp: 3, zomb: 1 } },
    last: {
      type: 'guard', spawns: { skel: 2 },
      champion: { type: 'witch', cast: 'hexmother', texture: 'hexmother', hp: 1100, size: 1.9, affixes: ['blazing', 'cursed'] },
    },
    combat: [{ vamp: 3, zomb: 1 }, { vamp: 2, skel: 1, witch: 1 }, { zomb: 2, skel: 1, vamp: 1 }, { witch: 2, vamp: 2 }],
    elite: [{ vamp: 3, zomb: 1, skel: 1, witch: 1 }, { zomb: 2, witch: 2, vamp: 1 }],
    wave2: { chance: 45, from: 2 },
    elites: { count: 2, affixes: 1 },
    rescue: [{ vamp: 2, skel: 1 }, { zomb: 2 }, { witch: 1, vamp: 2, skel: 1 }],
  },
  {
    name: 'The Candle Mill',
    ground: 'ground_level4',
    length: 8,
    hpMul: 1.1, atkMul: 1.15,
    first: { type: 'combat', spawns: { moth: 3, drip: 1 } },
    // 守门首领 The Wax Miller：专门的震地 AI（enemies/wax-miller.js），举磨盘蓄力后砸地、溅出减速蜡池；留火词缀当作一路滴下的热蜡【建议】
    last: {
      type: 'guard', spawns: { moth: 3 },
      champion: { type: 'miller', cast: 'waxmiller', texture: 'waxmiller', hp: 1300, size: 2.0, affixes: ['blazing'] },
    },
    combat: [{ moth: 3, drip: 1 }, { drip: 2, moth: 2 }, { moth: 2, drip: 1, witch: 1 }, { moth: 4, skel: 1 }],
    elite: [{ drip: 2, moth: 3, witch: 1 }, { moth: 4, drip: 1, skel: 1 }],
    wave2: { chance: 50, from: 2 },
    elites: { count: 2, affixes: 1 },
    rescue: [{ moth: 3 }, { drip: 2 }, { moth: 2, drip: 1, witch: 1 }],
  },
  {
    name: "The Pumpkin King's Manor",
    ground: 'ground_level3',
    length: 8,
    hpMul: 1.2, atkMul: 1.2,
    first: { type: 'combat', spawns: { zomb: 2, vamp: 2 } },
    last: { type: 'boss', spawns: { king: 1, skel: 2 } },
    combat: [{ skel: 2, vamp: 2, witch: 1 }, { zomb: 2, vamp: 2, skel: 1 }, { zomb: 1, skel: 1, witch: 2 }, { vamp: 4, zomb: 1 }],
    elite: [{ skel: 2, vamp: 2, zomb: 1, witch: 1 }, { zomb: 3, vamp: 2, witch: 1 }],
    wave2: { chance: 55, from: 1 },
    elites: { count: 2, affixes: 2 },
    // 不设救援房：路线图在 RESCUES 没有这一关的伙伴时不摆救援房（core/route.js）
  },
];

/** 逐关变难：按上面每关的 hpMul / atkMul（mode 'table'）。enabled: false 时全部按 1 */
export const DIFFICULTY = { enabled: true, mode: 'table' };

/**
 * 路线图（大改造第一期）：每关进门前就生成整张图（core/route.js 的 genMap），Tab 随时看。
 * 第 0 排是开局房，最后一排是守门首领 / Boss，倒数第二排固定篝火；中间每排 widths 里随机几个节点，
 * 每个节点连向下一排 1～2 个（房间最多开两扇门）。
 * quota：每关中间排各种特殊房间的个数，其余按 fill 权重填战斗或精英。minRow：最早出现在第几排。
 * clearHeal：清完一间战斗房回多少血【建议】；elitePumpkinMul：精英房南瓜掉率倍数。
 */
export const ROUTE = {
  widths: [2, 3],
  quota: { treasure: 1, shop: 1, rescue: 1, slots: 1, challenge: 1, elite: 1 },
  minRow: { shop: 2, rescue: 2, elite: 2, challenge: 2, slots: 1, treasure: 1 },
  fill: { combat: 5, elite: 1 },
  clearHeal: 6,
  elitePumpkinMul: 2,
  /** 宝箱房里有一把是雕刻版的概率（%） */
  treasureEnhChance: 15,
};

/**
 * 篝火房：二选一，休息回 heal% 最大血量，或者雕刻一把武器（见 actions.js 的 CARVINGS）。
 * 商店：三个台子，价格见 prices（南瓜）。挑战房：tasks 里随机一个条件，做到了给一张行为卡三选一 + reward 个南瓜。
 */
export const REST = { heal: 45 };
export const SHOP = { prices: { heart: 4, card: 6, weapon: 9, carve: 8 }, heartHeal: 35 };
export const CHALLENGE = {
  tasks: [
    { id: 'nohit', label: 'Trial of the Untouched', desc: 'Clear the room without getting hit' },
    { id: 'quick', label: 'Trial of Haste', desc: 'Clear the room in 25 seconds', seconds: 25 },
  ],
  reward: 5,
};

/**
 * 午夜时钟（官方主题灵感「Turn into a Pumpkin」）：每间战斗房从 21:00 走到 24:00。
 * 只在战斗房（combat / elite / guard）里走；宝箱房、老虎机房、Boss 房、结算时停。
 * 整点逐档加压，只作用于当前房间；下一间房重新计时。南瓜王不吃时钟增益。
 * warn：剩多少秒开始滴答提醒。
 */
export const MIDNIGHT = {
  enabled: true, // 只在午夜模式里生效（见 meta.js 的 MIDNIGHT_MODE），普通模式不计时
  startHour: 21,
  roomSeconds: 30, // 每间战斗房秒数【建议】
  // spd：走路移速倍率；dmg：伤害倍率；cd：攻击冷却倍率，越小出招越频繁。
  // pspd：怪物弹速倍率；dash：僵尸冲刺速度倍率，独立于 spd。未写的倍率默认 1。
  stages: [ // 22、23 点小幅加压，午夜明显跳档；tint 为常驻泛红。
    { hour: 22, spd: 1.1, dmg: 1.08, cd: 1, pspd: 1, tint: 0xffe5df },
    { hour: 23, spd: 1.2, dmg: 1.16, cd: 1, pspd: 1, tint: 0xffc4b8 },
    { hour: 24, spd: 1.5, dmg: 1.25, cd: 0.6, pspd: 1.3, dash: 1.3, tint: 0xff9a8a },
  ],
  warn: 5,
  bonus: { perSeconds: 10, max: 2 }, // 剩余秒数向下取整换南瓜，最多够抽一次老虎机【建议】
};
