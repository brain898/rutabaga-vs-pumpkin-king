// 关卡和路线（改版方案 v3：分岔门 + 午夜时钟，10/10 定）。
// 每关走 length 间房：第 1 间固定（first），最后 1 间固定（last：守门房或 Boss 房），中间每清完一间就开 2～3 扇门，
// 每扇门上标着下一间是什么（战斗 / 精英 / 宝箱 / 老虎机），玩家选一扇走进去，不回头。
// 怪物组合：spawns = { 类型 id: 数量 }。类型 id：vamp 吸血鬼、zomb 僵尸、witch 女巫、skel 骷髅、king 南瓜王。
// hpMul / atkMul：这一关怪物的血量、攻击倍率（替代 v2 的「每关 +15%」，第一关降血让开局不那么硬）【建议】。
// 午夜时钟每间战斗房重置，时长和分档增益见 MIDNIGHT。
export const LEVELS = [
  {
    name: 'The Rutabaga Field',
    ground: 'ground_level1',
    length: 5, // 3次中间选门，奖励房上限不变，每关至少3场战斗
    hpMul: 0.7, atkMul: 1,
    first: { type: 'combat', spawns: { vamp: 2 }, layout: 'tutorial' },
    last: { type: 'guard', spawns: { zomb: 1, vamp: 2, witch: 1 } },
    combat: [{ vamp: 2, zomb: 1 }, { vamp: 1, zomb: 1, skel: 1 }, { zomb: 1, vamp: 1, witch: 1 }],
    elite: [{ vamp: 3, zomb: 1, witch: 1 }, { zomb: 2, vamp: 1, skel: 1 }],
    /** 第 1 间清完后的门里一定有宝箱房（首层保底拿第二把武器） */
    treasureAt: 1,
  },
  {
    name: 'The Pumpkin Patch',
    ground: 'ground_level2',
    length: 5,
    hpMul: 1, atkMul: 1.1,
    first: { type: 'combat', spawns: { vamp: 3, zomb: 1 } },
    last: { type: 'guard', spawns: { vamp: 2, zomb: 2, skel: 1, witch: 1 } },
    combat: [{ vamp: 3, zomb: 1 }, { vamp: 2, skel: 1, witch: 1 }, { zomb: 2, skel: 1, vamp: 1 }],
    elite: [{ vamp: 3, zomb: 1, skel: 1, witch: 1 }, { zomb: 2, witch: 2, vamp: 1 }],
  },
  {
    name: "The Pumpkin King's Manor",
    ground: 'ground_level3',
    length: 5,
    hpMul: 1.2, atkMul: 1.2,
    first: { type: 'combat', spawns: { zomb: 2, vamp: 2 } },
    last: { type: 'boss', spawns: { king: 1, skel: 2 } },
    combat: [{ skel: 2, vamp: 2, witch: 1 }, { zomb: 2, vamp: 2, skel: 1 }, { zomb: 1, skel: 1, witch: 2 }],
    elite: [{ skel: 2, vamp: 2, zomb: 1, witch: 1 }, { zomb: 3, vamp: 2, witch: 1 }],
  },
];

/** 逐关变难：按上面每关的 hpMul / atkMul（mode 'table'）。enabled: false 时全部按 1 */
export const DIFFICULTY = { enabled: true, mode: 'table' };

/**
 * 分岔门。
 * weights：抽门时各类房间的权重；maxPerLevel：每关最多出现几次（宝箱、老虎机）。
 * 门数在 doors.min～max 之间随机，至少有一扇是战斗或精英。
 * clearHeal：清完一间战斗房回多少血【建议】；elitePumpkinMul：精英房南瓜掉率倍数。
 */
export const ROUTE = {
  doors: { min: 2, max: 3 },
  weights: { combat: 3, elite: 1.4, treasure: 1.2, slots: 1.1 },
  maxPerLevel: { treasure: 1, slots: 1 },
  clearHeal: 8,
  elitePumpkinMul: 2,
  /** 宝箱房里有一把是强化版的概率（%） */
  treasureEnhChance: 15,
};

/**
 * 午夜时钟（官方主题灵感「Turn into a Pumpkin」）：每间战斗房从 21:00 走到 24:00。
 * 只在战斗房（combat / elite / guard）里走；宝箱房、老虎机房、Boss 房、结算时停。
 * 整点逐档加压，只作用于当前房间；下一间房重新计时。南瓜王不吃时钟增益。
 * warn：剩多少秒开始滴答提醒。
 */
export const MIDNIGHT = {
  enabled: true,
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
