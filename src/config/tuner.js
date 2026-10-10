// 导入数值测试机（pumpkin-tuner）导出的数值。
// 测试机「导出数值文本」的最后一行是导入码 `PT1:xxxx`（数值 JSON 转 UTF-8 后做 base64url），分享链接是 `...#PT1:xxxx`。
// 这里解析导入码，把测试机有的字段覆盖到 CONFIG 上；测试机没有的（骷髅、南瓜王、关卡表、rules）不受影响。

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

// 和测试机的 merge 一样：只覆盖默认值里已有、而且类型相同的字段
function merge(dst, src, path, applied) {
  for (const k of Object.keys(dst)) {
    if (!src || src[k] === undefined) continue;
    const p = path ? path + '.' + k : k;
    if (Array.isArray(dst[k])) continue;
    if (dst[k] !== null && typeof dst[k] === 'object') merge(dst[k], src[k], p, applied);
    else if (typeof src[k] === typeof dst[k] && src[k] !== dst[k]) { applied.push(`${p}: ${dst[k]} → ${src[k]}`); dst[k] = src[k]; }
  }
}

const STATS = ['hp', 'crit', 'spd', 'atk', 'aspd'];

/**
 * 把测试机数值覆盖到 CONFIG 上。
 * @param {object} config CONFIG
 * @param {object} tuner parseTunerText 的结果
 * @returns {string[]} 改动列表，方便在控制台核对
 */
export function applyTuner(config, tuner) {
  const applied = [];
  if (tuner.base) merge(config.base, tuner.base, 'base', applied);
  if (tuner.weapons) merge(config.weapons, tuner.weapons, 'weapons', applied);
  if (tuner.monsters) {
    for (const id of ['vamp', 'zomb', 'witch']) {
      if (tuner.monsters[id]) merge(config.monsters[id], tuner.monsters[id], 'monsters.' + id, applied);
    }
  }
  if (tuner.drops) merge(config.drops, tuner.drops, 'drops', applied);
  if (Array.isArray(tuner.cards)) {
    const cards = tuner.cards
      .filter((c) => c && STATS.includes(c.stat) && isFinite(c.val) && isFinite(c.w))
      .map((c) => ({ stat: c.stat, val: +c.val, w: +c.w }));
    if (JSON.stringify(cards) !== JSON.stringify(config.cards)) {
      config.cards.splice(0, config.cards.length, ...cards);
      applied.push(`cards: ${cards.length} 张`);
    }
  }
  return applied;
}
