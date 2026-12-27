// 音频总线（公共文件）：整个页面只有一个 AudioContext，下面挂 master → music / sfx 两条总线。
// 音乐（core/music.js）、所有合成音效（core/sfx-kit.js）、脚步、老虎机都从这里拿 context 和总线，
// 音量统一由 CONFIG.audio 控制。
//
// sfx 总线：各组音效（武器、命中、世界、Boss、界面……）各自一个 GainNode（sfxOut），汇到 sfx 总线，
// 再过一级限幅压缩器进 master。打群架时几十个声音叠在一起也不会爆音，所以单个音效可以放心开大。
//
// 浏览器的自动播放限制：没有用户交互之前不许出声。所以这里不会主动建 AudioContext，
// 而是 installAudioUnlock() 在第一次点击 / 按键时建好并恢复；要等音频可用的代码用 onAudioReady()。
import { CONFIG } from '../config/index.js';

let ctx = null, master = null;
const buses = {};
const waiters = [];
let installed = false;

function A() { return CONFIG.audio || {}; }

function create() {
  const c = A();
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = c.master ?? 1;
  // Final safety stage also catches simultaneous music, narration and SFX peaks.
  const ceiling = ctx.createDynamicsCompressor();
  ceiling.threshold.value = -4;
  ceiling.knee.value = 3;
  ceiling.ratio.value = 16;
  ceiling.attack.value = 0.002;
  ceiling.release.value = 0.14;
  master.connect(ceiling).connect(ctx.destination);
  for (const [name, vol] of [['music', c.music ?? 1], ['sfx', c.sfx?.volume ?? 1]]) {
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(master);
    buses[name] = g;
  }
  // 音效限幅：sfx 总线断开直连，改成 sfx → 压缩器 → master
  const L = c.sfx?.limiter;
  if (L) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = L.threshold;
    comp.knee.value = L.knee;
    comp.ratio.value = L.ratio;
    comp.attack.value = L.attack;
    comp.release.value = L.release;
    // 压缩器起音再快也会漏一点瞬态，后面再兜一层软削波（0.7 以下原样，以上用 tanh 慢慢压到 1），保证不爆音
    const clip = ctx.createWaveShaper(), n = 2048, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3));
    }
    clip.curve = curve;
    buses.sfx.disconnect();
    buses.sfx.connect(comp);
    comp.connect(clip);
    clip.connect(master);
  }
  return ctx;
}

const outs = {};
/**
 * 某一组音效的输出口（GainNode，接在 sfx 总线上）。音量每次调用都按 vol 重设，控制台改配置立刻生效。
 * 还没解锁时返回 null。
 */
export function sfxOut(name, vol = 1) {
  if (!ctx) return null;
  let g = outs[name];
  if (!g) { g = outs[name] = ctx.createGain(); g.connect(buses.sfx); }
  g.gain.value = vol;
  return g;
}

/**
 * 音效专用的取 context：已经建好就直接用；还没建、但玩家已经和页面交互过（例如交互事件的监听顺序在前），就顺手建。
 * 没交互过返回 null（浏览器不许出声，建了也会在控制台报警）。
 */
export function sfxContext() {
  if (ctx) { if (!document.hidden && ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx.state === 'closed' ? null : ctx; }
  const active = typeof navigator !== 'undefined' && navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
  return active ? unlock() : null;
}

let noiseBuf = null;
/** 公用的 2 秒白噪声（所有噪声类音效从里面随机挑一段放，不用每次现算） */
export function noiseBuffer() {
  if (!ctx) return null;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** 音频总线（'music' / 'sfx'）。还没解锁或浏览器不支持时返回 null，调用方要判空。 */
export function bus(name) { return ctx ? buses[name] || null : null; }

/** 已经建好的 AudioContext（没有用户交互时为 null） */
export function getContext() { return ctx; }

/** 恢复（浏览器可能因为切后台把 context 挂起） */
export function resume() {
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** 建好 AudioContext 并把等着的回调叫醒。只在用户交互里调用（或测试里手动调）。 */
export function unlock() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    try { create(); } catch (e) { console.warn('[audio] 建不出 AudioContext：' + (e && e.message)); return null; }
  }
  resume();
  while (waiters.length) {
    const fn = waiters.shift();
    try { fn(ctx); } catch (e) { console.warn('[audio]', e); }
  }
  return ctx;
}

/** 音频可用时执行 fn（已经可用就立刻执行）。返回是否是立刻执行的。 */
export function onAudioReady(fn) {
  if (ctx) { fn(ctx); return true; }
  waiters.push(fn);
  return false;
}

/** 装一次全局手势监听：第一次点击 / 按键 / 触摸时解锁音频。 */
export function installAudioUnlock() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  const opts = { capture: true, passive: true };
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
    window.addEventListener(ev, () => unlock(), opts);
  }
  // 从后台切回来时，浏览器可能把 context 挂起，顺手恢复
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend().catch(() => {}); else resume(); });
}

/** 音量（运行时改，例如设置界面、M 键静音）：name 传 'master' / 'music' / 'sfx' */
export function setVolume(name, v) {
  const node = name === 'master' ? master : buses[name];
  if (node) node.gain.value = v;
}

/** 调试 / 测试用 */
export function audioState() {
  return {
    ready: !!ctx,
    state: ctx ? ctx.state : 'none',
    sampleRate: ctx ? ctx.sampleRate : 0,
    time: ctx ? +ctx.currentTime.toFixed(3) : 0,
  };
}
