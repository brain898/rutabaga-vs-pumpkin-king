// 局内存档：每走进一间房记一次本局状态，中途关掉游戏，下次在标题画面点「继续」从这间房重新开始。
// 只记进门那一刻：房间打到一半退出，回来要重打这一间（血量、南瓜、灯火都回到进门时）。
// 一局结束（死亡、通关）或开新局时清掉。调试网址（?level= ?boss= ?secret= ?god=）开的局不存，也不覆盖已有存档。
// 局外进度（灯火、营地升级、救出的伙伴）在 core/save.js，和这里分开。
import { run } from './run-state.js';

const KEY = 'rutabaga.run.v1';
/** 跨房间保留、需要存下来的 run 字段（见 core/run-state.js 的 reset） */
const FIELDS = ['mode', 'path', 'roomIndex', 'levelUsed', 'perks', 'buffs', 'passives', 'flatHp', 'hp', 'pumpkins',
  'weapons', 'activeSlot', 'lantern', 'rescued', 'guardsDown', 'kingDown', 'lore', 'roomsCleared', 'cards',
  'rerollCount', 'slotCount', 'stats'];

function read() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || 'null');
    return d && d.v === 1 && d.map?.rows?.length && d.node?.id ? d : null;
  } catch (e) { return null; }
}

export const runSave = {
  /** 有没有能继续的一局；有就返回 { level, room }（第几章、本章第几间） */
  peek() {
    const d = read();
    return d ? { level: d.node.level, room: d.node.depth + 1 } : null;
  },
  /** 记下本局当前状态（RoomScene 进门时调用） */
  write() {
    const d = { v: 1, at: Date.now(), map: { level: run.map.level, rows: run.map.rows }, node: run.node };
    for (const f of FIELDS) d[f] = run[f];
    try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 存不了就只是不能继续，游戏照常 */ }
  },
  /** 把存档读回 run，成功返回 true（之后直接进 Room 场景） */
  restore() {
    const d = read();
    if (!d) return false;
    run.reset();
    for (const f of FIELDS) if (d[f] !== undefined) run[f] = d[f];
    const byId = new Map();
    d.map.rows.flat().forEach((n) => byId.set(n.id, n));
    run.map = { level: d.map.level, rows: d.map.rows, byId };
    run.node = byId.get(d.node.id) || d.node;
    return true;
  },
  clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* 同上 */ }
  },
};
