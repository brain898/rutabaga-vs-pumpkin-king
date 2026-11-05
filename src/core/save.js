// 存档（大改造第一期）：局外进度放 localStorage，一个 key 一份 JSON。存储不可用（隐私模式等）时退回内存，游戏照常能玩。
// 字段：embers 灯火余额；upgrades { id: 等级 }；rescued [关卡号]；wins 通关次数；best 最快通关秒数；
//       midnight 午夜模式开没开；lore 读过的刻字石下标；runs 一共开了几局。
import { CONFIG } from '../config/index.js';

const KEY = 'rutabaga.save.v1';
const blank = () => ({ embers: 0, upgrades: {}, rescued: [], wins: 0, best: 0, midnight: false, lore: [], runs: 0 });

let data = null;

function load() {
  if (data) return data;
  try { data = { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { data = blank(); }
  return data;
}

function write() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 存不了就只留在内存里 */ }
}

export const save = {
  get data() { return load(); },
  /** 某个营地升级买到第几级（没买 0） */
  level(id) { return load().upgrades[id] || 0; },
  /** 这把武器能不能出现在宝箱房、老虎机里 */
  weaponUnlocked(id) {
    if (CONFIG.startingWeapons.includes(id)) return true;
    const u = CONFIG.upgrades.find((x) => x.weapon === id);
    return !u || this.level(u.id) > 0;
  },
  unlockedWeapons() { return CONFIG.weaponIds.filter((id) => this.weaponUnlocked(id)); },
  hasRescued(level) { return load().rescued.includes(level); },
  /** 已救出的伙伴给的被动加总，例如 { hp: 10, roomPumpkins: 1, lantern: 25 } */
  passives() {
    const out = {};
    for (const lv of load().rescued) {
      const r = CONFIG.story.RESCUES[lv - 1];
      if (r) for (const [k, v] of Object.entries(r.passive)) out[k] = (out[k] || 0) + v;
    }
    return out;
  },
  /** 买一级升级，灯火不够或已满级返回 false */
  buy(id) {
    const u = CONFIG.upgrades.find((x) => x.id === id), d = load();
    if (!u || this.level(id) >= (u.max || 1) || d.embers < u.cost) return false;
    d.embers -= u.cost;
    d.upgrades[id] = this.level(id) + 1;
    write();
    return true;
  },
  addEmbers(n) { load().embers += Math.max(0, Math.round(n)); write(); },
  rescue(level) { const d = load(); if (!d.rescued.includes(level)) { d.rescued.push(level); write(); } },
  readLore(i) { const d = load(); if (!d.lore.includes(i)) { d.lore.push(i); write(); } },
  win(seconds) {
    const d = load();
    d.wins++;
    d.midnight = true;
    d.best = d.best ? Math.min(d.best, seconds) : seconds;
    write();
  },
  startRun() { load().runs++; write(); },
  /** 调试：清空存档 */
  wipe() { data = blank(); write(); },
};
