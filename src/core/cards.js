// 卡牌抽取（照搬测试机 rollOffer）：按权重随机，noDup 时同一次三选一不出同一张。
import { CONFIG } from '../config/index.js';

/** 抽 n 张（默认 3 张），返回卡牌对象数组 { stat, val, w } */
export function rollOffer(n = 3) {
  const pool = CONFIG.cards.filter((c) => c.w > 0);
  let avail = pool.slice();
  const out = [];
  for (let k = 0; k < n; k++) {
    if (!avail.length) avail = pool.slice();
    if (!avail.length) break;
    const tot = avail.reduce((s, c) => s + c.w, 0);
    let r = Math.random() * tot, idx = 0;
    for (; idx < avail.length - 1; idx++) { r -= avail[idx].w; if (r <= 0) break; }
    out.push(avail[idx]);
    if (CONFIG.drops.noDup) avail.splice(idx, 1);
  }
  return out;
}

/** 高档卡：同一属性里数值不是最低的那档（用 card_rare 模板） */
export function isRare(card) {
  const vals = CONFIG.cards.filter((c) => c.stat === card.stat).map((c) => c.val);
  return card.val > Math.min(...vals);
}

/** 卡面文字，例如 { title: 'Vitality', line: '+20% Max HP' } */
export function cardText(card) {
  const s = CONFIG.cardStats[card.stat];
  return { title: s.label, line: `+${card.val}% ${s.desc}`, icon: s.icon };
}
