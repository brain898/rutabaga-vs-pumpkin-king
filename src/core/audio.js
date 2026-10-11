// 音频总线（公共文件）：整个页面只有一个 AudioContext，下面挂 master → music / sfx 两条总线。
// 音乐（core/music.js）、武器音效（weapons/common.js）、南瓜王音效（boss/sfx.js）都从这里拿 context 和总线，
// 音量统一由 CONFIG.audio 控制。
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
  master.connect(ctx.destination);
  for (const [name, vol] of [['music', c.music ?? 1], ['sfx', c.sfx ?? 1]]) {
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(master);
    buses[name] = g;
  }
  return ctx;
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
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
}

/** 音量（运行时改，例如设置界面）：name 传 'master' / 'music' / 'sfx' */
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
