// 掉落、经济、卡牌。来源：v2 第七、八节【测】。负责人：子 agent E（卡牌、重抽、老虎机）和 D（掉落物）。
// drops 字段名和数值测试机 DROP_FIELDS 一致；cards 的格式和测试机一致：{ stat, val, w }。
export const DROPS = {
  startPumpkins: 10,  // 测试机「重置时的南瓜」，只给测试机用。正式开局给几个看 rules.js 的 startPumpkins
  pumpkin: 40,        // 南瓜掉率 %
  heart: 15,          // 心掉率 %
  heal: 20,           // 心回血
  rerollBase: 1,      // 重抽卡牌起始价
  rerollInc: 1,       // 重抽每次涨价
  rerollReset: true,  // 重抽价格每个房间重置
  slotBase: 2,        // 老虎机价格
  slotInc: 0,         // 老虎机每次涨价
  refund: true,       // 对子是已有武器时返还南瓜
  enhPct: 30,         // 强化版伤害加成 %
  noDup: true,        // 三选一不出同一张卡
  slotStopMs: [650, 1000, 1350], // UI：三个卷轴依次停下的时间（毫秒），只用于演出
  autoSettle: false,  // 测试机的「清场后自动打开结算」。游戏里用 rules.js 的 settleTrigger
};

/** stat：hp 血量上限 / crit 暴击率 / spd 移速 / atk 攻击力 / aspd 攻速；val：百分比；w：权重（总和不必是 100） */
// 改版 v3：数值调大到感觉得到（攻击 5/10% → 12/20%，移速 7/10% → 10/15%，攻速 5/10% → 10/15%）【建议】
export const CARDS = [
  { stat: 'hp', val: 20, w: 40 },
  { stat: 'crit', val: 10, w: 25 },
  { stat: 'spd', val: 10, w: 30 },
  { stat: 'atk', val: 12, w: 30 },
  { stat: 'aspd', val: 10, w: 20 },
  { stat: 'hp', val: 30, w: 20 },
  { stat: 'crit', val: 20, w: 10 },
  { stat: 'spd', val: 15, w: 12 },
  { stat: 'atk', val: 20, w: 15 },
  { stat: 'aspd', val: 15, w: 10 },
];

/**
 * 行为卡（改版 v3）：不加数值，改打法。desc 是卡面上那一行，要短（20 个字母左右），完整说明见这里的注释：
 *   jack 击杀的怪留下南瓜灯，delay 秒后炸开（radius 格，dmg 伤害）；seed 每 every 次攻击额外射一颗南瓜籽；
 *   ember 翻滚路上留火（每团 life 秒，每秒 dps 伤害）；root 命中 chance% 定身 dur 秒；hearty 每清一间回 heal 血；
 *   thick 被打时 radius 格内的怪受 dmg 伤害。每张一局只能拿一次，拿了就不再出现。w 是权重，和 CARDS 一起抽。
 * icon 用现有素材；数值都是【建议】。
 */
export const PERKS = {
  // 火：烧
  jack: { family: 'fire', label: "Jack's Revenge", desc: 'Kills burst like bombs', icon: 'boss_bomb_armed', w: 22, delay: 0.8, radius: 1.3, dmg: 30 },
  ember: { family: 'fire', label: 'Ember Roll', desc: 'Rolls leave fire', icon: 'fx_ember', w: 20, life: 1.4, radius: 0.55, dps: 10 },
  kindling: { family: 'fire', label: 'Kindling', desc: 'Crits set foes ablaze', icon: 'proj_bomb', w: 18 },
  bonfire: { family: 'fire', label: 'Bonfire Heart', desc: 'Lantern charges +50%', icon: 'obs_bomb_lit', w: 16, mul: 50 },
  // 根：控
  root: { family: 'root', label: 'Root Snare', desc: 'Hits may root foes', icon: 'weapon_staff', w: 20, chance: 15, dur: 1 },
  hearty: { family: 'root', label: 'Hearty Swede', desc: '+15 HP after fights', icon: 'pickup_heart', w: 18, heal: 15 },
  thick: { family: 'root', label: 'Thick Skin', desc: 'Getting hit hurts foes', icon: 'icon_hp', w: 18, radius: 1.4, dmg: 20 },
  bramble: { family: 'root', label: 'Bramble Roll', desc: 'Rolling roots foes', icon: 'obs_hedge', w: 16, radius: 1.0, dur: 1.2 },
  // 种子：多打几下、多拿南瓜
  seed: { family: 'seed', label: 'Seed Spitter', desc: 'Every 3rd hit: a seed', icon: 'proj_seed', w: 22, every: 3, dmg: 14, spd: 12, range: 7 },
  harvest: { family: 'seed', label: 'Good Harvest', desc: 'Kills may drop pumpkins', icon: 'pickup_pumpkin', w: 18, chance: 25 },
  sprout: { family: 'seed', label: 'Sprouting', desc: 'Heal 1 per kill', icon: 'decal_sprouts', w: 18, heal: 1 },
  // 灯：完美翻滚和灯笼大招
  afterglow: { family: 'light', label: 'Afterglow', desc: 'PERFECT rolls heal 6', icon: 'hero_big', w: 16, heal: 6 },
  echo: { family: 'light', label: 'Flare Echo', desc: 'Lantern bursts twice', icon: 'proj_orb', w: 14, mul: 0.5, delay: 0.5 },
  moth: { family: 'light', label: 'Moth to Flame', desc: '+15% crit, lantern full', icon: 'icon_crit', w: 16, crit: 15 },
};

/**
 * 行为卡的流派：同一流派拿满 3 张，触发套装效果（一局只触发一次，之后一直有效）。
 *   fire  Wildfire：所有命中都点燃（每秒 burn.dps，持续 burn.dur 秒）
 *   root  Deep Roots：被减速、定身、眩晕的怪受到伤害 × (1 + dmg%)
 *   seed  Overgrowth：每 2 次攻击就射一颗南瓜籽，南瓜籽穿透
 *   light Radiance：灯火充能翻倍
 */
export const FAMILIES = {
  fire: { label: 'Fire', color: '#ff7a3a', set: 'Wildfire', setDesc: 'Every hit sets foes ablaze' },
  root: { label: 'Root', color: '#8ac85a', set: 'Deep Roots', setDesc: 'Slowed foes take +40% damage', dmg: 40 },
  seed: { label: 'Seed', color: '#ffd36b', set: 'Overgrowth', setDesc: 'Seeds every 2nd hit, and they pierce' },
  light: { label: 'Light', color: '#fff0b0', set: 'Radiance', setDesc: 'Lantern charges twice as fast' },
};
/** 燃烧：Kindling 暴击点燃、Wildfire 全部点燃 */
export const BURN = { dps: 8, dur: 2 };

/** 卡牌文字和图标（游戏内文字全部英文） */
export const CARD_STATS = {
  hp: { label: 'Vitality', desc: 'Max HP', icon: 'icon_hp' },
  crit: { label: 'Precision', desc: 'Crit Chance', icon: 'icon_crit' },
  spd: { label: 'Swiftness', desc: 'Move Speed', icon: 'icon_spd' },
  atk: { label: 'Might', desc: 'Attack', icon: 'icon_atk' },
  aspd: { label: 'Frenzy', desc: 'Attack Speed', icon: 'icon_aspd' },
};
