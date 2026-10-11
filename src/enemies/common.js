// 小怪共用的小工具：绕障碍物、敌方弹道、死亡碎块颜色。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { burst } from '../core/fx.js';
import { tex } from '../core/assets.js';

/**
 * 带「卡住就沿切线滑一下」的移动：朝 angle 走 speed（格/秒）。
 * 检测方法：这一帧实际位移不到上一帧预期的 25%，累计 0.2 秒就认为卡住了，之后 0.6 秒偏转约 70° 绕开（每次卡住随机换方向）。
 * 只在真的在走路时调用；站桩、前摇、撕咬时直接 e.stop()。
 */
export function steer(e, angle, speed, dt) {
  const now = e.scene.time.now;
  const st = (e._steer ||= { x: e.x, y: e.y, exp: 0, acc: 0, slide: 0, sign: 1, at: now });
  if (now - st.at > 120) { st.acc = 0; st.exp = 0; } // 中间停过（前摇、击退），重新计
  const moved = Math.hypot(e.x - st.x, e.y - st.y);
  st.x = e.x; st.y = e.y; st.at = now;
  if (st.exp > 0.5 && moved < st.exp * 0.25) st.acc += dt; else st.acc = Math.max(0, st.acc - dt);
  if (st.acc > 0.2 && st.slide <= 0) { st.slide = 0.6; st.sign = Math.random() < 0.5 ? 1 : -1; st.acc = 0; }
  let a = angle;
  if (st.slide > 0) { st.slide -= dt; a += st.sign * 1.2; }
  e.moveAngle(a, speed);
  st.exp = cells(speed) * e.slowFactor * dt;
}

/** 敌方弹道：放进 enemyShots，返回 Arcade 图片。shot = { texture, w 或 h（显示尺寸，格）, r（碰撞半径，格） } */
export function makeShot(e, x, y, shot) {
  const scene = e.scene, key = tex(scene, shot.texture);
  const s = e.ctx.groups.enemyShots.create(x, y, key);
  const f = s.frame;
  const sc = shot.w ? cells(shot.w) / f.width : cells(shot.h) / f.height;
  s.setScale(sc);
  const r = cells(shot.r) / sc; // 圆形碰撞体的半径按贴图像素给，会随缩放变
  s.body.setCircle(r, f.width / 2 - r, f.height / 2 - r);
  return s;
}

/** 弹道是否飞出了可活动范围 */
export function outOfRoom(e, s, margin = 8) {
  const b = e.ctx.room.bounds;
  return s.x < b.left - margin || s.x > b.right + margin || s.y < b.top - margin || s.y > b.bottom + margin;
}

/** 死亡碎块：这种怪自己的颜色（吸血鬼黑红、僵尸绿、女巫紫、骷髅骨白），叠在基类的碎块上 */
export function deathBurst(e) {
  if (!e.alive) return;
  burst(e.scene, e.x, e.y, CONFIG.display.monsters[e.type].burst, 10);
}

export const angleBetween = Phaser.Math.Angle.Between;
