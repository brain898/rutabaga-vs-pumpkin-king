// 基础规则。来源：数值与关卡设计 v2 第一节【测】。
// 字段名和数值测试机的 BASE_FIELDS 一致，测试机导出的导入码可以直接覆盖。
export const BASE = {
  aspdUnit: 1,      // 攻速 50 = 每秒几下。攻击间隔 = 1 ÷ (攻速 ÷ 50 × aspdUnit) 秒
  aspdCap: true,    // 攻速最高 100（卡牌加成后封顶）
  pSpeed: 4,        // 玩家移速，格/秒
  pHp: 100,         // 玩家初始血量上限
  iframe: 0.6,      // 受伤后无敌，秒
  critMult: 1.5,    // 暴击伤害倍率（初始暴击率 0，来自卡牌）
  hpMode: 'add',    // 血量上限卡：'add' 按初始值相加 / 'mul' 按当前上限连乘
  hpHeal: 'gain',   // 加上限时当前血量：'gain' 一起加上增加的部分 / 'none' 不变
};

/** 主角显示：radius 碰撞半径（格，测试机 18px ÷ 60 = 0.3），canvas 立绘画布显示边长（格） */
export const PLAYER_DISPLAY = { texture: 'hero', radius: 0.3, canvas: 1.5 };
