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

  // ---- 以下是 D 新加的字段 ----
  // 第二、三关地面图还没出时（清单里没有对应 key），在 ground_level1 上叠的色调，用来区分「南瓜田」「庄园」。有图了就不会用。
  groundTint: { ground_level2: 0xb7a0d8, ground_level3: 0x8a9bc4 },
  // 栅栏柱上芜菁甘蓝灯的位置（地面图上的 0～1 坐标），在上面叠一圈暖色光晕。按地面图 key 分，换新地面图要重新量。
  lamps: {
    ground_level1: [[0.238, 0.044], [0.755, 0.024], [0.029, 0.308], [0.029, 0.796], [0.957, 0.308], [0.957, 0.80]],
  },
  lampGlow: { radius: 1.3, color: 0xffa23a, alpha: 0.55 }, // 光晕半径（格）、颜色、基础透明度
  // 开门提示（门口向上的箭头）
  gateHint: { offsetY: 1.0, bob: 0.22, color: 0xffd36b },
  // 进入新一关（每关第 1 间）时屏幕中间显示的关卡名，停留秒数
  levelBanner: { hold: 1.5 },
};

// 障碍物显示和碰撞尺寸（格）。body 是脚下的碰撞矩形，宽 × 高。
// solid: true = 打不碎（石头、树桩、石墙）；false = 打得碎，hits = 挨几下碎（任意武器一次命中算一下）。
export const OBSTACLES = {
  obs_boulder: { width: 1.3, body: [1.0, 0.55], solid: true },
  obs_stump: { width: 1.3, body: [0.8, 0.5], solid: true },
  obs_wall: { width: 1.8, body: [1.6, 0.55], solid: true },
  obs_hay: { width: 1.2, body: [1.0, 0.55], solid: false, hits: 3, chip: 0xe6c46a },
  obs_crate: { width: 1.0, body: [0.85, 0.5], solid: false, hits: 2, chip: 0xc9965a },
  obs_basket: { width: 1.1, body: [0.9, 0.5], solid: false, hits: 2, chip: 0xd9b36b },
  obs_scarecrow: { width: 1.0, body: [0.5, 0.4], solid: false, hits: 3, chip: 0xd8b66a },
};

// 可破坏物打碎后的掉落（百分数，v1 只写了「小概率」，默认值是 D 定的）。
// 每个碎掉的东西各掷一次南瓜和心，互相独立。比怪物的掉率（南瓜 40%、心 15%）低。
export const BREAKABLE_DROPS = { pumpkin: 15, heart: 5 };

// 9 个房间各一套固定摆法（下标 = 房间序号 0～8，第 9 间是 Boss 房，用 BOSS_LAYOUT）。
// x、y 是障碍物脚底中心的格坐标。每套 5～6 个，打不碎和打得碎混着放。
// 约束（tools/test/D/check-layouts.mjs 会逐条检查）：出生点 2 格内空着、门前 2 格内空着、
// 障碍物之间和离墙的缝 ≥ 1 格、出生点到门有路。
export const LAYOUTS = [
  // 第 1 关：芜菁甘蓝田。第 1 间最简单，两侧各一堆，中间一个树桩
  [
    { key: 'obs_boulder', x: 3.4, y: 4.0 }, { key: 'obs_hay', x: 11.6, y: 4.0 },
    { key: 'obs_stump', x: 7.5, y: 5.8 }, { key: 'obs_crate', x: 2.4, y: 7.6 }, { key: 'obs_basket', x: 12.6, y: 7.2 },
  ],
  // 第 2 间：两道石墙夹出一条中路
  [
    { key: 'obs_wall', x: 4.6, y: 5.2 }, { key: 'obs_wall', x: 10.4, y: 5.2 }, { key: 'obs_hay', x: 7.5, y: 3.7 },
    { key: 'obs_stump', x: 2.2, y: 3.0 }, { key: 'obs_basket', x: 12.8, y: 3.0 }, { key: 'obs_crate', x: 7.5, y: 6.4 },
  ],
  // 第 3 间（有女巫）：散点，中间一个稻草人当掩体
  [
    { key: 'obs_boulder', x: 3.2, y: 3.6 }, { key: 'obs_boulder', x: 11.8, y: 3.6 }, { key: 'obs_scarecrow', x: 7.5, y: 5.4 },
    { key: 'obs_hay', x: 3.8, y: 7.2 }, { key: 'obs_crate', x: 11.2, y: 7.2 }, { key: 'obs_stump', x: 7.5, y: 3.9 },
  ],
  // 第 2 关：南瓜田。可破坏物更多
  [
    { key: 'obs_scarecrow', x: 3.6, y: 4.0 }, { key: 'obs_scarecrow', x: 11.4, y: 4.0 }, { key: 'obs_basket', x: 7.5, y: 5.6 },
    { key: 'obs_boulder', x: 2.4, y: 7.4 }, { key: 'obs_stump', x: 12.6, y: 7.4 },
  ],
  [
    { key: 'obs_wall', x: 3.2, y: 6.0 }, { key: 'obs_wall', x: 11.8, y: 6.0 }, { key: 'obs_stump', x: 7.5, y: 4.5 },
    { key: 'obs_basket', x: 5.0, y: 3.0 }, { key: 'obs_basket', x: 10.0, y: 3.0 }, { key: 'obs_crate', x: 7.5, y: 6.3 },
  ],
  [
    { key: 'obs_boulder', x: 2.4, y: 3.2 }, { key: 'obs_stump', x: 12.6, y: 3.2 }, { key: 'obs_scarecrow', x: 5.2, y: 5.6 },
    { key: 'obs_scarecrow', x: 9.8, y: 5.6 }, { key: 'obs_crate', x: 7.5, y: 4.0 }, { key: 'obs_hay', x: 2.6, y: 7.6 },
  ],
  // 第 3 关：庄园。石头多
  [
    { key: 'obs_wall', x: 3.6, y: 3.8 }, { key: 'obs_wall', x: 11.4, y: 3.8 }, { key: 'obs_boulder', x: 7.5, y: 5.6 },
    { key: 'obs_crate', x: 3.0, y: 7.4 }, { key: 'obs_crate', x: 12.0, y: 7.4 },
  ],
  [
    { key: 'obs_boulder', x: 2.6, y: 5.2 }, { key: 'obs_boulder', x: 12.4, y: 5.2 }, { key: 'obs_wall', x: 7.5, y: 4.3 },
    { key: 'obs_basket', x: 5.0, y: 6.8 }, { key: 'obs_hay', x: 10.0, y: 6.8 }, { key: 'obs_stump', x: 7.5, y: 6.4 },
  ],
];
/** Boss 房：只在四个边角放一点，中间留给南瓜王冲撞 */
export const BOSS_LAYOUT = [
  { key: 'obs_stump', x: 1.7, y: 2.8 }, { key: 'obs_stump', x: 13.3, y: 2.8 },
  { key: 'obs_crate', x: 1.5, y: 9.2 }, { key: 'obs_crate', x: 13.5, y: 9.2 },
];
