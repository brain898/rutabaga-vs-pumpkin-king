// 导入数值测试机（pumpkin-tuner）导出的数值。
// 测试机「导出数值文本」的最后一行是导入码 `PT1:xxxx`（数值 JSON 转 UTF-8 后做 base64url），分享链接是 `...#PT1:xxxx`。
// 这里解析导入码，把测试机有的字段覆盖到 CONFIG 上；测试机没有的（骷髅、关卡表、rules）不受影响。
// 南瓜王不在网页测试机的字段表里，但 tuner.html 能生成带 boss 的导入码（那个页面专门调僵尸和南瓜王）。

const CODE_RE = /PT1:([A-Za-z0-9_-]+)/;

function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * 从任意文本（整段导出文本、分享链接、或者裸 JSON）里解析测试机数值。
 * @param {string} text
 * @returns {object|null} 测试机的数值对象 { base, weapons, monsters, drops, cards, ... }；没找到返回 null
 */
export function parseTunerText(text) {
  if (!text) return null;
  const m = String(text).match(CODE_RE);
  if (m) return JSON.parse(b64urlDecode(m[1]));
  const t = String(text).trim();
  if (t.startsWith('{')) return JSON.parse(t);
  return null;
}

// 和测试机的 merge 一样：只覆盖默认值里已有、而且类型相同的字段。
// skipped 收集「导入码里有、但没能生效」的字段（字段名打错、类型不对），这类问题以前是静默忽略的，
// 表现就是「粘了导入码但数值没变」，所以这里一定要报出来。
function merge(dst, src, path, applied, skipped) {
  for (const k of Object.keys(src || {})) {
    const p = path ? path + '.' + k : k;
    if (dst[k] === undefined) { skipped.push(`${p}：游戏里没有这个字段`); continue; }
    if (Array.isArray(dst[k])) continue;
    if (dst[k] !== null && typeof dst[k] === 'object') { merge(dst[k], src[k], p, applied, skipped); continue; }
    if (typeof src[k] !== typeof dst[k]) { skipped.push(`${p}：类型不一致（导入码 ${typeof src[k]}，游戏 ${typeof dst[k]}）`); continue; }
    if (src[k] === dst[k]) continue;
    applied.push(`${p}: ${dst[k]} → ${src[k]}`);
    dst[k] = src[k];
  }
}

const STATS = ['hp', 'crit', 'spd', 'atk', 'aspd'];

/**
 * 把测试机数值覆盖到 CONFIG 上。
 * @param {object} config CONFIG
 * @param {object} tuner parseTunerText 的结果
 * @returns {{ applied: string[], skipped: string[] }} 改动列表和没能生效的字段，方便在控制台核对
 */
export function applyTuner(config, tuner) {
  const applied = [], skipped = [];
  if (tuner.base) merge(config.base, tuner.base, 'base', applied, skipped);
  if (tuner.weapons) merge(config.weapons, tuner.weapons, 'weapons', applied, skipped);
  // 怪物：按 CONFIG 里实际有的 id 来（vamp/zomb/witch/skel 都能导，加新怪不用改这里）
  if (tuner.monsters) {
    for (const id of Object.keys(config.monsters)) {
      if (tuner.monsters[id]) merge(config.monsters[id], tuner.monsters[id], 'monsters.' + id, applied, skipped);
    }
    for (const id of Object.keys(tuner.monsters)) {
      if (!config.monsters[id]) skipped.push(`monsters.${id}：游戏里没有这只怪`);
    }
  }
  if (tuner.drops) merge(config.drops, tuner.drops, 'drops', applied, skipped);
  // 南瓜王：网页测试机没有这些字段，只有 tuner.html 生成的导入码会带（没有 boss 键时这里什么都不做）
  if (tuner.boss) merge(config.boss, tuner.boss, 'boss', applied, skipped);
  if (Array.isArray(tuner.cards)) {
    const cards = tuner.cards
      .filter((c) => c && STATS.includes(c.stat) && isFinite(c.val) && isFinite(c.w))
      .map((c) => ({ stat: c.stat, val: +c.val, w: +c.w }));
    if (cards.length !== tuner.cards.length) skipped.push(`cards：${tuner.cards.length - cards.length} 张卡不合法被丢掉`);
    if (JSON.stringify(cards) !== JSON.stringify(config.cards)) {
      config.cards.splice(0, config.cards.length, ...cards);
      applied.push(`cards: ${cards.length} 张`);
    }
  }
  return { applied, skipped };
}
