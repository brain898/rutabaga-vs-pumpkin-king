// 南瓜王的合成音效（WebAudio，工具在 core/sfx-kit.js）。
// 走 sfx 总线的 'boss' 组（CONFIG.audio.sfx.groups.boss），再乘 CONFIG.boss.sfx.volume（0 = 关掉）。
// 招式预警音是给玩家的提示，要比小怪的声音明显：蓄力有越来越近的低吼 / 鼓点，出手有一下明确的爆发。
import { CONFIG } from '../config/index.js';
import { play, sample, tone, noise } from '../core/sfx-kit.js';

/** 老配置 0.45 是按「各自直连扬声器、很轻」调的，换到总线后统一乘 2 回到差不多的比例 */
const vol = () => Math.min(1, (CONFIG.boss.sfx?.volume ?? 0) * 2);
const boss = (fn) => { const v = vol(); if (v > 0) play('boss', (t) => fn(t, v)); };

export const bossSfx = {
  /** 冲撞蓄力：持续 dur 秒越来越高的低吼 */
  chargeWindup(dur) {
    boss((t, v) => {
      if (sample(t, 'growl', { vol: v, rate: Math.max(0.64, 0.58 / dur) })) return;
      tone(t, dur, 'sawtooth', 55, 150, 0.4 * v, { attack: dur * 0.6, lp: [500, 1600], vib: [8, 4] });
      noise(t, dur, 'lowpass', 200, 900, 0.45 * v, { q: 0.7, attack: dur * 0.7 });
    });
  },
  /** 冲出去：呼啸 */
  chargeGo() {
    boss((t, v) => {
      if (sample(t, 'gust', { vol: v, rate: 1.24 })) return;
      noise(t, 0.5, 'bandpass', 300, 1600, 0.8 * v, { q: 1.1, attack: 0.02 });
      tone(t, 0.3, 'triangle', 160, 60, 0.5 * v);
    });
  },
  /** 撞墙 */
  thud() {
    boss((t, v) => {
      if (sample(t, 'slam_hammer', { vol: v, rate: 0.78 })) return;
      tone(t, 0.3, 'sine', 120, 32, 1 * v, { drive: 2 });
      noise(t, 0.22, 'lowpass', 1200, 150, 0.7 * v, { drive: 2 });
    });
  },
  /** 扔南瓜：往上的「咻」 */
  bombThrow() {
    boss((t, v) => {
      if (sample(t, 'swing_heavy', { vol: v, rate: 1.16 })) return;
      tone(t, 0.35, 'triangle', 260, 720, 0.3 * v, { attack: 0.02 });
      noise(t, 0.3, 'bandpass', 600, 2400, 0.4 * v, { q: 1.4, attack: 0.03 });
    });
  },
  /** 南瓜落地变成待爆炸弹：滴答（木头「嗒」，快爆时更高） */
  bombTick(high = false) {
    boss((t, v) => {
      if (sample(t, 'tick', { vol: v, rate: high ? 1.66 : 1.17 })) return;
      noise(t, 0.035, 'bandpass', high ? 3200 : 2500, 2000, 0.9 * v, { q: 4 });
      tone(t, 0.05, 'sine', high ? 1500 : 1100, high ? 1400 : 1000, 0.3 * v);
    });
  },
  /** 南瓜爆炸 */
  boom(big = false) {
    boss((t, v) => {
      if (sample(t, 'boom', { vol: v, rate: big ? 0.84 : 1.21 })) return;
      tone(t, big ? 0.55 : 0.38, 'sine', big ? 105 : 140, 28, 1 * v);
      noise(t, big ? 0.7 : 0.45, 'lowpass', 3200, 110, (big ? 0.95 : 0.75) * v, { q: 0.7, drive: 3 });
      noise(t, 0.04, 'highpass', 2600, 1800, 0.45 * v);
    });
  },
  /** 践踏蓄力：沉重的鼓点渐强 */
  stompWindup(dur) {
    boss((t, v) => {
      if (sample(t, 'weight', { vol: 0.5 * v })) {
        const pulses = Math.max(2, Math.round(dur / 0.32));
        for (let i = 1; i < pulses; i++) sample(t + i * dur / pulses, 'weight', { vol: v * (0.5 + 0.5 * i / pulses), rate: 1 + i * 0.1 });
        return;
      }
      tone(t, dur, 'triangle', 90, 45, 0.35 * v, { attack: dur * 0.8 });
      const beats = Math.max(2, Math.round(dur / 0.4));
      for (let i = 0; i < beats; i++) {
        const ts = t + (i * dur) / beats, k = 0.3 + (0.7 * i) / beats;
        tone(ts, 0.16, 'sine', 80, 40, k * v, { drive: 1.5 });
        noise(ts, 0.08, 'lowpass', 700, 150, 0.4 * k * v);
      }
    });
  },
  /** 进狂暴：吼叫（两层失谐锯齿过一个慢慢关上的低通，像喉咙里出来的） */
  roar() {
    boss((t, v) => {
      if (sample(t, 'boss_roar', { vol: v })) return;
      tone(t, 1.0, 'sawtooth', 120, 60, 0.45 * v, { attack: 0.08, lp: [2200, 500], lpQ: 3, vib: [9, 5], drive: 2 });
      tone(t, 1.0, 'sawtooth', 123, 58, 0.35 * v, { attack: 0.08, lp: [2000, 450] });
      noise(t, 0.9, 'bandpass', 600, 250, 0.5 * v, { q: 0.9, attack: 0.08 });
    });
  },
};
