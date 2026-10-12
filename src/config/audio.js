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

  /**
   * 合成音效（core/sfx-kit.js 和用它的 core/sfx.js、weapons/common.js、boss/sfx.js、core/sfx-events.js）。
   * 老版本每个模块各开一个 AudioContext、直连扬声器，挥剑只有 0.14 的滤波噪声，比音乐（0.35 总线）轻 20dB 以上，
   * 而且打中、击杀、受伤、捡东西、清场都没有声音。现在统一走 sfx 总线，后面挂一级限幅，单个音效可以开到接近满幅。
   * 控制台 __dev.sfxMix('hit', 0.8) 可以边玩边调某一组，__dev.sfxTest() 把所有音效挨个放一遍。
   */
  sfx: {
    /** 关闭后恢复原合成音；加载中或解码失败也逐声自动兜底。 */
    useSamples: true,
    /** 同一命中素材复用给多把武器，仍保留旧版轻箭、重锤的音量差。 */
    sampleHits: { sword: 0.9998, axe: 1, hammer: 1.5227, bow: 0.8643, staff: 0.8484 },
    /** 素材峰值统一到 -3dB，再按总线后的 50ms 短时 RMS 单独校准。 */
    samples: {
      hit_sword: 0.399,
      hit_heavy: 0.2318,
      kill_pumpkin: 0.6129,
      hurt_player: 0.5621,
      swing_sword: 0.0978,
      swing_heavy: 0.1361,
      slam_hammer: 0.5609,
      shot_bow: 0.856,
      cast_staff: 0.2006,
      pickup_pumpkin: 0.6009,
      clear_fanfare: 0.9068,
      bones_collapse: 0.3639,
      witch_cast: 0.3033,
      boss_roar: 0.5841,
      player_roll: 0.1395,
    },
    /** sfx 总线总音量 */
    volume: 1,
    /** 限幅压缩：压住很多音效同时响时的峰值。threshold 越低越「挤」，攻击很短才压得住打击的瞬态 */
    limiter: { threshold: -10, knee: 6, ratio: 12, attack: 0.002, release: 0.12 },
    /** 每组音量（0 = 关掉这一组）。命中最重要（打击感），出招挥空次之，界面和环境垫在下面 */
    groups: {
      weapon: 0.85,  // 出招：挥剑、射箭、扔斧头、砸锤
      hit: 0.9,      // 命中、暴击、击杀
      player: 0.85,  // 主角受伤、死亡、翻滚
      enemy: 0.55,   // 怪物出招、出生、骷髅散架
      world: 0.7,    // 爆炸、干草、稻草人、开门、钟
      pickup: 0.55,  // 捡南瓜、捡心、拿武器、选卡
      ui: 0.6,       // 清场、切武器
      boss: 0.85,    // 南瓜王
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
