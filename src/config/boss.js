// 南瓜王。来源：v2 第五节（招式和出招顺序来自队友 B 方案，标【建议】的是 AI 补的初值）。
// 负责人：子 agent C（可在这里加字段，改已有数值要在任务报告里说明）。距离：格；速度：格/秒；时间：秒。
export const BOSS = {
  name: 'The Pumpkin King',
  hp: 1500,              // 【建议】
  enrageAt: 0.2,         // 血量低于 20% 进入狂暴（二阶段）
  nearDist: 3,           // 「靠近」的判定距离【建议】
  gap: 5,                // 普通时每招间隔
  gapEnraged: 4,         // 狂暴时每招间隔
  pattern: ['charge', 'charge', 'bomb'],         // 玩家离得远时的循环
  patternEnraged: ['charge', 'bomb', 'charge'],
  stompWhenNear: true,          // 玩家靠近时优先践踏
  stompWhenNearEnraged: true,   // 狂暴后近处是否仍优先践踏（v2 第十节未定，默认「仍然优先」）
  contactDamage: 0,      // 身体接触不扣血【建议】
  affectedByDifficulty: false, // 逐关变难是否也作用在南瓜王上（v2 没写，默认不作用，避免 1500 血再乘 1.3）
  charge: {
    dmg: 15, windup: 2.5, windupEnraged: 1.5,
    spd: 8, spdEnraged: 11,      // 【建议】
    maxDist: 8,                  // 冲到墙或冲满 8 格为止【建议】
    missStun: 2, missStunEnraged: 0, // 没撞到原地呆 2 秒；狂暴后不停顿
  },
  bomb: { dmg: 15, fall: 2.5, radius: 1.2, count: 1, countEnraged: 2 },
  stomp: { dmg: 20, windup: 2, windupEnraged: 1, total: 3, radius: 2.5 },
};

export const BOSS_DISPLAY = {
  texture: 'boss_phase1',
  textureEnraged: 'boss_phase2',
  radius: 1.0,    // 碰撞半径（格）
  canvas: 4.5,    // 显示大小（格），约为主角的 3 倍
};
