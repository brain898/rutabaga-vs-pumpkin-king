// 路线（大改造第一期：整关路线图）。进入一关时生成整张图（genMap），每个节点连向下一排 1～2 个节点，
// 房间里的门就是当前节点的 next。图在 HUD 里按 Tab 随时能看（ui/map.js）。
// 房间节点 node：{ id, level, depth, col, width, next, type, spawns, waves, layout, levelName, ground, boss, fight, elite, entry, ... }
//   type：combat 战斗 / elite 精英 / guard 守门首领（每关最后一间）/ boss / treasure 宝箱 / slots 老虎机
//         shop 商店 / rest 篝火 / rescue 救援 / challenge 挑战
//         secret 隐藏房间（只有网址 ?secret=1 进得去：全部武器、自选卡牌，门通向第 1 关和 Boss 房）
//   fight：要不要打怪（清完才开门、给卡牌）；waves：第 2 波起的怪（第 1 波是 spawns）；entry：从哪一边进来
import { CONFIG } from '../config/index.js';

const FIGHT_TYPES = ['combat', 'elite', 'guard', 'boss', 'rescue', 'challenge'];

/** 门上显示的文字和图标（图标是现有素材的 key，缺图时 room 模块画一个代码图形） */
export const DOOR_INFO = {
  combat: { label: 'FIGHT', icon: 'weapon_sword', color: '#f3e9dc' },
  elite: { label: 'ELITE', icon: 'enemy_zombie', color: '#ff6a5e' },
  treasure: { label: 'TREASURE', icon: 'weapon_hammer_plus', color: '#ffd36b' },
  slots: { label: 'LUCKY SLOTS', icon: 'slot_machine', color: '#ff9a2e' },
  shop: { label: 'MANGEL\'S STALL', icon: 'pickup_pumpkin', color: '#ffd36b' },
  rest: { label: 'CAMPFIRE', icon: 'fx_ember', color: '#ffb35a' },
  rescue: { label: 'RESCUE', icon: 'hero', color: '#9be29b' },
  challenge: { label: 'TRIAL', icon: 'card_rare', color: '#c8a0ff' },
  guard: { label: 'GUARDIAN', icon: 'enemy_witch', color: '#ff6a5e' },
  boss: { label: 'THE PUMPKIN KING', icon: 'boss_phase1', color: '#ff6a5e' },
  secret: { label: 'SECRET ARMORY', icon: 'card_rare', color: '#ffd36b' },
  descend: { label: 'NEXT FIELD', icon: 'pickup_pumpkin', color: '#9be29b' },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };

export function levelCfg(level) { return CONFIG.levels[level - 1]; }

/** 造一个房间节点（不在图上，调试和隐藏房间用；图上的节点由 genMap 造） */
export function makeNode(level, depth, type, extra = {}) {
  const lv = levelCfg(level);
  let spawns = {}, waves = [];
  if (type === 'combat' || type === 'challenge') {
    spawns = extra.spawns || pick(lv.combat);
    const w2 = lv.wave2;
    if (!extra.spawns && w2 && depth >= w2.from && Math.random() * 100 < w2.chance) waves.push({ ...pick(lv.combat) });
  } else if (type === 'elite') {
    spawns = pick(lv.elite);
    waves.push({ ...pick(lv.combat) });
  } else if (type === 'rescue') {
    spawns = lv.rescue[0];
    waves = lv.rescue.slice(1).map((w) => ({ ...w }));
  } else if (type === 'guard' || type === 'boss') spawns = lv.last.spawns;
  const task = type === 'challenge' ? pick(CONFIG.challenge.tasks) : null;
  return {
    id: extra.id || `${level}-${depth}-${type}`,
    level, depth, col: extra.col ?? 0, width: extra.width ?? 1, next: [],
    type, spawns: { ...spawns }, waves, layout: extra.layout || null, task,
    champion: type === 'guard' ? lv.last.champion || null : null,
    levelName: lv.name, ground: lv.ground,
    boss: type === 'boss', fight: FIGHT_TYPES.includes(type), elite: type === 'elite' || type === 'guard',
    entry: 'bottom',
  };
}

/**
 * 生成一关的整张路线图。返回 { level, rows: node[][], byId: Map }，rows[0] 是开局房，rows.at(-1) 是守门 / Boss。
 * 中间排的房间类型按 ROUTE.quota 摆，摆不下的（排数不够）就少摆；其余按 ROUTE.fill 权重填战斗或精英。
 */
