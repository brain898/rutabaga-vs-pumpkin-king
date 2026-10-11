// 南瓜王。来源：v2 第五节（招式和出招顺序来自队友 B 方案，标【建议】的是 AI 补的初值）。
// 负责人：子 agent C（可在这里加字段，改已有数值要在任务报告里说明）。距离：格；速度：格/秒；时间：秒。
// 标【C 新增】的是 v2 没写、做招式表现时补的字段，不影响 v2 里已有的数值。
export const BOSS = {
  name: 'The Pumpkin King',
  hp: 1500,              // 【建议】
  enrageAt: 0.2,         // 血量低于 20% 进入狂暴（二阶段）
  nearDist: 3,           // 「靠近」的判定距离（两者中心距离）【建议】
  gap: 5,                // 普通时每招间隔（上一招结束到下一招开始）
  gapEnraged: 4,         // 狂暴时每招间隔
  firstDelay: 2,         // 出生淡入后到第一招的等待【C 新增】
  walkSpd: 1,            // 招式间隔里慢慢走向玩家的速度（格/秒）【C 新增】
  walkStopDist: 5,       // 走到离玩家这么近（格，中心距离）就停，不主动走进 nearDist，近身践踏只由玩家贴上来触发【C 新增】
  pattern: ['charge', 'charge', 'bomb'],         // 玩家离得远时的循环
  patternEnraged: ['charge', 'bomb', 'charge'],
  stompWhenNear: true,          // 玩家靠近时优先践踏
  stompWhenNearEnraged: true,   // 狂暴后近处是否仍优先践踏（v2 第十节未定，默认「仍然优先」）
  contactDamage: 0,      // 身体接触不扣血【建议】
  affectedByDifficulty: false, // 逐关变难是否也作用在南瓜王上（v2 没写，默认不作用，避免 1500 血再乘 1.3）
  enrageRoar: 0.8,       // 进狂暴时原地吼叫的时长（秒），期间不出招，只在两招之间触发【C 新增】
  charge: {
    dmg: 15, windup: 2.5, windupEnraged: 1.5,
    spd: 8, spdEnraged: 11,      // 【建议】
    maxDist: 8,                  // 冲到墙或冲满 8 格为止【建议】
    missStun: 2, missStunEnraged: 0, // 没撞到原地呆 2 秒；狂暴后不停顿
    recover: 0.4,                // 撞到玩家后的收势（秒），之后进入招式间隔【C 新增】
  },
  bomb: {
    dmg: 15, fall: 2.5, radius: 1.2, count: 1, countEnraged: 2,
    flight: 0.8,   // 南瓜在空中飞的时间（秒，包含在 fall 里），落地后变成待爆炸弹【C 新增】
    lead: 0.6,     // 第二个南瓜的预判：落点 = 玩家位置 + 玩家速度 × lead 秒【C 新增】
    spread: 1.8,   // 第二个南瓜离第一个至少这么远（格），玩家不动时往随机方向偏这么多【C 新增】
    throwTime: 0.5, // 扔完后 Boss 原地停多久再进入招式间隔（秒）【C 新增】
  },
  stomp: {
    dmg: 20, windup: 2, windupEnraged: 1, total: 3, radius: 2.5,
    air: 0.35,     // 蓄力最后这么多秒是跳在空中，蓄力结束那一刻砸地并判定伤害【C 新增】
    /**
     * 践踏之后的追击冲撞【新增】。以前贴着南瓜王打，它只会一招接一招地砸地，玩家站在脚下就能白嫖。
     * 现在砸完立刻朝玩家接一个「冲得更远、蓄力更短」的冲撞：贴脸打要付出代价。
     * delay 从「砸地那一刻」开始算，不是从这一招收尾开始算，所以是连招的感觉。
     */
    followUp: {
      enabled: true,
      delay: 0.35,           // 砸地后隔这么久起手（秒）
      windup: 0.7,           // 蓄力，比普通冲撞的 2.5 秒短得多，留给玩家的反应时间很少
      windupEnraged: 0.5,
      maxDist: 12,           // 冲 12 格（普通冲撞 8 格）：玩家往远处拉开也躲不掉
      spd: 9,                // 速度略快于普通冲撞的 8
      spdEnraged: 12,
      missStun: 1,           // 没撞到时的发呆，比普通冲撞的 2 秒短：躲开的收益小一点
      missStunEnraged: 0,
    },
  },
  death: { time: 1.3 }, // 死亡演出时长（秒），要比 RoomScene 进 VICTORY 的 1.5 秒短【C 新增】
  sfx: { volume: 0.45 }, // 招式预警合成音效的音量（0～1），0 = 关掉【C 新增】
};

export const BOSS_DISPLAY = {
  texture: 'boss_phase1',
  textureEnraged: 'boss_phase2',
  radius: 1.0,    // 碰撞半径（格），冲撞的命中宽度也按它算
  canvas: 4.5,    // 显示大小（格），约为主角的 3 倍
  bomb: 0.75,     // 飞行中的南瓜显示高度（格）【C 新增】
  bombArmed: 0.95, // 落地待爆炸弹显示高度（格，图里带火星，比飞行时大一点）【C 新增】
};
