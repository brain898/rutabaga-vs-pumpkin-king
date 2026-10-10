// 所有数值的唯一入口。游戏代码一律 `import { CONFIG } from '../config/index.js'` 读数值，不要在别处写死数字。
// 启动时会依次叠加：各配置文件的默认值（= v2）→ tuner-paste.js 里粘贴的测试机导出 → 网址 #PT1: 导入码。
import { BASE, PLAYER_DISPLAY } from './base.js';
import { WEAPONS, WEAPON_IDS, WEAPON_DISPLAY } from './weapons.js';
import { MONSTERS, MONSTER_DISPLAY } from './monsters.js';
import { BOSS, BOSS_DISPLAY } from './boss.js';
import { DROPS, CARDS, CARD_STATS } from './economy.js';
import { LEVELS, DIFFICULTY } from './levels.js';
import { RULES } from './rules.js';
import { ROOM, OBSTACLES, LAYOUTS, BOSS_LAYOUT } from './room.js';
import { ANIM } from './anim.js';
import { parseTunerText, applyTuner } from './tuner.js';
import { TUNER_TEXT } from './tuner-paste.js';

export * from './units.js';

export const CONFIG = {
  base: BASE,
  weapons: WEAPONS,
  monsters: MONSTERS,
  boss: BOSS,
  drops: DROPS,
  cards: CARDS,
  levels: LEVELS,
  difficulty: DIFFICULTY,
  rules: RULES,
  room: ROOM,
  obstacles: OBSTACLES,
  layouts: LAYOUTS,
  bossLayout: BOSS_LAYOUT,
  display: { player: PLAYER_DISPLAY, weapons: WEAPON_DISPLAY, monsters: MONSTER_DISPLAY, boss: BOSS_DISPLAY },
  cardStats: CARD_STATS,
  anim: ANIM,
  weaponIds: WEAPON_IDS,
};

/** 本次启动从测试机导入了哪些改动（标题画面会提示） */
export const TUNER_STATUS = { source: null, applied: [], error: null };

function tryApply(text, source) {
  try {
    const t = parseTunerText(text);
    if (!t) return;
    const applied = applyTuner(CONFIG, t);
    TUNER_STATUS.source = source;
    TUNER_STATUS.applied.push(...applied);
    console.info(`[tuner] 从${source}导入测试机数值，改动 ${applied.length} 项`, applied);
  } catch (e) {
    TUNER_STATUS.error = `${source}里的导入码读不出来：${e.message}`;
    console.warn('[tuner]', TUNER_STATUS.error);
  }
}

tryApply(TUNER_TEXT, ' tuner-paste.js ');
if (typeof location !== 'undefined' && location.hash.includes('PT1:')) tryApply(decodeURIComponent(location.hash), '网址');

/** 房间扁平列表：index 0～8 */
export const ROOMS = LEVELS.flatMap((lv, li) =>
  lv.rooms.map((r, ri) => ({ ...r, level: li + 1, room: ri + 1, levelName: lv.name, ground: lv.ground, boss: !!r.boss })),
);
ROOMS.forEach((r, i) => { r.index = i; });
