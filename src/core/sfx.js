// 采样音效与合成后备（WebAudio，工具在 core/sfx-kit.js）。武器出招在 weapons/common.js，南瓜王在 boss/sfx.js，
// 命中、击杀、受伤、拾取、清场这些「事件型」音效由 core/sfx-events.js 监听事件总线后调这里。背景音乐在 core/music.js。
// M 键开关声音（音效和音乐一起）。
//
// 配音思路：这是一个「南瓜地里的卡通万圣节」，不走 8-bit 电子音。所以
//   - 打击类都由三层组成：低频「咚」（分量）+ 带通噪声「啪」（瞬态，让人听清楚打中了）+ 低通噪声「噗」（南瓜的湿软感）；
//   - 挥空的出招是「呼」（扫频带通噪声，起音放慢一点才像风声），比命中轻，打中和没打中一听就分得开；
//   - 奖励类（南瓜、心、清场、拿武器）用大调拨弦音，越连越高；坏事（受伤、死亡）用往下走、带点失真的音。
import { CONFIG } from '../config/index.js';
import { onAudioReady } from './audio.js';
import { applyVolumes } from './settings.js';
import { play, sample, tone, noise, rnd, note, pluck, panOf, audioState } from './sfx-kit.js';

export { audioState };

/** 每把武器命中时额外叠的一层「材质」（基础的咚啪噗之外） */
const HIT_FLAVOR = {
  // 剑：金属划开的「嚓」
  sword: (t, k) => { noise(t, 0.06, 'highpass', 5200 * k, 3800, 0.32, { q: 0.8 }); tone(t, 0.09, 'triangle', 2700 * k, 2400, 0.07); },
  // 斧：砍进木头的「哚」
  axe: (t, k) => { noise(t, 0.06, 'bandpass', 1050 * k, 800, 0.55, { q: 5 }); tone(t, 0.12, 'sine', 120 * k, 55, 0.4); },
  // 锤：再垫一层更低的闷响
  hammer: (t, k) => { tone(t, 0.22, 'sine', 85 * k, 38, 0.8); noise(t, 0.14, 'lowpass', 900, 120, 0.4, { drive: 2 }); },
  // 箭：扎进去的短「笃」
  bow: (t, k) => { noise(t, 0.04, 'bandpass', 1700 * k, 1300, 0.5, { q: 6 }); },
  // 法杖：魔法弹炸开的「滋」
  staff: (t, k) => { tone(t, 0.1, 'square', 1300 * k, 260, 0.1); noise(t, 0.14, 'bandpass', 4200 * k, 1400, 0.3, { q: 2 }); },
};
/** 命中的基础分量：[音高倍率, 音量倍率]。锤子最沉，箭最轻 */
const HIT_WEIGHT = { sword: [1, 1], axe: [0.85, 1.05], hammer: [0.62, 1.15], bow: [1.25, 0.8], staff: [1.1, 0.8], bomb: [0.7, 1], seed: [1.3, 0.6] };

let pickCombo = 0, pickAt = -9;

