// 界面语言（英文 / 中文）。英文原文照旧写在各模块里，中文在 config/zh.js 里按原文查表。
// 所有 Phaser 文字最后都走 Text.setText（构造时也调它），这里给它套一层翻译，调用处不用改。
// 例外：打字机效果逐字 setText 半截句子，查不到表，这类地方（ui/story.js、ui/intro.js）要先 t() 整句再切。
// DOM 文字（ui/touch.js 的触屏按钮）不走 Phaser，也要自己调 t()。
import Phaser from 'phaser';
import { ZH, ZH_PATTERNS } from '../config/zh.js';

const KEY = 'rutabaga.lang';

function initialLang() {
  try {
    const s = localStorage.getItem(KEY);
    if (s === 'zh' || s === 'en') return s;
  } catch { /* 存储不可用就按浏览器语言 */ }
  return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
}

export let lang = initialLang();
const cache = new Map();
/** 中文模式下查不到的英文（调试：__dev.i18nMissing()） */
export const missing = new Set();

export function setLang(l) {
  if (l !== 'zh' && l !== 'en') return;
  lang = l;
  cache.clear();
  try { localStorage.setItem(KEY, l); } catch { /* 本次游戏仍然切换 */ }
}

// 代码里常把名字 toUpperCase() 再显示（武器名、首领名、试炼名），大写版本也查得到
const UPPER = new Map(Object.entries(ZH).map(([k, v]) => [k.toUpperCase(), v]));

function lookup(s) {
  if (ZH[s] != null) return ZH[s];
  if (UPPER.has(s)) return UPPER.get(s);
  for (const [re, rep] of ZH_PATTERNS) {
    const m = s.match(re);
    const out = m && rep(t, ...m.slice(1));
    if (out != null) return out;
  }
  return null;
}

function translate(s) {
  const hit = lookup(s);
  if (hit != null) return hit;
  // 几行拼起来的文字逐行查
  if (s.includes('\n')) return s.split('\n').map(translate).join('\n');
  if (/[A-Za-z]{2}/.test(s)) missing.add(s);
  return s;
}

/** 把一句英文原文换成当前语言。数字、空串、已经是中文的原样返回 */
export function t(str) {
  if (lang !== 'zh' || typeof str !== 'string' || !/[A-Za-z]/.test(str)) return str;
  let out = cache.get(str);
  if (out === undefined) {
    out = translate(str);
    if (cache.size > 4000) cache.clear();
    cache.set(str, out);
  }
  return out;
}

const setText = Phaser.GameObjects.Text.prototype.setText;
Phaser.GameObjects.Text.prototype.setText = function (value) {
  return setText.call(this, typeof value === 'string' ? t(value) : value);
};
