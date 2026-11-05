// 卡牌抽取（照搬测试机 rollOffer）：按权重随机，noDup 时同一次三选一不出同一张。
// 改版 v3：卡池 = 数值卡（CONFIG.cards）+ 还没拿过的行为卡（CONFIG.perks）。行为卡对象是 { perk: id, w }。
import { CONFIG } from '../config/index.js';
import { run } from './run-state.js';

/** 当前卡池。perksOnly：只要行为卡（挑战房奖励），行为卡拿光了再退回全部 */
function cardPool(perksOnly = false) {
  const stats = perksOnly ? [] : CONFIG.cards.filter((c) => c.w > 0);
  const perks = Object.entries(CONFIG.perks || {})
    .filter(([id, p]) => p.w > 0 && !run.perks[id])
    .map(([id, p]) => ({ perk: id, w: p.w }));
  if (perksOnly && !perks.length) return cardPool(false);
  return [...stats, ...perks];
}

/** 抽 n 张（默认 3 张），返回卡牌对象数组 { stat, val, w } 或 { perk, w } */
export function rollOffer(n = 3, perksOnly = false) {
  const pool = cardPool(perksOnly);
  let avail = pool.slice();
  const out = [];
  for (let k = 0; k < n; k++) {
    if (!avail.length) avail = pool.slice();
    if (!avail.length) break;
    const tot = avail.reduce((s, c) => s + c.w, 0);
    let r = Math.random() * tot, idx = 0;
    for (; idx < avail.length - 1; idx++) { r -= avail[idx].w; if (r <= 0) break; }
    const card = avail[idx];
    out.push(card);
    // 同一次三选一里同一张不出两次；行为卡和同属性的数值卡也不重复
    if (CONFIG.drops.noDup) avail = avail.filter((c) => c !== card && !(card.perk && c.perk === card.perk));
  }
  return out;
}

/** 高档卡：行为卡，或同一属性里数值不是最低的那档（用 card_rare 模板） */
export function isRare(card) {
  if (card.perk) return true;
  const vals = CONFIG.cards.filter((c) => c.stat === card.stat).map((c) => c.val);
  return card.val > Math.min(...vals);
}

/** 卡面文字，例如 { title: 'Vitality', line: '+20% Max HP', icon } */
export function cardText(card) {
  if (card.perk) {
    const p = CONFIG.perks[card.perk], fam = CONFIG.families[p.family];
    return { title: p.label, line: p.desc, icon: p.icon, perk: true, family: fam ? { ...fam, id: p.family, have: run.familyCount(p.family) } : null };
  }
  const s = CONFIG.cardStats[card.stat];
  return { title: s.label, line: `+${card.val}% ${s.desc}`, icon: s.icon };
}
