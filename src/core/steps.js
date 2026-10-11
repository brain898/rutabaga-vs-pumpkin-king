// 主角的走路脚步声（素材文件，不是合成音，切片见 tools/build-steps.mjs）。
//
// 和 weapons/common.js、boss/sfx.js 一样直接用裸 WebAudio，不用 Phaser 的 Sound：
// 一次落脚要能叠着上一次的余音放，还要单独控制每一次的速度和音量，Phaser 的一个 Sound 实例做不到。
// AudioContext 也是等玩家和页面交互过之后才建（和 boss/sfx.js 一样的理由：避开浏览器自动播放限制）。
//
// 什么时候响：由走路动画的落脚相位决定（core/actor-view.js 的 onStep），一个走路循环响两声，
//              所以走路快，脚步自然就密，不用另算计时器。
// 放多快：CONFIG.audio.steps.baseRate × 走路动画当前的播放倍率，走得快的时候脚步也更短更脆。
import { CONFIG } from '../config/index.js';
import { audioInfo } from './assets.js';

let actx = null, master = null;
/** key → { buf, failed }，每种脚步的音频数据只解码一次 */
const clips = new Map();

/**
 * 能不能出声。音量关掉、没交互过、浏览器不支持都返回 false。
 * 链子是 每一步的 GainNode → master（音量）→ 输出；音量每次出声都重读，所以控制台改了立刻生效。
 */
function ready() {
  const cfg = CONFIG.audio?.steps;
  const vol = cfg?.volume ?? 0;
  if (vol <= 0 || typeof window === 'undefined') return false;
  if (!actx) {
    const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
    if (!active) return false;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain();
      master.connect(actx.destination);
    } catch (e) { actx = null; return false; }
  }
  master.gain.value = vol;
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx.state !== 'closed';
}

/** 取一个脚步素材，没有就顺手载入（载入失败当成没这个声音，不影响游戏） */
function clip(key) {
  const info = audioInfo(key);
  if (!info) return null;
  let c = clips.get(key);
  if (!c) {
    c = { buf: null, failed: false };
    clips.set(key, c);
    fetch(info.url)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((raw) => actx.decodeAudioData(raw))
      .then((buf) => { c.buf = buf; })
      .catch(() => { c.failed = true; });
  }
  return c;
}

/** 预热：进房间时先把脚步解码好，第一步就能出声 */
export function warmSteps() {
  if (!ready()) return;
  for (const key of CONFIG.audio.steps.keys) clip(key);
}

let lastKey = '', lastAt = -9;
let order = [];

/**
 * 走一步。由 ActorView 在走路动画的落脚相位回调（见 core/actor-view.js）。
 * @param {number} walkRate 走路动画当前的播放倍率（1 = CONFIG.anim.refSpeed 的移速）
 */
export function playStep(walkRate = 1) {
  const cfg = CONFIG.audio?.steps;
  if (!cfg || !ready()) return;
  const now = actx.currentTime;
  if (now - lastAt < (cfg.minGap ?? 0.08)) return;
  const keys = cfg.keys.filter((k) => audioInfo(k));
  if (!keys.length) return;
  // 挑一个素材：洗牌轮着用，保证连着两步不会是同一个
  if (!order.length) {
    order = keys.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    if (order.length > 1 && order[order.length - 1] === lastKey) [order[0], order[order.length - 1]] = [order[order.length - 1], order[0]];
  }
  const key = order.pop();
  const c = clip(key);
  if (!c?.buf) { warmSteps(); return; }   // 还没解码好：这一步先不出声

  const rate = Math.max(0.6, Math.min(2, cfg.baseRate * walkRate * (1 + (Math.random() * 2 - 1) * (cfg.rateRandom ?? 0))));
  const gain = 1 + (Math.random() * 2 - 1) * (cfg.volumeRandom ?? 0);
  const src = actx.createBufferSource();
  src.buffer = c.buf;
  src.playbackRate.value = rate;
  const g = actx.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(master);
  src.start(now);
  lastKey = key;
  lastAt = now;
}
