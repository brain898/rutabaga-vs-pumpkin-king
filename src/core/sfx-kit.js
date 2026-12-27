// 合成音效的公用工具（WebAudio，不用素材文件）。core/sfx.js、weapons/common.js、boss/sfx.js 都用这里的 play / tone / noise。
//
// 老版本每个模块各开一个 AudioContext、各写一份 tone / noise，直接接扬声器：音量没有统一入口，M 键也只关得掉一部分。
// 现在全部走 core/audio.js 的 sfx 总线：每组（weapon / hit / player …）一个 GainNode，音量在 CONFIG.audio.sfx.groups。
//
// 用法：play('hit', (t) => { tone(t, ...); noise(t, ...); }, { gap: 0.03, pan: 0.3 })
//   t 是这一声的起点（AudioContext 时间）；回调里的 tone / noise 都接到这一组的输出上。
//   gap：同一个 key（默认就是组名）两次之间至少隔这么久（秒），多发弹、群体命中不会叠成一团噪音。
//   pan：左右声像 -1～1，按画面位置给，打在左边的怪声音偏左。
import { CONFIG } from '../config/index.js';
import { sfxContext, sfxOut, noiseBuffer, onAudioReady } from './audio.js';
import { audioInfo, audioKeys } from './assets.js';

/** M 键静音状态（core/sfx.js 也从这里导出，旧代码 import { audioState } from './sfx.js' 照用） */
export const audioState = { muted: false };

let C = null, D = null, NB = null;
const last = {};
const curves = new WeakMap();

const clips = new Map();
const variants = new Map();
const pitched = new Set(['clear_fanfare', 'defeat', 'victory', 'bell', 'perfect']);
/** 首次解锁就并行解码；失败也缓存，战斗时不反复请求坏文件。 */
export function warmSamples(ctx = sfxContext()) {
  if (!ctx) return Promise.resolve();
  const tasks = audioKeys('sfx_').map((key) => {
    if (clips.has(key)) return clips.get(key).task;
    const c = { buf: null, failed: false, task: null };
    clips.set(key, c);
    c.task = fetch(audioInfo(key).url)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((raw) => ctx.decodeAudioData(raw))
      .then((buf) => { buf.__sfxKey = key; c.buf = buf; })
      .catch(() => { c.failed = true; });
    return c.task;
  });
  return Promise.all(tasks);
}
onAudioReady((ctx) => { warmSamples(ctx); });

