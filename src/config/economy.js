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
export const CARDS = [
  { stat: 'hp', val: 20, w: 40 },
  { stat: 'crit', val: 10, w: 25 },
  { stat: 'spd', val: 7, w: 35 },
  { stat: 'atk', val: 5, w: 30 },
  { stat: 'aspd', val: 5, w: 20 },
  { stat: 'hp', val: 30, w: 20 },
  { stat: 'crit', val: 20, w: 10 },
  { stat: 'spd', val: 10, w: 15 },
  { stat: 'atk', val: 10, w: 15 },
  { stat: 'aspd', val: 10, w: 10 },
];

/** 卡牌文字和图标（游戏内文字全部英文） */
export const CARD_STATS = {
  hp: { label: 'Vitality', desc: 'Max HP', icon: 'icon_hp' },
  crit: { label: 'Precision', desc: 'Crit Chance', icon: 'icon_crit' },
  spd: { label: 'Swiftness', desc: 'Move Speed', icon: 'icon_spd' },
  atk: { label: 'Might', desc: 'Attack', icon: 'icon_atk' },
  aspd: { label: 'Frenzy', desc: 'Attack Speed', icon: 'icon_aspd' },
};
