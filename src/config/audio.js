// 夜间混音。素材已做短时响度匹配，保留命中相对挥空的动态余量。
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
  // 危险度改变强弱，不改变乐器音准。
  danger: {
    enabled: true,
    /** 南瓜王本身算不算「靠近的怪」 */
    includeBoss: true,
    /** playbackRate / 音量变化的平滑时间常数（秒） */
    smoothing: 0.2,
  },
  /** 曲目：url 相对 index.html（文件在 public/music/） */
  tracks: {
    field: { url: 'music/field.mp3', volume: 0.065, ambience: true },
    fireplace: { url: 'music/fireplace.mp3', volume: 0.10, ambience: true },
    vault: { url: 'music/vault.mp3', volume: 0.074, ambience: true },
    battle: {
      url: 'music/battle-moonlit-pumpkin-patch.mp3',
      volume: 1,
      /** rateUp：贴脸时快多少（0.06 = 快 6%、音高也高一点）；gainDb：贴脸时响多少；near/far：多少格算贴脸/算远；attack/release：涨/退的快慢（秒） */
      danger: { rateUp: 0, gainDb: 1.6, near: 2.2, far: 6.5, attack: 0.25, release: 1.6 },
    },
    boss: {
      url: 'music/boss-pumpkin-king.mp3',
      volume: 1,
      danger: { rateUp: 0, gainDb: 1.2, near: 2.5, far: 7, attack: 0.25, release: 1.6 },
    },
  },

  sfx: {
    useSamples: true,
    sampleHits: { sword: 1, axe: 1, hammer: 1.1, bow: 0.84, staff: 0.9 },
    samples: {
      swing_sword: 0.33, swing_sword_b: 0.32, swing_heavy: 0.47,
      hit_sword: 0.76, hit_sword_b: 0.75, hit_heavy: 0.8, hit_bow: 0.75,
      shot_bow: 0.43, slam_hammer: 0.72, cast_staff: 0.48,
      kill_pumpkin: 0.59, hurt_player: 0.91, player_roll: 0.48,
      pickup_pumpkin: 0.42, clear_fanfare: 0.68, victory: 0.92, defeat: 0.65,
      bones_collapse: 0.65, witch_cast: 0.65, boss_roar: 0.83,
      edge: 0.49, gust: 0.6, draw: 0.49, parry: 0.5, wood: 0.52, catch: 0.53,
      fall: 0.58, weight: 0.62, paper: 0.4, break_wood: 0.67, growl: 0.68,
      hiss: 0.67, boom: 0.86, bell: 0.59, tick: 0.4, seeds: 0.58,
      coins: 0.6, glass: 0.5, chimes: 0.52, fire: 0.55, door: 0.65, perfect: 0.73,
    },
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
    volume: 0.095,
    baseRate: 1.12,
    stone: ['step_stone_0', 'step_stone_1', 'step_stone_2'],
    /** 播放速度还要跟着走路快慢走（乘上走路动画的播放倍率），再叠一点随机，连步不呆板 */
    rateRandom: 0.05,
    /** 每一步音量随机浮动 ±12% */
    volumeRandom: 0.12,
    /** 两步之间至少隔这么久（秒），换方向时走路相位可能跳变，防止一下子连出两声 */
    minGap: 0.09,
    /** 用哪几个单步做素材，随机挑，尽量不和上一声重复 */
    keys: ['step_dirt_0', 'step_dirt_1', 'step_dirt_2', 'step_dirt_3', 'step_dirt_4'],
  },
  /** 结算界面老虎机抽奖的音效（见 ui/slot-sfx.js）。中奖那一刻值得响一点，所以比脚步高不少 */
  slot: {
    /** 音量，0 = 关掉。控制台 __dev.slotMix(0.3) 可以边听边调 */
    volume: 0.4,
  },
};
