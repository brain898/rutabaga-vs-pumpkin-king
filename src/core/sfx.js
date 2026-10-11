// 通用合成音效（WebAudio）。武器音效在 weapons/common.js，南瓜王音效在 boss/sfx.js，背景音乐在 core/music.js。
// M 键开关声音（音效和音乐一起）。
import { CONFIG } from '../config/index.js';
import { onAudioReady, setVolume } from './audio.js';

let actx = null;
let master = null;
export const audioState = { muted: false };

function ready() {
  if (audioState.muted || typeof window === 'undefined') return false;
  try {
    if (!actx) {
      const active = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
      if (!active) return false;
      actx = new (window.AudioContext || window.webkitAudioContext)();
      master = actx.createGain();
      master.gain.value = 0.5;
      master.connect(actx.destination);
    }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    return true;
  } catch (e) { return false; }
}

function tone(t, dur, type, f0, f1, vol) {
  const o = actx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(t, dur, type, f0, f1, vol, q = 1) {
  const n = Math.max(1, Math.floor(actx.sampleRate * dur));
  const buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = actx.createBufferSource(); src.buffer = buf;
  const f = actx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = actx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(t);
}
const play = (fn) => { if (!ready()) return; try { fn(actx.currentTime); } catch (e) { /* 音效失败不影响游戏 */ } };

export const sfx = {
  /** 翻滚：短促的呼呼声 */
  roll: () => play((t) => noise(t, 0.2, 'bandpass', 400, 1400, 0.22, 0.9)),
  /** 炸药南瓜、灯笼爆炸 */
  boom: (small = false) => play((t) => { tone(t, small ? 0.25 : 0.38, 'sine', small ? 190 : 150, 30, small ? 0.45 : 0.75); noise(t, small ? 0.28 : 0.45, 'lowpass', 2400, 120, small ? 0.35 : 0.6, 0.7); }),
  /** 炸药南瓜滴答 */
  tick: (fast) => play((t) => tone(t, 0.06, 'square', fast ? 1500 : 1100, fast ? 1400 : 1000, 0.07)),
  /** 干草雾 */
  puff: () => play((t) => noise(t, 0.35, 'lowpass', 1200, 300, 0.25, 0.6)),
  /** 稻草人嘲讽：两声短哨 */
  taunt: () => play((t) => { tone(t, 0.09, 'triangle', 900, 1300, 0.12); tone(t + 0.11, 0.12, 'triangle', 1100, 1600, 0.12); }),
  /** 僵尸撞墙眩晕 */
  stun: () => play((t) => { tone(t, 0.22, 'sine', 140, 40, 0.6); noise(t, 0.16, 'lowpass', 900, 150, 0.35); tone(t + 0.12, 0.3, 'triangle', 1200, 700, 0.08); }),
  /** 长剑打掉弹幕 */
  deflect: () => play((t) => { tone(t, 0.08, 'square', 2200, 1600, 0.08); noise(t, 0.06, 'highpass', 4000, 2500, 0.1); }),
  /** 第三下重击 */
  heavy: () => play((t) => { tone(t, 0.16, 'sine', 180, 60, 0.4); noise(t, 0.12, 'bandpass', 300, 1200, 0.2, 1); }),
  /** 开门 */
  door: () => play((t) => { tone(t, 0.18, 'triangle', 300, 520, 0.12); tone(t + 0.12, 0.25, 'triangle', 450, 760, 0.1); }),
  /** 午夜钟声：一声深沉的钟 */
  bell: (t0 = 0) => play((t) => { const s = t + t0; tone(s, 2.2, 'sine', 196, 190, 0.5); tone(s, 1.6, 'sine', 392, 385, 0.18); tone(s, 1.0, 'triangle', 588, 580, 0.08); }),
  /** 时钟最后几秒的滴答 */
  clock: () => play((t) => tone(t, 0.05, 'triangle', 1800, 1700, 0.06)),
  /** 进行为卡、拿武器的小提示 */
  chime: () => play((t) => { tone(t, 0.12, 'triangle', 660, 660, 0.12); tone(t + 0.09, 0.18, 'triangle', 990, 990, 0.1); }),
};

/** M 键：开关所有声音 */
export function toggleMute(scene) {
  audioState.muted = !audioState.muted;
  scene.sound.mute = audioState.muted;
  // 背景音乐走 core/audio.js 的音乐总线，不归 Phaser 管；还没解锁音频就等解锁后再设
  onAudioReady(() => setVolume('music', audioState.muted ? 0 : CONFIG.audio.music ?? 1));
  return audioState.muted;
}