export const sfx = {
  land: () => play('player', t => sample(t, 'fall', { vol: 0.62 })),
  page: () => play('ui', t => sample(t, 'paper'), { gap: 0.12, key: 'page' }),
  click: () => play('ui', t => sample(t, 'tick', { vol: 0.72 }), { gap: 0.07, key: 'click' }),
  perfect: (chain = 1) => play('player', t => {
    if (chain >= 2) sample(t + 0.08, 'glass', { rate: 0.85, vol: 0.8 });
    if (chain >= 3) sample(t + 0.17, 'glass', { rate: 1.26, vol: 0.76 });
    if (!sample(t, 'perfect')) pluck(t, note('G5'), 0.18, 0.3);
  }),
  ignite: () => play('world', t => sample(t, 'fire', { rate: 0.83 })),
  // ================= 主角 =================
  /** 翻滚：衣服带起的一阵风，起音放慢才像「呼」 */
  roll: () => play('player', (t) => {
    if (sample(t, 'player_roll')) return;
    const k = rnd(0.06);
    noise(t, 0.26, 'bandpass', 450 * k, 1900 * k, 0.6, { q: 1.3, attack: 0.05 });
    noise(t + 0.03, 0.14, 'lowpass', 700, 250, 0.3, { attack: 0.02 });
  }),
  /** 主角受伤：一记带失真的闷击 + 往下掉的「呃」（锯齿波过共振峰），血少时再叠两声警报 */
  hurt: (lowHp = false) => play('player', (t) => {
    if (!sample(t, 'hurt_player')) {
      tone(t, 0.16, 'sine', 170, 55, 1, { drive: 2 });
      noise(t, 0.09, 'bandpass', 1600, 700, 0.7, { q: 1 });
      tone(t + 0.01, 0.2, 'sawtooth', 330 * rnd(0.05), 170, 0.32, { lp: [1400, 500], lpQ: 4, attack: 0.008 });
    }
    // 警报是低血量提示，不随受伤素材一起替换。
    if (lowHp) {
      sample(t + 0.16, 'weight', { rate: 0.72, vol: 0.55 });
      sample(t + 0.38, 'weight', { rate: 0.64, vol: 0.34 });
    }
  }, { gap: 0.08, key: 'hurt' }),
  /** 主角倒下：一记重击，然后一段往下沉的哀鸣 */
  dead: () => play('player', (t) => {
    if (sample(t + 0.12, 'defeat')) return;
    tone(t, 0.35, 'sine', 140, 35, 1, { drive: 3 });
    noise(t, 0.3, 'lowpass', 2500, 150, 0.6, { drive: 2 });
    tone(t + 0.15, 1.3, 'sawtooth', 392, 65, 0.28, { lp: [1800, 300], attack: 0.04, vib: [5, 6] });
    tone(t + 0.15, 1.3, 'triangle', 196, 33, 0.3, { attack: 0.04 });
  }),

  // ================= 命中与击杀 =================
  /**
   * 打中怪：咚（低频分量）+ 啪（瞬态）+ 噗（南瓜的湿软感），再叠武器自己的材质；暴击多一声清亮的「叮」。
   * 持续伤害（翻滚火焰、灯笼）走 weapon = 'perk'，只放很轻的一声，而且至少隔 0.15 秒。
   */
  hit: ({ weapon, crit = false, x } = {}) => {
    const pan = panOf(x);
    if (!weapon || weapon === 'perk') {
      return play('hit', (t) => { if (sample(t, 'wood', { vol: 0.48 })) return; noise(t, 0.08, 'bandpass', 1300 * rnd(0.1), 600, 0.35, { q: 1.2 }); }, { gap: 0.15, key: 'hit_dot', pan });
    }
    const [pk, vk] = HIT_WEIGHT[weapon] || [1, 1];
    const k = pk * rnd(0.07), v = vk * (crit ? 1.15 : 1);
    return play('hit', (t) => {
      const key = { sword: 'hit_sword', bow: 'hit_bow', staff: 'fire', lantern: 'weight', axe: 'hit_heavy', hammer: 'hit_heavy' }[weapon];
      if (!key || !sample(t, key, { vol: CONFIG.audio.sfx.sampleHits?.[weapon] ?? 1 })) {
        tone(t, 0.11, 'sine', 230 * k, 62, 0.95 * v, { attack: 0.002 });
        noise(t, 0.05, 'bandpass', 2300 * k, 1000, 0.8 * v, { q: 0.9, attack: 0.001 });
        noise(t + 0.008, 0.13, 'lowpass', 1700 * k, 380, 0.42 * v, { q: 1.4 });
        HIT_FLAVOR[weapon]?.(t, k);
      }
      if (crit) sample(t + 0.012, 'edge', { vol: 0.83, rate: 1.16 });
    }, { gap: 0.03, key: 'hit', pan });
  },
  /** 怪物被打死：南瓜头碎开（失真的低通噪声 + 下坠的低音 + 几块碎渣），每种怪再叠一层自己的特色 */
  kill: ({ type, x } = {}) => play('hit', (t) => {
    const material = { skel: 'bones_collapse', moth: 'paper', drip: 'fire' }[type] || 'kill_pumpkin';
    const sampled = sample(t + 0.025, material);
    if (sampled) return;
    {
      const k = rnd(0.06);
      tone(t, 0.22, 'sine', 160 * k, 42, 0.9);
      noise(t, 0.3, 'lowpass', 3200 * k, 180, 0.75, { q: 0.8, drive: 3 });
      for (let i = 0; i < 4; i++) noise(t + 0.04 + Math.random() * 0.12, 0.03, 'bandpass', 1800 + Math.random() * 2200, 1500, 0.25, { q: 6 });
    }
    // 采样不可用时，再叠加各类怪物的合成音色。
    const v = 1;
    if (type === 'skel') sfx._bones(t + 0.02, 6, v);
    else if (type === 'witch') tone(t + 0.03, 0.4, 'triangle', 1100, 180, 0.22 * v, { vib: [11, 40] });
    else if (type === 'vamp') { tone(t + 0.03, 0.12, 'sine', 2600, 3400, 0.1 * v); tone(t + 0.13, 0.14, 'sine', 2900, 3800, 0.08 * v); }
    else if (type === 'zomb') tone(t + 0.02, 0.45, 'sawtooth', 120, 70, 0.22 * v, { lp: [700, 250], vib: [7, 5] });
  }, { gap: 0.04, key: 'kill', pan: panOf(x) }),
  /** 骨头互相磕的「咔啦啦」（骷髅散架、被打死共用） */
  _bones(t, n = 6, v = 1) {
    for (let i = 0; i < n; i++) {
      const ts = t + i * 0.035 + Math.random() * 0.025, f = 1800 + Math.random() * 1600;
      noise(ts, 0.035, 'bandpass', f, f * 0.8, 0.45 * v, { q: 9 });
      tone(ts, 0.04, 'triangle', f * 0.6, f * 0.5, 0.06 * v);
    }
  },

  // ================= 怪物 =================
  /** 怪物从地里冒出来：一声闷闷的土「噗」 */
  spawn: (x) => play('enemy', (t) => {
    if (sample(t, 'seeds', { rate: 0.72, vol: 0.43 })) return;
    noise(t, 0.18, 'lowpass', 900 * rnd(0.15), 160, 0.55, { attack: 0.02 });
    tone(t, 0.12, 'sine', 110, 60, 0.35);
  }, { gap: 0.07, key: 'spawn', pan: panOf(x) }),
  /** 女巫扔诅咒：带颤音往上飘的「呜~」 */
  witchCast: (x) => play('enemy', (t) => {
    if (sample(t, 'witch_cast')) return;
    tone(t, 0.32, 'triangle', 420, 980, 0.3, { vib: [13, 35], attack: 0.04 });
    noise(t, 0.28, 'bandpass', 1500, 3800, 0.22, { q: 3, attack: 0.05 });
  }, { gap: 0.1, key: 'witch', pan: panOf(x) }),
  /** 骷髅扔骨头：一声「嗖」带一下磕碰 */
  boneThrow: (x) => play('enemy', (t) => {
    if (sample(t, 'catch', { rate: 1.23 })) return;
    noise(t, 0.16, 'bandpass', 900, 2600, 1, { q: 1.4, attack: 0.03 });
    noise(t, 0.03, 'bandpass', 2400, 2000, 0.9, { q: 5 });
  }, { gap: 0.1, key: 'bone', pan: panOf(x) }),
  /** 吸血鬼扑咬蓄力：嘶——（高通噪声）+ 蝙蝠似的两声尖叫 */
  vampHiss: (x) => play('enemy', (t) => {
    if (sample(t, 'hiss')) return;
    noise(t, 0.35, 'highpass', 3500, 5500, 0.3, { attack: 0.06 });
    tone(t + 0.05, 0.08, 'sine', 3000, 3900, 0.08);
    tone(t + 0.16, 0.08, 'sine', 3200, 4200, 0.07);
  }, { gap: 0.15, key: 'vamp', pan: panOf(x) }),
  /** 吸血鬼扑出去 / 僵尸冲出去：一阵风 */
  lunge: (x) => play('enemy', (t) => {
    if (sample(t, 'gust', { rate: 1.62 })) return;
    noise(t, 0.22, 'bandpass', 500, 1600, 1, { q: 1.1, attack: 0.03 });
  }, { gap: 0.1, key: 'lunge', pan: panOf(x) }),
  /** 僵尸蓄力冲撞前的低吼 */
  groan: (x) => play('enemy', (t) => {
    if (sample(t, 'growl')) return;
    tone(t, 0.6, 'sawtooth', 95, 75, 0.35, { lp: [600, 300], lpQ: 3, vib: [6, 6], attack: 0.08 });
    noise(t, 0.5, 'lowpass', 500, 250, 0.2, { attack: 0.1 });
  }, { gap: 0.3, key: 'groan', pan: panOf(x) }),
  /** 骷髅散架成一堆骨头 */
  collapse: (x) => play('enemy', (t) => {
    if (sample(t, 'bones_collapse')) return;
    sfx._bones(t, 8);
    tone(t, 0.15, 'sine', 140, 60, 0.4);
  }, { gap: 0.05, key: 'collapse', pan: panOf(x) }),
  /** 骷髅重新拼起来：骨头咔哒咔哒往上走 */
  rise: (x) => play('enemy', (t) => {
    if (sample(t, 'seeds', { rate: 0.8 })) return;
    for (let i = 0; i < 5; i++) { const f = 1400 + i * 300; noise(t + i * 0.06, 0.04, 'bandpass', f, f * 0.85, 0.9, { q: 5 }); tone(t + i * 0.06, 0.04, 'triangle', f * 0.6, f * 0.5, 0.1); }
  }, { gap: 0.1, key: 'rise', pan: panOf(x) }),

  // ================= 场景 =================
  /** 炸药南瓜、灯笼爆炸：低频 + 失真的低通噪声 + 开头一下爆裂 */
  boom: (small = false) => play('world', (t) => {
    if (sample(t, 'boom', { rate: small ? 1.37 : 0.97, vol: small ? 0.65 : 1 })) return;
    tone(t, small ? 0.3 : 0.5, 'sine', small ? 150 : 115, 30, 1);
    noise(t, small ? 0.35 : 0.65, 'lowpass', 3600, 100, small ? 0.7 : 0.9, { q: 0.7, drive: 3 });
    noise(t, 0.04, 'highpass', 2600, 1800, 0.5);
  }),
  /** 炸药南瓜滴答（木头质感的「嗒」，越到后面越高越急） */
  tick: (fast) => play('world', (t) => {
    if (sample(t, 'tick', { rate: fast ? 1.6 : 1.1 })) return;
    noise(t, 0.035, 'bandpass', fast ? 3200 : 2500, 2000, 0.9, { q: 4 });
    tone(t, 0.05, 'sine', fast ? 1500 : 1100, fast ? 1400 : 1000, 0.25);
  }),
  /** 干草雾：一大蓬草被打散 */
  puff: () => play('world', (t) => {
    if (sample(t, 'paper', { rate: 1.22 })) return;
    noise(t, 0.45, 'lowpass', 1800, 300, 0.6, { attack: 0.02 });
    noise(t, 0.3, 'bandpass', 3500, 1500, 0.2, { q: 1.5 });
  }),
  /** 稻草人嘲讽：拨浪鼓似的「咯咯咯」+ 一声上扬的口哨，怪会被吸过去 */
  taunt: () => play('world', (t) => {
    if (sample(t, 'growl', { rate: 1.45 })) return;
    for (let i = 0; i < 4; i++) noise(t + i * 0.055, 0.04, 'bandpass', 1300, 1100, 0.45, { q: 7 });
    tone(t + 0.24, 0.22, 'triangle', 900, 1700, 0.18, { attack: 0.02 });
  }),
  /** 僵尸撞墙眩晕：一记闷撞，然后卡通里绕头转的「啾啾」 */
  stun: () => play('world', (t) => {
    if (sample(t, 'chimes', { rate: 1.32, vol: 0.7 })) return;
    tone(t, 0.25, 'sine', 140, 40, 0.9, { drive: 1.5 });
    noise(t, 0.18, 'lowpass', 1100, 150, 0.5);
    for (let i = 0; i < 3; i++) tone(t + 0.18 + i * 0.12, 0.08, 'sine', 2000, 2700, 0.1);
  }),
  /** 木箱、篮子、干草、稻草人被打了一下 */
  woodHit: (x) => play('world', (t) => {
    if (sample(t, 'wood')) return;
    noise(t, 0.06, 'bandpass', 900 * rnd(0.1), 700, 0.6, { q: 4 });
    tone(t, 0.08, 'sine', 210, 120, 0.4);
  }, { gap: 0.05, key: 'wood', pan: panOf(x) }),
  /** 木箱、篮子被打碎：裂开 + 碎木片落地 */
  woodBreak: (x) => play('world', (t) => {
    if (sample(t, 'break_wood')) return;
    noise(t, 0.04, 'highpass', 2500, 1800, 0.6);
    noise(t, 0.2, 'bandpass', 800, 400, 0.7, { q: 2, drive: 2 });
    tone(t, 0.14, 'sine', 180, 70, 0.6);
    for (let i = 0; i < 5; i++) noise(t + 0.06 + Math.random() * 0.2, 0.03, 'bandpass', 1200 + Math.random() * 1500, 1000, 0.25, { q: 7 });
  }, { gap: 0.05, key: 'woodBreak', pan: panOf(x) }),
  /** 长剑打掉弹幕：一声清脆的金属「锵」（不谐和泛音才像金属） */
  deflect: () => play('weapon', (t) => {
    if (sample(t, 'parry')) return;
    noise(t, 0.03, 'highpass', 4500, 3500, 0.5);
    [1, 1.51, 2.27].forEach((r, i) => tone(t, 0.3 - i * 0.06, 'triangle', 1900 * r, 1880 * r, 0.16 - i * 0.04));
  }, { gap: 0.05, key: 'deflect' }),
  /** 剑第三下重击：更低更重的「呼」+ 一下下沉 */
  heavy: () => play('weapon', (t) => {
    if (sample(t, 'weight', { rate: 0.82, vol: 0.75 })) return;
    noise(t, 0.24, 'bandpass', 350, 1500, 0.6, { q: 1.2, attack: 0.04 });
    tone(t, 0.2, 'sine', 150, 55, 0.5, { attack: 0.02 });
  }),
  /** 门打开：木门「吱呀」+ 落闩，最后一声亮一点的提示（门开了可以走了） */
  door: () => play('world', (t) => {
    if (sample(t, 'door')) return;
    tone(t, 0.45, 'sawtooth', 85, 140, 0.15, { lp: 1200, lpQ: 6, vib: [23, 10], attack: 0.03 });
    tone(t + 0.42, 0.16, 'sine', 170, 70, 0.36);
    noise(t + 0.42, 0.05, 'bandpass', 1500, 1100, 0.3, { q: 4 });
    pluck(t + 0.5, note('G5'), 0.12, 0.3);
    pluck(t + 0.58, note('D6'), 0.1, 0.4);
  }),
  /** 午夜钟声：教堂钟的几个不谐和分音（低一个八度的嗡、基音、小三度、五度、八度），尾巴长 */
  bell: (t0 = 0) => play('world', (t) => {
    if (sample(t + t0, 'bell')) return;
    const s = t + t0, f = 196;
    [[0.5, 0.35, 2.6], [1, 0.5, 2.2], [1.19, 0.16, 1.4], [1.5, 0.12, 1.2], [2, 0.2, 1.6], [2.51, 0.07, 0.9]].forEach(([r, v, d]) => tone(s, d, 'sine', f * r, f * r * 0.995, v, { attack: 0.004 }));
    noise(s, 0.04, 'bandpass', 2400, 1800, 0.3, { q: 3 });
  }),
  /** 时钟最后几秒的滴答：木头「嗒」 */
  clock: () => play('world', (t) => {
    if (sample(t, 'tick', { rate: 0.8 })) return;
    noise(t, 0.035, 'bandpass', 2200, 1900, 1, { q: 4 });
    tone(t, 0.05, 'triangle', 1200, 1150, 0.3);
  }),

  // ================= 拾取与界面 =================
  /** 捡南瓜：两颗往上的拨弦音；连着捡越捡越高（最多高一个八度），一路吸过来像一串金币 */
  pumpkin: () => {
    const now = performance.now() / 1000;
    pickCombo = now - pickAt < 0.6 ? Math.min(5, pickCombo + 1) : 0;
    pickAt = now;
    const k = 2 ** (pickCombo / 12);
    return play('pickup', (t) => {
      if (sample(t, 'pickup_pumpkin', { rate: k })) return;
      pluck(t, note('E5') * k, 0.3, 0.12, 'square');
      pluck(t + 0.055, note('B5') * k, 0.26, 0.18, 'triangle');
    }, { gap: 0.04, key: 'pumpkin' });
  },
  /** 捡心：温暖的上行三和弦 + 一层亮闪闪 */
  heart: () => play('pickup', (t) => {
    if (sample(t, 'chimes', { rate: 1.18 })) return;
    ['C5', 'E5', 'G5', 'C6'].forEach((n, i) => pluck(t + i * 0.06, note(n), 0.26, 0.35, 'sine'));
    noise(t + 0.1, 0.35, 'highpass', 6000, 9000, 0.06, { attack: 0.05 });
  }),
  /** 进行为卡、拿武器的小提示（选卡、宝箱拿武器） */
  chime: () => play('pickup', (t) => {
    if (sample(t, 'glass')) return;
    pluck(t, note('A5'), 0.26, 0.2);
    pluck(t + 0.08, note('E6'), 0.22, 0.32);
  }),
  /** 拿到新武器：金属「锵」+ 上行两音 */
  weaponGet: () => play('pickup', (t) => {
    if (sample(t, 'draw')) { sample(t + 0.09, 'glass'); return; }
    noise(t, 0.03, 'highpass', 4500, 3500, 0.4);
    [1, 1.51, 2.27].forEach((r, i) => tone(t, 0.35 - i * 0.07, 'triangle', 1100 * r, 1100 * r, 0.14 - i * 0.03));
    pluck(t + 0.1, note('D5'), 0.25, 0.2);
    pluck(t + 0.18, note('A5'), 0.25, 0.35);
  }),
  /** 切武器：短促的金属「咔嚓」 */
  swap: () => play('ui', (t) => {
    if (sample(t, 'catch', { vol: 0.82 })) return;
    noise(t, 0.035, 'bandpass', 3200, 2600, 0.9, { q: 3 });
    noise(t + 0.045, 0.035, 'bandpass', 2300, 1900, 0.8, { q: 3 });
  }, { gap: 0.06, key: 'swap' }),
  /** 斧头飞回手里：一声接住的「啪」 */
  catch: () => play('weapon', (t) => {
    if (sample(t, 'wood', { rate: 0.78 })) return;
    noise(t, 0.05, 'bandpass', 1800, 1300, 1, { q: 2 });
    tone(t, 0.08, 'triangle', 1500, 1400, 0.2);
    tone(t, 0.06, 'sine', 300, 150, 0.4);
  }, { gap: 0.1, key: 'catch' }),
  /** 清场：一段短小号角（大调琶音收在主音上），告诉玩家这间打完了 */
  clear: () => play('ui', (t) => {
    if (sample(t, 'clear_fanfare')) return;
    ['G4', 'C5', 'E5', 'G5'].forEach((n, i) => {
      const f = note(n);
      tone(t + i * 0.09, 0.2, 'square', f, f, 0.1, { lp: 2600 });
      pluck(t + i * 0.09, f, 0.2, 0.25);
    });
    const te = t + 0.38;
    ['C5', 'E5', 'G5', 'C6'].forEach((n) => { const f = note(n); tone(te, 0.7, 'square', f, f, 0.06, { lp: [3000, 900], attack: 0.01 }); tone(te, 0.8, 'triangle', f, f, 0.12, { attack: 0.01 }); });
    tone(te, 0.6, 'sine', note('C3'), note('C3'), 0.35);
  }),
  /** 打败南瓜王：更长的号角 */
  victory: () => play('ui', (t) => {
    if (sample(t, 'victory')) return;
    ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((n, i) => pluck(t + i * 0.1, note(n), 0.24, 0.3));
    const te = t + 0.55;
    ['C4', 'G4', 'C5', 'E5', 'G5', 'C6'].forEach((n) => { const f = note(n); tone(te, 1.6, 'triangle', f, f, 0.12, { attack: 0.02 }); tone(te, 1.2, 'square', f, f, 0.04, { lp: [3500, 800], attack: 0.02 }); });
    noise(te, 1.2, 'highpass', 5000, 9000, 0.06, { attack: 0.2 });
  }),
};

/** M 键：开关所有声音 */
export function toggleMute(scene) {
  audioState.muted = !audioState.muted;
  scene.sound.mute = audioState.muted;
  // 背景音乐和音效都走 core/audio.js 的总线，不归 Phaser 管；还没解锁音频就等解锁后再设
  onAudioReady(applyVolumes);
  return audioState.muted;
}
