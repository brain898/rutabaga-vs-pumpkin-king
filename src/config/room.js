// 房间布局。负责人：子 agent D。单位：格（房间 15×10 格，左上角为 0,0）。
//
// 画面 960×640 = 整个房间。地面图四周画了栅栏和天空，栅栏内侧才是能走的区域。
// 能走的区域：左右各留 0.5 格、下边 0.5 格（和测试机的 30px 墙一致）；上边留 1 格，给出口门和 HUD。
// 所以实际可活动范围是 14 × 8.5 格（测试机是 14 × 9 格，少了半格，见接口约定「坐标」一节）。
export const ROOM = {
  walls: { left: 0.5, right: 0.5, top: 1, bottom: 0.5 },
  // 地面图里栅栏内侧在原图上的位置（0～1）。游戏把这块拉伸对齐到上面的可活动范围，栅栏外的部分露在四周。
  groundInterior: { x0: 0.045, y0: 0.135, x1: 0.955, y1: 0.86 },
  gate: { x: 7.5, width: 2.4 },         // 出口门在上边正中，宽 2.4 格
  playerStart: { x: 7.5, y: 8.6 },      // 主角出生点（下边中间）
  minSpawnDist: 4.5,                    // 小怪出生点离主角至少 4.5 格（测试机同值）
};

// 障碍物显示和碰撞尺寸（格）。body 是脚下的碰撞矩形，宽 × 高。
export const OBSTACLES = {
  obs_boulder: { width: 1.3, body: [1.0, 0.55], solid: true },
  obs_stump: { width: 1.3, body: [0.8, 0.5], solid: true },
  obs_wall: { width: 1.8, body: [1.6, 0.55], solid: true },
  obs_hay: { width: 1.2, body: [1.0, 0.55], solid: false },
  obs_crate: { width: 1.0, body: [0.85, 0.5], solid: false },
  obs_basket: { width: 1.1, body: [0.9, 0.5], solid: false },
  obs_scarecrow: { width: 1.0, body: [0.5, 0.4], solid: false },
};

// 骨架阶段的固定摆法（只有打不碎的障碍物），x、y 是障碍物脚底中心的格坐标。D 负责改成随机生成并加入可破坏物。
export const LAYOUTS = [
  [{ key: 'obs_boulder', x: 3.5, y: 3.4 }, { key: 'obs_stump', x: 11.5, y: 6.6 }, { key: 'obs_wall', x: 4.5, y: 7.2 }],
  [{ key: 'obs_wall', x: 3.5, y: 5 }, { key: 'obs_wall', x: 11.5, y: 5 }, { key: 'obs_boulder', x: 7.5, y: 3.2 }],
  [{ key: 'obs_stump', x: 2.5, y: 3 }, { key: 'obs_boulder', x: 12.5, y: 3 }, { key: 'obs_stump', x: 9.5, y: 6.8 }],
];
/** Boss 房不放障碍物，南瓜王冲撞需要空间 */
export const BOSS_LAYOUT = [];
