// 小怪。负责人：子 agent B（可在这里加字段，改已有数值要在任务报告里说明）。
// 类型 id 和数值测试机一致：vamp 吸血鬼、zomb 僵尸、witch 女巫；测试机没有骷髅，游戏里新增 skel。
// 吸血鬼、僵尸、女巫：v2 第三节【测】，字段名和测试机 MON_FIELDS 一致（count 是测试机的每波数量，游戏里不用，刷怪看 levels.js）。
// 骷髅：v2 第四节。距离：格；速度：格/秒；时间：秒。
export const MONSTERS = {
  vamp: { name: 'Vampire', count: 2, hp: 100, spd: 2.6, dmg: 10, cd: 1, reach: 0.5, biteTime: 0.39, biteTol: 0.1 }, // biteTime 撕咬前摇（秒）、biteTol 咬中容差（格，测试机 6 像素）
  // wallStun：冲撞撞上石头、石墙、栅栏后眩晕多少秒；stunDmgMul：眩晕时受到的伤害倍率（改版 v3）【建议】
  zomb: { name: 'Zombie', count: 1, hp: 100, spd: 1.3, dmg: 15, cd: 2.5, trigger: 4, tele: 0.6, dash: 9, dashDur: 0.45, wallStun: 1.5, stunDmgMul: 1.5 },
  // 第 4 章 The Candle Mill（第二期批次 4）：drip 蜡滴沿用僵尸的预警冲撞，冲撞停下时脚下留一摊蜡池（pool：持续 life 秒、半径 radius 格，
  // 主角站在里面移速只剩 slow%）；moth 蜡烛蛾沿用吸血鬼的贴身撕咬，血少、更快，成群出现【建议】
  drip: { name: 'Wax Drip', count: 1, hp: 90, spd: 1.2, dmg: 12, cd: 2.8, trigger: 4, tele: 0.6, dash: 8, dashDur: 0.45, wallStun: 1.5, stunDmgMul: 1.5, pool: { life: 4, radius: 0.9, slow: 55 } },
  // miller：第三关守门首领 The Wax Miller 的震地（只作 champion，血量和体型在 levels.js 里覆盖）。trigger 多近开始蓄力，windup 举磨盘蓄力秒数，
  // slamRadius 砸地伤害半径（格，不随首领放大），recover 砸完收势秒数（反打窗口），pools 砸地溅出几摊蜡池（规格同 drip.pool）【建议】
  miller: { name: 'Wax Miller', hp: 300, spd: 1.5, dmg: 18, cd: 2.2, trigger: 3.2, windup: 0.9, slamRadius: 2.4, recover: 0.7, pools: 3 },
  moth: { name: 'Candle Moth', count: 3, hp: 55, spd: 3.1, dmg: 7, cd: 1.1, reach: 0.4, biteTime: 0.32, biteTol: 0.1 },
  witch: { name: 'Witch', count: 1, hp: 100, spd: 1.8, dmg: 8, cd: 1.8, keep: 5, pspd: 5, band: 0.5, castRange: 11, range: 14, castTime: 0.2 }, // band 保持距离的容差带（格）、castRange 多近才扔、range 南瓜最远飞多少格、castTime 施法小动作
  skel: {
    name: 'Skeleton',
    hp: 100,          // 【定】
    keep: 4,          // 保持距离【定】
    boneRange: 5,     // 骨头飞出距离【定】
    pileTime: 3,      // 骨头堆持续【定】
    pileShake: 1,     // 最后 1 秒抖动【定】
    reviveHp: 50,     // 重组后血量【定】
    maxRevives: 1,    // 每只只能重组一次【定】
    spd: 1.5,         // 【建议】
    boneSpd: 7,       // 去程回程同速【建议】
    dmg: 8,           // 去程、回程各能打中一次【建议】
    windup: 0.4,      // 扔骨头前摇【建议】
    cdAfterCatch: 0.8, // 骨头回手后再等多久才扔下一根【建议】
    band: 0.5,        // 保持距离的容差带（格），写法同女巫
    throwRange: 6,    // 距玩家多近才扔骨头（格）
  },
};

/** 碰撞半径和显示大小（格）。半径按测试机换算：玩家 18px、吸血鬼 17px、僵尸 21px、女巫 17px（测试机 1 格 = 60px） */
export const MONSTER_DISPLAY = {
  vamp: { texture: 'enemy_vampire', radius: 0.28, canvas: 1.5, burst: 0x8a1030 },
  zomb: { texture: 'enemy_zombie', radius: 0.35, canvas: 1.6, burst: 0x6bbf4a },
  witch: { texture: 'enemy_witch', radius: 0.28, canvas: 1.7, burst: 0x9a5cd0, shot: { texture: 'proj_hex', h: 0.7, r: 0.14 } },
  drip: { texture: 'waxdrip', radius: 0.33, canvas: 1.4, burst: 0xffe08a },
  miller: { texture: 'waxmiller', radius: 0.32, canvas: 1.6, burst: 0xffe08a },
  moth: { texture: 'candlemoth', radius: 0.24, canvas: 1.3, burst: 0xc8a8e0 },
  skel: { texture: 'enemy_skeleton', radius: 0.3, canvas: 1.6, pileTexture: 'skeleton_pile', burst: 0xf0ead8, shot: { texture: 'proj_bone', w: 0.8, r: 0.16 } },
};
