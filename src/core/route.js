// 路线（改版 v3：分岔门）。一局 = 3 关，每关走 length 间房：第 1 间、最后 1 间固定，中间每清完一间开 2～3 扇门，
// 每扇门通向一种房间（战斗 / 精英 / 宝箱 / 老虎机）。玩家选一扇走进去，不回头。
// 房间节点 node：{ level, depth, type, spawns, layout, levelName, ground, boss, fight, elite, entry }
//   type：combat 战斗 / elite 精英 / guard 守门（每关最后一间）/ boss / treasure 宝箱 / slots 老虎机
//         secret 隐藏房间（只有网址 ?secret=1 进得去：全部武器、自选卡牌，门通向第 1 关和 Boss 房）
//   fight：要不要打怪（清完才开门、给卡牌）；entry：从哪一边进来（bottom / left / right，进房间时填）
import { CONFIG } from '../config/index.js';

const FIGHT_TYPES = ['combat', 'elite', 'guard', 'boss'];

/** 门上显示的文字和图标（图标是现有素材的 key，缺图时 room 模块画一个代码图形） */
export const DOOR_INFO = {
  combat: { label: 'FIGHT', icon: 'weapon_sword', color: '#f3e9dc' },
  elite: { label: 'ELITE  x2 PUMPKINS', icon: 'enemy_zombie', color: '#ff6a5e' },
  treasure: { label: 'TREASURE', icon: 'weapon_hammer_plus', color: '#ffd36b' },
  slots: { label: 'LUCKY SLOTS', icon: 'slot_machine', color: '#ff9a2e' },
  guard: { label: 'GUARDIAN', icon: 'enemy_witch', color: '#ff6a5e' },
  boss: { label: 'THE PUMPKIN KING', icon: 'boss_phase1', color: '#ff6a5e' },
  secret: { label: 'SECRET ARMORY', icon: 'card_rare', color: '#ffd36b' },
  descend: { label: 'NEXT FIELD', icon: 'pickup_pumpkin', color: '#9be29b' },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

export function levelCfg(level) { return CONFIG.levels[level - 1]; }

/** 造一个房间节点 */
export function makeNode(level, depth, type, extra = {}) {
  const lv = levelCfg(level);
  let spawns = {};
  if (type === 'combat') spawns = extra.spawns || pick(lv.combat);
  else if (type === 'elite') spawns = pick(lv.elite);
  else if (type === 'guard' || type === 'boss') spawns = lv.last.spawns;
  return {
    level, depth, type, spawns: { ...spawns }, layout: extra.layout || null,
    levelName: lv.name, ground: lv.ground,
    boss: type === 'boss', fight: FIGHT_TYPES.includes(type), elite: type === 'elite',
    entry: 'bottom',
  };
}

/** 某一关的第 1 间 */
export function firstNode(level) {
  const f = levelCfg(level).first;
  return makeNode(level, 0, f.type, f);
}

/** 一局一共多少间房（统计用） */
export function totalRooms() { return CONFIG.levels.reduce((s, lv) => s + lv.length, 0); }

/**
 * 当前房间清完后能走的门。返回节点数组（0～maxDoors 个）；最后一关的最后一间（Boss 房）返回空数组。
 * @param {object} node 当前房间节点
 * @param {object} used 本关已经出现过几次的房间类型 { treasure, slots }
 * @param {number} maxDoors 这间房最多能开几扇门（入口那一面不开门）
 */
export function nextOptions(node, used, maxDoors = 3) {
  if (node.type === 'secret') {
    const last = CONFIG.levels.length;
    return [{ ...firstNode(1), descend: true }, makeNode(last, levelCfg(last).length - 1, 'boss')];
  }
  const lv = levelCfg(node.level), next = node.depth + 1;
  if (next >= lv.length) {
    if (node.level >= CONFIG.levels.length) return [];
    return [{ ...firstNode(node.level + 1), descend: true }];
  }
  if (next === lv.length - 1) return [makeNode(node.level, next, lv.last.type)];

  const R = CONFIG.route;
  const n = Math.min(maxDoors, randInt(R.doors.min, R.doors.max));
  const cap = (t) => (R.maxPerLevel[t] == null ? Infinity : R.maxPerLevel[t]) - (used[t] || 0);
  const types = [];
  if (lv.treasureAt === next && cap('treasure') > 0) types.push('treasure');
  // 按权重抽，不重复；宝箱、老虎机受每关次数限制
  let guard = 0;
  while (types.length < n && guard++ < 50) {
    const pool = Object.entries(R.weights).filter(([t, w]) => w > 0 && !types.includes(t) && cap(t) > 0);
    if (!pool.length) break;
    const tot = pool.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * tot, t = pool[0][0];
    for (const [k, w] of pool) { r -= w; if (r <= 0) { t = k; break; } }
    types.push(t);
  }
  // 至少一扇要打架（战斗或精英），否则把最后一扇换成战斗
  if (!types.some((t) => t === 'combat' || t === 'elite')) types[types.length - 1] = 'combat';
  return types.sort(() => Math.random() - 0.5).map((t) => makeNode(node.level, next, t));
}

/** 门的类型 key（descend 优先，用来查 DOOR_INFO） */
export function doorKind(node) { return node.descend ? 'descend' : node.type; }
