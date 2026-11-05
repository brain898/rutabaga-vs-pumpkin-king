// 所有数值的唯一入口。游戏代码一律 `import { CONFIG } from '../config/index.js'` 读数值，不要在别处写死数字。
// 启动时会依次叠加：各配置文件的默认值（= v2）→ tuner-paste.js 里粘贴的测试机导出 → 网址 #PT1: 导入码。
import { BASE, PLAYER_DISPLAY, DODGE, PLAYER_KNOCKBACK } from './base.js';
import { WEAPONS, WEAPON_IDS, WEAPON_DISPLAY } from './weapons.js';
import { MONSTERS, MONSTER_DISPLAY } from './monsters.js';
import { BOSS, BOSS_DISPLAY } from './boss.js';
import { DROPS, CARDS, CARD_STATS, PERKS, FAMILIES, BURN } from './economy.js';
import { LEVELS, DIFFICULTY, ROUTE, MIDNIGHT, REST, SHOP, CHALLENGE } from './levels.js';
import { SPECIALS, LANTERN, PERFECT, AFFIXES, ELITE, CARVINGS, CARVE_FX } from './actions.js';
import { EMBERS, UPGRADES, STARTING_WEAPONS, MIDNIGHT_MODE } from './meta.js';
import * as STORY from './story.js';
import { RULES } from './rules.js';
import { ROOM, OBSTACLES, OBSTACLE_FX, OBSTACLE_SHADOW, DECALS, NIGHT, TEMPLATES, BOSS_LAYOUT } from './room.js';
import { ANIM } from './anim.js';
import { AUDIO } from './audio.js';
import { parseTunerText, applyTuner } from './tuner.js';
import { TUNER_TEXT } from './tuner-paste.js';

export * from './units.js';

export const CONFIG = {
  base: BASE,
  dodge: DODGE,
  playerKb: PLAYER_KNOCKBACK,
  weapons: WEAPONS,
  monsters: MONSTERS,
  boss: BOSS,
  drops: DROPS,
  cards: CARDS,
  perks: PERKS,
  families: FAMILIES,
  burn: BURN,
  levels: LEVELS,
  difficulty: DIFFICULTY,
  route: ROUTE,
  midnight: MIDNIGHT,
  rest: REST,
  shop: SHOP,
  challenge: CHALLENGE,
  specials: SPECIALS,
  lantern: LANTERN,
  perfect: PERFECT,
  affixes: AFFIXES,
  elite: ELITE,
  carvings: CARVINGS,
  carveFx: CARVE_FX,
  embers: EMBERS,
  upgrades: UPGRADES,
  startingWeapons: STARTING_WEAPONS,
  midnightMode: MIDNIGHT_MODE,
  story: STORY,
  rules: RULES,
  room: ROOM,
  obstacles: OBSTACLES,
  obstacleFx: OBSTACLE_FX,
  obstacleShadow: OBSTACLE_SHADOW,
  decals: DECALS,
  night: NIGHT,
  templates: TEMPLATES,
  bossLayout: BOSS_LAYOUT,
  display: { player: PLAYER_DISPLAY, weapons: WEAPON_DISPLAY, monsters: MONSTER_DISPLAY, boss: BOSS_DISPLAY },
  cardStats: CARD_STATS,
  anim: ANIM,
  audio: AUDIO,
  weaponIds: WEAPON_IDS,
};

/** 本次启动从测试机导入了哪些改动（标题画面会提示） */
export const TUNER_STATUS = { source: null, applied: [], skipped: [], error: null };

function tryApply(text, source) {
  const raw = String(text ?? '').trim();
  if (!raw) return;                       // 真没填，用默认值，不算错
  try {
    const t = parseTunerText(text);
    if (!t) {
      // 这里以前是静默返回的，结果「粘了东西但数值没变」时完全没有提示。
      // 反引号里只要不是空的，就必须是导入码（PT1:...）或一段 JSON，读不出来要明确报错。
      TUNER_STATUS.error = `${source}里有内容，但读不出导入码：需要 PT1:... 或一段 JSON（当前开头是「${raw.slice(0, 24)}…」）`;
      console.warn('[tuner]', TUNER_STATUS.error);
      return;
    }
    const { applied, skipped } = applyTuner(CONFIG, t);
    TUNER_STATUS.source = source;
    TUNER_STATUS.applied.push(...applied);
    TUNER_STATUS.skipped.push(...skipped);
    if (applied.length) console.info(`[tuner] 从${source}导入数值，改动 ${applied.length} 项`, applied);
    else {
      TUNER_STATUS.error = `${source}里的导入码读到了，但没有一个字段生效（值没变，或字段名/类型不对）`;
      console.warn('[tuner]', TUNER_STATUS.error);
    }
    if (skipped.length) console.warn(`[tuner] 有 ${skipped.length} 个字段没生效：`, skipped);
  } catch (e) {
    TUNER_STATUS.error = `${source}里的导入码读不出来：${e.message}`;
    console.warn('[tuner]', TUNER_STATUS.error);
  }
}

tryApply(TUNER_TEXT, ' tuner-paste.js ');
if (typeof location !== 'undefined' && location.hash.includes('PT1:')) tryApply(decodeURIComponent(location.hash), '网址');

// 在地址栏里只改 # 后面那段时，浏览器不会重新加载页面（同文档跳转），导入码就不会生效。
// 贴分享链接的人会以为「没反应」，所以这里补一次重载（重载后 hash 还在，不会再触发 hashchange，不会循环）。
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    if (location.hash.includes('PT1:')) location.reload();
  });
}