/** 采样走当前 play 的组输出，返回 false 时由调用方放原合成音。 */
export function sample(t, key, { vol = 1, rate = 1, pan = 0 } = {}) {
  if (!C || CONFIG.audio?.sfx?.useSamples === false) return false;
  if (!offline && (key === 'swing_sword' || key === 'hit_sword') && clips.get('sfx_' + key + '_b')?.buf) {
    const alt = !variants.get(key);
    variants.set(key, alt);
    if (alt) key += '_b';
  }
  const fullKey = key.startsWith('sfx_') ? key : `sfx_${key}`;
  const buf = clips.get(fullKey)?.buf;
  if (!buf) { if (!offline) warmSamples(C); return false; }
  try {
    const src = C.createBufferSource(), g = C.createGain();
    src.buffer = buf;
    src.playbackRate.value = rate * (pitched.has(key) ? 1 : rnd(0.052));
    g.gain.value = vol * (CONFIG.audio?.sfx?.samples?.[fullKey.slice(4)] ?? 1);
    src.connect(g);
    let out = g;
    if (pan && C.createStereoPanner) { const p = C.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
    out.connect(D);
    src.onended = () => { src.disconnect(); g.disconnect(); if (out !== g) out.disconnect(); };
    src.start(t);
    return true;
  } catch (e) { return false; }
}

/** 测试和控制台核实加载结果，不以请求成功冒充解码完成。 */
export function sampleState() {
  return Object.fromEntries([...clips].map(([key, c]) => [key, c.failed ? 'failed' : c.buf ? 'ready' : 'loading']));
}

/** 1 ± spread 的随机倍率：同一个音效每次音高差一点，连打不呆板 */
export const rnd = (spread) => 1 + (Math.random() * 2 - 1) * spread;

/**
 * 放一个音效。返回是否真的出声了（静音、没交互、音量为 0、被 gap 挡掉都返回 false）。
 * @param {string} group CONFIG.audio.sfx.groups 里的组名
 * @param {(t:number) => void} fn
 * @param {{ gap?: number, key?: string, pan?: number }} [o]
 */
export function play(group, fn, o = {}) {
  if (offline) {
    // 离线渲染（renderOffline 里）：不管静音、交互、gap，直接画到离线 context 上
    C = offline.ctx; NB = offline.nb; D = offline.out(group);
    try { fn(offline.t); } catch (e) { console.warn('[sfx]', e); }
    C = D = NB = null;
    return true;
  }
  if (audioState.muted || typeof window === 'undefined') return false;
  const vol = CONFIG.audio?.sfx?.groups?.[group] ?? 1;
  if (vol <= 0) return false;
  const c = sfxContext();
  if (!c) return false;
  const now = c.currentTime;
  if (o.gap) {
    const key = o.key || group;
    if (now - (last[key] ?? -9) < o.gap) return false;
    last[key] = now;
  }
  let out = sfxOut(group, vol);
  if (!out) return false;
  if (o.pan && c.createStereoPanner) {
    const p = c.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, o.pan));
    p.connect(out);
    out = p;
    setTimeout(() => { try { p.disconnect(); } catch (e) { /* 已经断开 */ } }, 4000);
  }
  C = c; D = out; NB = noiseBuffer();
  try { fn(now + 0.004); } catch (e) { /* 音效失败不影响游戏 */ }
  C = D = NB = null;
  return true;
}

let offline = null;
/**
 * 离线渲染（测试用：量峰值、响度，不出声）。fn 里正常调 sfx.hit() 之类的就行，play 会画到离线 context 上，
 * 链路和实时一样：组音量 → sfx 总线 → 限幅 → 软削波 → 输出。
 * @returns {Promise<AudioBuffer>}
 */
export function renderOffline(fn, dur = 1.5, rate = 44100) {
  const oc = new OfflineAudioContext(1, Math.ceil(dur * rate), rate);
  const nb = oc.createBuffer(1, rate * 2, rate), d = nb.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const S = CONFIG.audio?.sfx || {}, L = S.limiter;
  const busG = oc.createGain();
  busG.gain.value = S.volume ?? 1;
  if (L) {
    const comp = oc.createDynamicsCompressor();
    Object.entries(L).forEach(([k, v]) => { comp[k].value = v; });
    const clip = oc.createWaveShaper(), n = 2048, curve = new Float32Array(n);  // 和 core/audio.js 一样的软削波
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.3 * Math.tanh((a - 0.7) / 0.3)); }
    clip.curve = curve;
    busG.connect(comp); comp.connect(clip); clip.connect(oc.destination);
  } else busG.connect(oc.destination);
  const outs = {};
  offline = {
    ctx: oc, nb, t: 0.005,
    out: (g) => outs[g] || (outs[g] = (() => { const n = oc.createGain(); n.gain.value = S.groups?.[g] ?? 1; n.connect(busG); return n; })()),
  };
  try { fn(); } finally { offline = null; }
  return oc.startRendering();
}

/** 画面 x 坐标 → 声像（画面 960 宽，两边最多偏 0.45，不至于一只耳朵听不见） */
export const panOf = (x) => (x == null ? 0 : Math.max(-0.45, Math.min(0.45, (x / 960 - 0.5) * 0.9)));

/** 音量包络：起音 attack 秒升到 vol，（可选）保持 hold 秒，再指数衰减到 dur 结束 */
function envelope(g, t, vol, dur, attack = 0.003, hold = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
  if (hold > 0) g.gain.setValueAtTime(Math.max(0.0002, vol), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, attack + hold + 0.01));
}

