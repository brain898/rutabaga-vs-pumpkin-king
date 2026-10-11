// 南瓜王的合成音效（WebAudio，不用素材文件）。写法参考 06-代码/1009-打击感演示.html 的 tone / noise。
// 只在玩家已经和页面交互过之后才创建 AudioContext，避免浏览器自动播放限制在控制台报警。
// 全局只有一个 AudioContext；音量在 CONFIG.boss.sfx.volume，0 = 关掉。
import { CONFIG } from '../config/index.js';
import { audioState } from '../core/sfx.js';

let actx = null, master = null, noiseBuf = null;

function ready() {
  const vol = CONFIG.boss.sfx?.volume ?? 0;
  if (vol <= 0 || audioState.muted || typeof window === 'undefined') return false;
  if (!actx) {
    const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
    if (!active) return false;
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain();
      master.connect(actx.destination);
      noiseBuf = actx.createBuffer(1, Math.floor(actx.sampleRate * 1.2), actx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
    } catch (e) { actx = null; return false; }
  }
  master.gain.value = vol;
  if (actx.state === 'suspended') actx.resume().catch(() => {});
  return actx.state !== 'closed';
}

function env(g, t, vol, dur, attack = 0.006) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function noise(t, dur, type, f0, f1, vol, q = 0.8, attack) {
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const flt = actx.createBiquadFilter();
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f0, t);
  flt.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = actx.createGain();
  env(g, t, vol, dur, attack);
  src.connect(flt); flt.connect(g); g.connect(master);
  src.start(t); src.stop(t + dur + 0.02);
}

function tone(t, dur, type, f0, f1, vol, attack) {
  const o = actx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = actx.createGain();
  env(g, t, vol, dur, attack);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

export const bossSfx = {
  /** 冲撞蓄力：持续 dur 秒越来越高的低吼 */
  chargeWindup(dur) {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, dur, 'sawtooth', 55, 150, 0.12, dur * 0.6);
    noise(t, dur, 'lowpass', 200, 900, 0.18, 0.7, dur * 0.7);
  },
  /** 冲出去：呼啸 */
  chargeGo() {
    if (!ready()) return;
    const t = actx.currentTime;
    noise(t, 0.45, 'bandpass', 300, 1600, 0.35, 1.1);
    tone(t, 0.3, 'triangle', 160, 60, 0.3);
  },
  /** 撞墙 */
  thud() {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.25, 'sine', 120, 35, 0.7);
    noise(t, 0.18, 'lowpass', 900, 150, 0.4);
  },
  /** 扔南瓜：往上的「咻」 */
  bombThrow() {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.35, 'square', 260, 620, 0.06);
    noise(t, 0.3, 'bandpass', 600, 2000, 0.12, 1.4);
  },
  /** 南瓜落地变成待爆炸弹：滴答 */
  bombTick(high = false) {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.07, 'square', high ? 1400 : 1000, high ? 1300 : 900, 0.08);
  },
  /** 南瓜爆炸 */
  boom(big = false) {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, big ? 0.5 : 0.35, 'sine', big ? 110 : 150, 28, big ? 0.9 : 0.7);
    noise(t, big ? 0.6 : 0.4, 'lowpass', 2400, 120, big ? 0.7 : 0.55, 0.7);
  },
  /** 践踏蓄力：沉重的鼓点渐强 */
  stompWindup(dur) {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, dur, 'triangle', 90, 45, 0.25, dur * 0.8);
    const beats = Math.max(2, Math.round(dur / 0.4));
    for (let i = 0; i < beats; i++) tone(t + (i * dur) / beats, 0.12, 'sine', 70, 40, 0.15 + (0.35 * i) / beats);
  },
  /** 进狂暴：吼叫 */
  roar() {
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.9, 'sawtooth', 120, 60, 0.18, 0.08);
    tone(t, 0.9, 'sawtooth', 123, 58, 0.14, 0.08);
    noise(t, 0.9, 'bandpass', 500, 250, 0.3, 0.9, 0.08);
  },
};
