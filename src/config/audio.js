// 音效、音乐数值。和画面手感无关的都在这里，代码里不要写死。
// 脚步声的素材是从一段森林脚步 foley 里切出来的 5 个单步（见 tools/build-steps.mjs），
// 什么时候响由走路动画的落脚帧决定（core/actor-view.js），多快由这里决定。
export const AUDIO = {
  // ---------- 背景音乐（core/music.js 播放，core/audio.js 的总线） ----------
  /** 音乐总线所在的总音量 */
  master: 1,
  /** 音乐总线音量。旧版 Phaser 播放时是 0.35，保持差不多的响度，不盖过音效 */
  music: 0.35,
  /** 循环接缝：两端低于这个 dB 的连续 minSilenceMs 以上算静音剪掉，然后首尾交叉淡化 crossfadeMs */
  trimSilenceDb: -66,
  minSilenceMs: 4,
  crossfadeMs: 25,
  /** 进房间淡入、换曲交叉淡化、离开房间淡出（秒） */
  fadeIn: 0.6,
  switchFade: 0.5,
  fadeOut: 0.45,
  /** 动态音乐：怪离得越近，曲子越快越高（每首的幅度在 tracks.*.danger 里） */
  danger: {
    enabled: true,
    /** 南瓜王本身算不算「靠近的怪」 */
    includeBoss: true,
    /** playbackRate / 音量变化的平滑时间常数（秒） */
    smoothing: 0.2,
  },
  /** 曲目：url 相对 index.html（文件在 public/music/） */
  tracks: {
    battle: {
      url: 'music/battle-moonlit-pumpkin-patch.mp3',
      volume: 1,
      /** rateUp：贴脸时快多少（0.06 = 快 6%、音高也高一点）；gainDb：贴脸时响多少；near/far：多少格算贴脸/算远；attack/release：涨/退的快慢（秒） */
      danger: { rateUp: 0.06, gainDb: 2, near: 2.2, far: 6.5, attack: 0.25, release: 1.6 },
    },
    boss: {
      url: 'music/boss-pumpkin-king.mp3',
      volume: 1,
      danger: { rateUp: 0.04, gainDb: 1.5, near: 2.5, far: 7, attack: 0.25, release: 1.6 },
    },
  },

  /** 主角走路脚步声 */
  steps: {
    /**
     * 音量，0 = 关掉。脚步是「一直在响」的声音，必须压到出招音效以下才算背景：
     * 素材 RMS 0.053，0.42 时峰值比挥剑音效高 10dB、RMS 高 14dB，一路都在抢耳朵；
     * 现在大约和挥剑音效齐平（比最早轻 14dB）。控制台 __dev.stepsMix(0.05) 可以边听边调。
     */
    volume: 0.08,
    /** 素材本身加快一点：原始录音的脚步偏慢偏长，1.3 倍听起来更利索，也塞得下一步的间隔 */
    baseRate: 1.3,
    /** 播放速度还要跟着走路快慢走（乘上走路动画的播放倍率），再叠一点随机，连步不呆板 */
    rateRandom: 0.05,
    /** 每一步音量随机浮动 ±12% */
    volumeRandom: 0.12,
    /** 两步之间至少隔这么久（秒），换方向时走路相位可能跳变，防止一下子连出两声 */
    minGap: 0.09,
    /** 用哪几个单步做素材，随机挑，尽量不和上一声重复 */
    keys: ['step_dirt_0', 'step_dirt_1', 'step_dirt_2', 'step_dirt_3', 'step_dirt_4'],
  },
  /** 结算界面老虎机抽奖的合成音效（见 ui/slot-sfx.js）。中奖那一刻值得响一点，所以比脚步高不少 */
  slot: {
    /** 音量，0 = 关掉。控制台 __dev.slotMix(0.3) 可以边听边调 */
    volume: 0.4,
  },
};