export function genMap(level) {
  const lv = levelCfg(level), R = CONFIG.route, L = lv.length;
  const rows = [];
  rows.push([{ type: lv.first.type, extra: { ...lv.first } }]);
  const mid = L - 3; // 中间排数
  for (let r = 1; r <= mid; r++) {
    // 第 1 排最多 2 个节点（开局房只能开两扇门）
    const w = r === 1 ? 2 : randInt(R.widths[0], R.widths[1]);
    rows.push(Array.from({ length: w }, () => ({ type: null, extra: {} })));
  }
  rows.push([{ type: 'rest', extra: {} }]);
  rows.push([{ type: lv.last.type, extra: {} }]);

  // ---------- 摆特殊房间 ----------
  const slots = [];
  for (let r = 1; r <= mid; r++) rows[r].forEach((n, c) => slots.push({ r, c, n }));
  const free = (type) => shuffle(slots.filter((s) => !s.n.type && s.r >= (R.minRow[type] ?? 1)
    // 同一排不放两间同类特殊房
    && !rows[s.r].some((o) => o.type === type)));
  const place = (type) => { const s = free(type)[0]; if (s) s.n.type = type; return !!s; };
  if (lv.treasureAt) {
    const s = shuffle(slots.filter((x) => x.r === lv.treasureAt && !x.n.type))[0];
    if (s) s.n.type = 'treasure';
  }
  for (const [type, n] of Object.entries(R.quota)) {
    if (type === 'rescue' && !CONFIG.story.RESCUES[level - 1]) continue; // 这一关没有要救的伙伴（第四关庄园）
    const have = slots.filter((s) => s.n.type === type).length;
    for (let i = have; i < n; i++) place(type);
  }
  const fillTot = Object.values(R.fill).reduce((a, b) => a + b, 0);
  for (const s of slots) {
    if (s.n.type) continue;
    let x = Math.random() * fillTot;
    s.n.type = 'combat';
    for (const [t, w] of Object.entries(R.fill)) { x -= w; if (x <= 0) { s.n.type = t; break; } }
    if (s.r < (R.minRow.elite ?? 1) && s.n.type === 'elite') s.n.type = 'combat';
  }

  // ---------- 造节点 ----------
  const built = rows.map((row, r) => row.map((n, c) => makeNode(level, r, n.type, { ...n.extra, id: `${level}-${r}-${c}`, col: c, width: row.length })));

  // ---------- 连线：每个节点连下一排离它最近的 1 个，一半概率再连第二近的；没人连的节点挂到最近、还没满 2 条的父节点上 ----------
  const pos = (n) => (n.col + 0.5) / n.width;
  for (let r = 0; r < built.length - 1; r++) {
    const cur = built[r], nxt = built[r + 1];
    for (const n of cur) {
      const order = nxt.slice().sort((a, b) => Math.abs(pos(a) - pos(n)) - Math.abs(pos(b) - pos(n)));
      n.next.push(order[0].id);
      if (order[1] && Math.abs(pos(order[1]) - pos(n)) <= 0.5 && Math.random() < 0.5) n.next.push(order[1].id);
    }
    for (const child of nxt) {
      if (cur.some((n) => n.next.includes(child.id))) continue;
      const parents = cur.filter((n) => n.next.length < 2).sort((a, b) => Math.abs(pos(a) - pos(child)) - Math.abs(pos(b) - pos(child)));
      (parents[0] || cur[0]).next.push(child.id);
    }
    // 门按从左到右排
    for (const n of cur) n.next.sort((a, b) => nxt.findIndex((x) => x.id === a) - nxt.findIndex((x) => x.id === b));
  }
  const byId = new Map();
  built.flat().forEach((n) => byId.set(n.id, n));
  return { level, rows: built, byId };
}

/** 一局一共多少间房（统计用：每关 length 间） */
export function totalRooms() { return CONFIG.levels.reduce((s, lv) => s + lv.length, 0); }

/**
 * 当前房间清完后能走的门。返回节点数组；最后一关的最后一间返回空数组。
 * @param {object} node 当前房间节点
 * @param {object} map 本关路线图（run.map），节点不在图上（调试进的房间）时按深度从图上随便挑
 * @param {number} maxDoors 这间房最多能开几扇门（入口那一面不开门）
 */
export function nextOptions(node, map, maxDoors = 2) {
  if (node.type === 'secret') {
    const last = CONFIG.levels.length;
    return [{ ...genMap(1).rows[0][0], descend: true }, makeNode(last, levelCfg(last).length - 1, 'boss')];
  }
  const lv = levelCfg(node.level), next = node.depth + 1;
  if (next >= lv.length) {
    if (node.level >= CONFIG.levels.length) return [];
    return [{ level: node.level + 1, descend: true, type: 'combat', levelName: levelCfg(node.level + 1).name, id: 'descend' }];
  }
  if (!map || map.level !== node.level) return [makeNode(node.level, next, next === lv.length - 1 ? lv.last.type : 'combat')];
  const onMap = map.byId.get(node.id);
  const ids = onMap ? onMap.next : map.rows[next].slice(0, maxDoors).map((n) => n.id);
  return ids.slice(0, maxDoors).map((id) => map.byId.get(id));
}

/** 门的类型 key（descend 优先，用来查 DOOR_INFO） */
export function doorKind(node) { return node.descend ? 'descend' : node.type; }
