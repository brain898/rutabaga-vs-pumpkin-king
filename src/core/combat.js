// 伤害公式和命中判定（公式照搬数值测试机）。
// 伤害 = 武器基础伤害 × (1 + 攻击卡%) × (强化版 ? 1 + enhPct% : 1) × (暴击 ? critMult : 1)
//
// 「可被打的目标」接口（Hittable）：怪物、骷髅骨头堆、可破坏障碍物都实现它
//   { x, y, radius, hittable: boolean, isEnemy?: boolean, takeHit(amount, { crit, angle, kb, slow, weapon }) }
//   x, y, radius 都是像素；kb = 击退距离（格）；slow = { pct, dur }
import { CONFIG } from '../config/index.js';
import { run } from './run-state.js';
import { hitstop } from './fx.js';

/** 掷一次伤害 */
export function rollDamage(base, enh = false) {
  const crit = Math.random() < run.critChance();
  return { amount: base * run.damageMult(enh) * (crit ? CONFIG.base.critMult : 1), crit };
}

/**
 * 对一个目标造成武器伤害（掷暴击、顿帧、调用 target.takeHit）。
 * @param {object} target Hittable
 * @param {number} base 武器基础伤害
 * @param {{ enh?: boolean, angle?: number, kb?: number, slow?: {pct:number,dur:number}, weapon?: string, noStop?: boolean }} opts  noStop：不顿帧（持续伤害用）
 */
export function hitTarget(target, base, opts = {}) {
  if (!target || !target.hittable) return null;
  const r = rollDamage(base, opts.enh);
  target.takeHit(r.amount, { ...opts, crit: r.crit });
  if (target.isEnemy && target.scene && !opts.noStop) hitstop(target.scene, r.crit ? 0.06 : 0.035);
  return r;
}

/** 当前房间里所有能被打的目标 */
export function hittables(ctx) {
  const out = [];
  for (const e of ctx.enemies) if (e.hittable) out.push(e);
  for (const b of ctx.breakables) if (b.hittable) out.push(b);
  return out;
}

const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return Math.abs(d);
};

/**
 * 扇形近战判定（测试机 melee 的写法）：目标边缘进入 reach，且在扇形角度内（贴身的不看角度）。
 * @param {object} ctx 房间上下文
 * @param {number} ox 原点 x（玩家中心）
 * @param {number} oy
 * @param {number} angle 朝向（弧度）
 * @param {number} reachPx 挥砍距离 + 玩家半径（像素）
 * @param {number} arcDeg 扇形角度（度）
 * @param {number} selfRadius 玩家半径（像素），贴身判定用
 * @param {(target: object, angleToTarget: number) => void} onHit
 */
export function meleeArc(ctx, ox, oy, angle, reachPx, arcDeg, selfRadius, onHit) {
  const half = (arcDeg * Math.PI) / 360;
  for (const t of hittables(ctx)) {
    const dx = t.x - ox, dy = t.y - oy, dist = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    if (dist - t.radius <= reachPx && (dist < t.radius + selfRadius || angDiff(a, angle) <= half)) onHit(t, a);
  }
}

/** 圆形范围判定（大锤砸地、爆炸）：目标边缘进入半径就算 */
export function inCircle(ctx, x, y, r, onHit) {
  for (const t of hittables(ctx)) {
    if (Math.hypot(t.x - x, t.y - y) - t.radius <= r) onHit(t, Math.atan2(t.y - y, t.x - x));
  }
}