/** 软削波：drive 越大越「脏」，爆炸、砸地、受伤用一点，听起来有颗粒感、不像纯电子音 */
function shaper(k) {
  let m = curves.get(C);
  if (!m) curves.set(C, (m = {}));
  if (!m[k]) {
    const n = 1024, curve = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
    m[k] = curve;
  }
  const ws = C.createWaveShaper();
  ws.curve = m[k];
  ws.oversample = '2x';
  return ws;
}

/** 把 src 接上（可选的）滤波、削波和包络，最后接到当前输出 */
function chain(src, t, dur, vol, o) {
  let node = src;
  if (o.lp) {
    const f = C.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = o.lpQ ?? 0.9;
    const [a, b] = Array.isArray(o.lp) ? o.lp : [o.lp, o.lp];
    f.frequency.setValueAtTime(a, t);
    if (b !== a) f.frequency.exponentialRampToValueAtTime(Math.max(40, b), t + dur);
    node.connect(f); node = f;
  }
  if (o.drive) { const ws = shaper(o.drive); node.connect(ws); node = ws; }
  const g = C.createGain();
  envelope(g, t, vol, dur, o.attack, o.hold);
  node.connect(g);
  if (o.am) {
    // 振幅调制：转着飞的斧头那种「呼呼呼」
    const am = C.createGain(), lfo = C.createOscillator(), depth = C.createGain();
    am.gain.value = 1 - o.am[1] / 2;
    lfo.frequency.value = o.am[0];
    depth.gain.value = o.am[1] / 2;
    lfo.connect(depth); depth.connect(am.gain);
    lfo.start(t); lfo.stop(t + dur + 0.05);
    g.connect(am); am.connect(D);
  } else g.connect(D);
}

/**
 * 一个音：振荡器 f0 → f1 指数滑音。
 * @param {{ attack?: number, hold?: number, sweep?: number, vib?: [number, number], lp?: number|[number,number], lpQ?: number, drive?: number, am?: [number,number], detune?: number }} [o]
 *   sweep：滑音用多久（默认整段）；vib：[颤音频率 Hz, 幅度 Hz]
 */
export function tone(t, dur, type, f0, f1, vol, o = {}) {
  if (!C) return;
  const osc = C.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + (o.sweep ?? dur));
  if (o.detune) osc.detune.value = o.detune;
  if (o.vib) {
    const lfo = C.createOscillator(), lg = C.createGain();
    lfo.frequency.value = o.vib[0];
    lg.gain.value = o.vib[1];
    lfo.connect(lg); lg.connect(osc.frequency);
    lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  chain(osc, t, dur, vol, o);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

/**
 * 一段滤波噪声：type 是滤波器类型（'lowpass' / 'highpass' / 'bandpass'），频率 f0 → f1 指数扫过去。
 * @param {{ q?: number, attack?: number, hold?: number, drive?: number, am?: [number,number], lp?: number|[number,number] }} [o]
 */
export function noise(t, dur, type, f0, f1, vol, o = {}) {
  if (!C || !NB) return;
  const src = C.createBufferSource();
  src.buffer = NB;
  src.loop = true;
  const f = C.createBiquadFilter();
  f.type = type;
  f.Q.value = o.q ?? 0.9;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  src.connect(f);
  chain(f, t, dur, vol, o);
  // 从噪声里随机挑一段放，连着两声不会是完全一样的波形
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.05);
}

/** 音名 → 频率：note('C5')、note('F#4') */
export function note(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) return 440;
  const base = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * 2 ** ((base + (+m[3] - 4) * 12) / 12);
}

/** 一颗「拨弦 / 钢片琴」音：基音 + 高八度，起音很快、尾巴短 */
export function pluck(t, f, vol, dur = 0.22, type = 'triangle') {
  tone(t, dur, type, f, f, vol, { attack: 0.004 });
  tone(t, dur * 0.6, 'sine', f * 2, f * 2, vol * 0.35, { attack: 0.004 });
}
