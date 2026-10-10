// 关卡表。来源：v2 第六节【B】。负责人：子 agent D。
// 3 关 × 3 个房间 = 9 个房间，按顺序编号 0～8。每个房间一波怪，清完开门。南瓜王在第 3 关第 3 间。
// spawns：{ 怪物类型 id: 数量 }。类型 id：vamp 吸血鬼、zomb 僵尸、witch 女巫、skel 骷髅、king 南瓜王。
// ground：地面图 key，清单里没有就用 ground_level1。
export const LEVELS = [
  {
    name: 'The Rutabaga Field',
    ground: 'ground_level1',
    rooms: [
      { spawns: { zomb: 1, vamp: 2 } },
      { spawns: { zomb: 1, vamp: 2, skel: 1 } },
      { spawns: { zomb: 2, vamp: 2, witch: 1 } },
    ],
  },
  {
    name: 'The Pumpkin Patch',
    ground: 'ground_level2',
    rooms: [
      { spawns: { vamp: 3, zomb: 1 } },
      { spawns: { vamp: 3, zomb: 1, skel: 1 } },
      { spawns: { vamp: 2, zomb: 2, skel: 1, witch: 1 } },
    ],
  },
  {
    name: "The Pumpkin King's Manor",
    ground: 'ground_level3',
    rooms: [
      { spawns: { zomb: 2, vamp: 2 } },
      { spawns: { skel: 2, vamp: 2, witch: 1 } },
      { spawns: { king: 1, skel: 2 }, boss: true },
    ],
  },
];

/**
 * 逐关变难（v2 第六节，还没定，先按相加写，做成开关）。
 * 每进一关怪物血量 +hpPct%、攻击 +atkPct%。
 * mode 'add'：第 n 关倍率 = 1 + pct × (n-1)，第二关 ×1.15/×1.10，第三关 ×1.30/×1.20
 * mode 'mul'：第 n 关倍率 = (1 + pct)^(n-1)
 */
export const DIFFICULTY = { enabled: true, mode: 'add', hpPct: 15, atkPct: 10 };
