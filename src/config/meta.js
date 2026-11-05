// 局外成长（大改造第一期）：地窖营地。每局结束（死亡或通关）按表现给「灯火 Embers」，存档里攒着，在营地里买永久升级。
// 存档在 core/save.js（localStorage）。数值都是【建议】。

/** 一局结束时给多少灯火 */
export const EMBERS = {
  perRoom: 2,       // 每清一间战斗类房间
  perKills: 6,      // 每杀这么多只怪给 1
  guard: 12,        // 打败守门首领
  boss: 30,         // 打败南瓜王
  rescue: 8,        // 每救出一位
  midnightMul: 1.5, // 午夜模式倍率
};

/**
 * 营地升级。cost：价格；max：最多买几级（不写 = 1）；requires：前置升级。效果在 core/run-state.js 的 reset() 里读。
 *   weapon：解锁一把武器进入宝箱房、老虎机的奖池（没解锁的不会出现）
 */
export const UPGRADES = [
  { id: 'rind', label: 'Thicker Rind', desc: '+15 Max HP', cost: 15, max: 3 },
  { id: 'seeds', label: 'Pocket Seeds', desc: 'Start with 4 pumpkins', cost: 12, max: 2 },
  { id: 'flame', label: 'Steady Flame', desc: 'Lantern starts half full', cost: 20 },
  { id: 'hammer', label: 'Old Mallet', desc: 'Hammer can appear in runs', cost: 18, weapon: 'hammer' },
  { id: 'staff', label: 'Hex Staff', desc: 'Staff can appear in runs', cost: 18, weapon: 'staff' },
  { id: 'carved', label: 'Old Carving', desc: 'Treasure weapons come carved', cost: 30 },
  { id: 'reroll', label: 'Lucky Charm', desc: 'First reroll each room is free', cost: 25 },
  { id: 'second', label: 'Spare Weapon', desc: 'Start with a random 2nd weapon', cost: 35 },
];

/** 开局就解锁的武器（其余在营地买） */
export const STARTING_WEAPONS = ['sword', 'bow', 'axe'];

/**
 * 午夜模式：通关一次后在营地打开。打开后每间战斗房有原来的午夜时钟（见 levels.js 的 MIDNIGHT），
 * 怪物血量和攻击再乘 hpMul、atkMul，灯火奖励按 EMBERS.midnightMul 加倍。
 */
export const MIDNIGHT_MODE = { hpMul: 1.25, atkMul: 1.15 };
