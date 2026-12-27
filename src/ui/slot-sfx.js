// 木制转轮以短采样为主，解码前使用合成兜底。
import { play, sample } from '../core/sfx-kit.js';
// 手感按「木制机械」来配这套美术：拉杆是棘轮咔哒＋落底的闷响，卷轴转动是密集的咔哒（转得越久越稀），
// 停下是一记木箱闷响（三个卷轴音高逐个抬高）；中奖是钢片琴式的上行三音，三个一样的再长一截，
// 没中是下行的泄气声，正好配画面上冒的那股烟。
// 只在玩家已经和页面交互过之后才出声，避开浏览器自动播放限制。音量在 CONFIG.audio.slot.volume，0 = 关掉。
import { CONFIG } from '../config/index.js';
import { sfxContext, sfxOut, noiseBuffer } from '../core/audio.js';

let actx = null, master = null, noiseBuf = null;
/** 卷轴咔哒之间至少隔这么久（秒）：三个卷轴叠起来不至于糊成一阵蜂鸣 */
const TICK_GAP = 0.05;
let lastTick = -9;

/** 中奖用的音符（Hz）：D5 F#5 A5 D6，一个明亮的大三和弦 */
const NOTE = { D5: 587.33, FS5: 739.99, A5: 880.0, D6: 1174.66 };

function ready() {
  const vol = CONFIG.audio?.slot?.volume ?? 0;
  if (vol <= 0 || typeof window === 'undefined') return false;
  // 和其他音效共用一个 AudioContext，接在 sfx 总线的 'slot' 口上（M 键静音、限幅都管得到）
  actx = sfxContext();
  if (!actx) return false;
  master = sfxOut('slot', vol);
  noiseBuf = noiseBuffer();
  return !!master && !!noiseBuf;
}

function env(g, t, vol, dur, attack = 0.004) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

/** 一段噪声：机械咔哒、摩擦、气流都用它 */
function noise(t, dur, type, f0, f1, vol, q = 0.8, attack) {
  if (!ready()) return;
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const flt = actx.createBiquadFilter();
  flt.type = type;
  flt.Q.value = q;
  flt.frequency.setValueAtTime(f0, t);
  flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = actx.createGain();
  env(g, t, vol, dur, attack);
  src.connect(flt); flt.connect(g); g.connect(master);
  src.start(t); src.stop(t + dur + 0.02);
}

/** 一个音：木头的闷响、钢片琴的中奖音都用它 */
function tone(t, dur, type, f0, f1, vol, attack) {
  if (!ready()) return;
  const o = actx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = actx.createGain();
  env(g, t, vol, dur, attack);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}

/** 钢片琴式的一颗音：基音 + 高八度泛音，尾巴比木头音长 */
function chime(t, freq, vol = 0.22) {
  tone(t, 0.42, 'triangle', freq, freq, vol, 0.006);
  tone(t, 0.3, 'sine', freq * 2, freq * 2, vol * 0.35, 0.006);
}

function cue(key, rate = 1, vol = 1) {
  let ok = false;
  play('ui', t => { ok = sample(t, key, { rate, vol: vol * CONFIG.audio.slot.volume * 2 }); });
  return ok;
}

export const slotSfx = {
  /**
   * 预热：进结算界面时先建好 AudioContext 和噪声缓冲。
   * 第一次建 AudioContext 要启动音频线程，可能要卡几十毫秒（无头浏览器里更久），
   * 不能等到玩家拉杆那一刻才建，不然那一下会顿。
   */
  warm() {
    ready();
  },

  /** 拉杆投币：一枚币的轻响 → 棘轮咔哒往下走 → 到底一记闷响 */
  lever() {
    if (cue('door', 1.6)) return;
    if (!ready()) return;
    const t = actx.currentTime;
    noise(t, 0.05, 'highpass', 4200, 2600, 0.22, 1.0);
    tone(t, 0.06, 'square', 1700, 1300, 0.06);
    for (let i = 0; i < 5; i++) {
      const ts = t + 0.07 + i * 0.038;
      noise(ts, 0.025, 'bandpass', 1600 + i * 260, 1200 + i * 260, 0.14, 2.2);
    }
    const te = t + 0.27;
    tone(te, 0.18, 'sine', 210, 72, 0.5, 0.005);
    noise(te, 0.1, 'lowpass', 1400, 320, 0.26, 0.9);
  },

  /** 卷轴转动：每转过两个图标咔哒一声（三个卷轴音高不同，叠起来是机械的杂响而不是蜂鸣） */
  tick(reel = 0) {
    if (!ready()) return;
    const t = actx.currentTime;
    if (t - lastTick < TICK_GAP) return;
    lastTick = t;
    if (cue('tick', 1.36 + reel * 0.1, 0.45)) return;
    const f = [1250, 1520, 1820][reel % 3] * (0.94 + Math.random() * 0.12);
    noise(t, 0.02, 'highpass', 5000, 3200, 0.05, 0.8);
    tone(t, 0.03, 'square', f, f * 0.82, 0.035);
  },

  /** 一个卷轴停下：木箱闷响 + 一声咔哒。音高逐个抬高，三个停完有往上走的感觉 */
  reelStop(i = 0) {
    if (cue('wood', 0.84 + i * 0.16)) return;
    if (!ready()) return;
    const k = 1 + i * 0.09;
    const t = actx.currentTime;
    noise(t, 0.022, 'highpass', 4200, 2600, 0.2, 1.0);
    tone(t, 0.16, 'sine', 190 * k, 66 * k, 0.5, 0.004);
    noise(t, 0.08, 'lowpass', 2400, 420, 0.3, 0.9);
  },

  /** 中两个：上行三音（D5 F#5 A5） */
  win() {
    if (cue('coins')) return;
    if (!ready()) return;
    const t = actx.currentTime;
    [NOTE.D5, NOTE.FS5, NOTE.A5].forEach((f, i) => chime(t + i * 0.085, f, 0.27));
    tone(t, 0.1, 'sine', 110, 55, 0.24);   // 底下垫一下，不然太单薄
  },

  /** 三个一样：更长的号角（快速上行 + 收尾和弦 + 一层亮闪闪的扫频） */
  jackpot() {
    if (cue('clear_fanfare')) { cue('coins'); return; }
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.4, 'sine', 130, 45, 0.5);
    noise(t, 0.5, 'bandpass', 1800, 6500, 0.14, 1.1, 0.05);
    [NOTE.D5, NOTE.FS5, NOTE.A5, NOTE.D6].forEach((f, i) => chime(t + 0.05 + i * 0.075, f, 0.2));
    const te = t + 0.42;
    [NOTE.D5, NOTE.FS5, NOTE.A5].forEach((f) => chime(te, f, 0.17));
    chime(te, NOTE.D6, 0.12);
    tone(te, 0.55, 'sine', 110, 110, 0.24, 0.01);
  },

  /** 没中：下行的泄气声，配画面上冒的那股烟。锯齿波本身峰值低，音量要比别的音效开得大 */
  lose() {
    if (cue('seeds', 0.73)) return;
    if (!ready()) return;
    const t = actx.currentTime;
    tone(t, 0.2, 'sawtooth', 300, 205, 0.26);
    tone(t + 0.19, 0.42, 'sawtooth', 205, 118, 0.26);
    noise(t + 0.16, 0.55, 'lowpass', 900, 190, 0.28, 0.7, 0.05);
  },
};
