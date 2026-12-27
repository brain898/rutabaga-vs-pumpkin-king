// 动作系统（大改造第一期）：武器特技（右键）、灯笼大招（Q）、完美翻滚。距离：格；时间：秒。
// 数值都是【建议】，实机试玩后再调。

/**
 * 武器特技：每把武器一招，右键放，cd 秒冷却（进新房间时冷却清零）。斧头的特技就是原来的回旋投掷，冷却跟攻击间隔走。
 *   sword  突刺：dist 格内 dur 秒冲过去，路上的怪都吃 dmg，冲刺全程无敌
 *   bow    穿心箭：一支大箭，穿透全部，dmg 伤害，射程 range
 *   hammer 震地：从脚下扩出 rings 圈冲击波，最远 radius 格，每只怪只吃一次 dmg 并眩晕 stun 秒
 *   staff  咒环：身边 radius 格的怪吃 dmg、被定身 root 秒、往外推开，同时打碎范围内的敌方弹幕
 */
export const SPECIALS = {
  sword: { label: 'Lunge', cd: 3, dist: 3.2, dur: 0.18, dmg: 32, kb: 0.9, width: 0.9 },
  bow: { label: 'Heartpiercer', cd: 3.5, dmg: 48, range: 11, pspd: 18, kb: 0.8 },
  axe: { label: 'Boomerang' },
  hammer: { label: 'Quake', cd: 5, radius: 3.6, rings: 3, dmg: 34, stun: 0.9, kb: 0.6 },
  staff: { label: 'Hex Ring', cd: 5, radius: 2.6, dmg: 26, root: 1.6, kb: 1.4 },
};

/**
 * 灯笼大招：击杀、精英击杀、完美翻滚、造成伤害给灯火充能，满 max 后按 Q 放。
 * 放出：windup 秒聚光（主角无敌），然后以主角为中心 radius 格内的怪吃 dmg、眩晕 stun 秒、击退 kb，
 * 全屏敌方弹幕打碎，主角回 heal 血，后面 slow 秒子弹时间。
 */
export const LANTERN = {
  max: 100,
  gain: { kill: 9, eliteKill: 22, perfect: 20, dmgPer100: 4 },
  windup: 0.35, radius: 5.2, dmg: 90, stun: 1.2, kb: 1.6, heal: 10, slow: 0.6,
  /** 进下一间房时保留多少（比例） */
  keep: 1,
};

/**
 * 完美翻滚：翻滚无敌帧里本该挨的打 = 完美。触发后 dur 秒子弹时间（敌人和弹幕按 scale 倍慢放），
 * crit 秒内所有攻击必定暴击。每次翻滚只触发一次。
 */
export const PERFECT = { dur: 0.7, scale: 0.3, crit: 1.6, chainBonus: 12 };

/**
 * 精英词缀：精英房和守门房里的部分怪带词缀。tint 常驻染色，aura 脚下光圈颜色，名字挂在头顶。
 *   armored  护甲：受到伤害 × dmgTaken，击退 × kb
 *   blazing  灼烧：走路时每 every 秒留一团火，玩家踩上每 0.5 秒吃 dmg，火持续 life 秒
 *   swift    迅捷：移速 × spd，出招冷却快 cd 倍
 *   splitting 分裂：死时分成 n 只小的，血量 hp 倍、体型 size 倍
 *   cursed   诅咒：死时向四周射出 n 颗紫色诅咒弹，每颗 dmg
 */
export const AFFIXES = {
  armored: { label: 'Armored', tint: 0xb8c8e8, aura: 0x6a8ac8, dmgTaken: 0.55, kb: 0.4 },
  blazing: { label: 'Blazing', tint: 0xffb880, aura: 0xff6a1f, every: 0.35, life: 2.2, radius: 0.5, dmg: 6 },
  swift: { label: 'Swift', tint: 0xfff0a0, aura: 0xffe040, spd: 1.45, cd: 1.4 },
  splitting: { label: 'Splitting', tint: 0xc8f0b0, aura: 0x6ad04a, n: 2, hp: 0.35, size: 0.7 },
  cursed: { label: 'Cursed', tint: 0xd8b0ff, aura: 0x9a4ad8, n: 8, dmg: 8, pspd: 5 },
};
/** 带词缀的怪：血量倍率、体型倍率、多掉几个南瓜 */
export const ELITE = { hpMul: 1.8, size: 1.15, pumpkins: 2 };

/**
 * 雕刻（替代原来的「强化版 +30% 伤害」）：每把武器两条路线，雕了之后伤害 × (1 + dmgPct%)，手上换成金色强化版的图。
 * 宝箱房、老虎机拿到的强化版随机给一条；篝火房和商店可以自己选。
 */
export const CARVINGS = {
  dmgPct: 15,
  sword: {
    a: { label: 'Crescent', desc: '3rd combo hit fires a wave' },
    b: { label: 'Whirl Lunge', desc: 'Lunge ends in a spin' },
  },
  bow: {
    a: { label: 'Splinter', desc: 'Arrows split on hit' },
    b: { label: 'Volley', desc: '+2 arrows per shot' },
  },
  axe: {
    a: { label: 'Ricochet', desc: 'Thrown axe bounces twice' },
    b: { label: 'Cleaver', desc: 'Melee hits stun briefly' },
  },
  hammer: {
    a: { label: 'Aftershock', desc: 'Slams hit a second time' },
    b: { label: 'Featherweight', desc: 'Half the windup' },
  },
  staff: {
    a: { label: 'Chain Hex', desc: 'Orbs arc to 2 more foes' },
    b: { label: 'Hex Bloom', desc: 'Orbs burst where they end' },
  },
};
/** 雕刻数值 */
export const CARVE_FX = {
  crescent: { dmg: 22, range: 5, pspd: 12 },
  whirl: { radius: 1.9, dmg: 24 },
  splinter: { n: 2, dmg: 6, spread: 40, range: 3.5 },
  volley: { extra: 2 },
  ricochet: { bounces: 2, range: 5 },
  cleaver: { stun: 0.45 },
  aftershock: { delay: 0.28, mul: 0.6 },
  feather: { windup: 0.5 },
  chain: { n: 2, range: 3, mul: 0.6 },
  bloom: { radius: 1.3, mul: 0.8 },
};
