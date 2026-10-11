// 武器。来源：数值与关卡设计 v2 第二节【测】。负责人：子 agent A（可在这里加字段，改已有数值要在任务报告里说明）。
// 字段名和数值测试机的 WEAPON_FIELDS 一致。距离单位：格；速度：格/秒；时间：秒。
export const WEAPONS = {
  // 改版 v3：伤害 15 → 18；三连击（第 3 下伤害 ×comboMul、击退 comboKb、角度 comboArc，打完多停 comboRest 倍攻击间隔）；
  // 挥砍能打掉范围内的敌方弹幕（deflect）【建议】
  sword: { name: 'Sword', aspd: 90, dmg: 14, range: 1.6, arc: 110, kb: 0.3, comboMul: 2, comboKb: 1.0, comboArc: 150, comboWindow: 0.45, comboRest: 1.2, deflect: true },
  bow: { name: 'Bow', aspd: 50, dmg: 25, range: 7, pspd: 13, kb: 0.15 },
  axe: { name: 'Axe', aspd: 90, dmg: 16, range: 1.5, arc: 90, tdmg: 30, trange: 6, tspd: 11, kb: 0.35 },
  // v2：大锤攻速从 v1 的 20 改成 25（测试机默认值还是 20，以 v2 为准）
  hammer: { name: 'Hammer', aspd: 25, dmg: 45, reach: 1.2, radius: 1.5, windup: 0.4, windMove: 40, kb: 0.8 },
  staff: { name: 'Staff', aspd: 50, dmg: 7, range: 6, pspd: 9, slow: 40, slowDur: 1.5, pierce: false, kb: 0 },
};

/** 武器 id 的固定顺序：老虎机卷轴、测试机快捷键都按这个顺序 */
export const WEAPON_IDS = ['sword', 'bow', 'axe', 'hammer', 'staff'];

/** 武器在手上的显示：length = 画面上的长度（格），gripX = 握把在图片宽度上的位置（0 左端～1 右端） */
export const WEAPON_DISPLAY = {
  sword: { length: 1.3, gripX: 0.12 },
  // 弓的图是竖着画的（75×256），length 按图宽算：0.35 格宽 ≈ 1.2 格高；握把在图中间
  bow: { length: 0.35, gripX: 0.5 },
  axe: { length: 1.0, gripX: 0.15 },
  hammer: { length: 1.2, gripX: 0.12 },
  staff: { length: 1.15, gripX: 0.1 },
};
