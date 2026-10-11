// 通用打击感和提示特效。受击闪白、挤压拉伸在 ActorView 上；击退在 Enemy 基类上；这里是其余的。
import Phaser from 'phaser';
import { DEPTH } from './actor-view.js';
import { CONFIG, RENDER_SCALE, GAME_W, GAME_H } from '../config/index.js';

const FONT = 'Trebuchet MS, Verdana, sans-serif';

/**
 * 伤害数字：往上飘、淡出。crit = 暴击（更大、金色、先弹一下）
 * 同一个怪连续受击时，调用方把 y 往上错开，数字不会叠在一起（见 Enemy.takeHit）
 */
export function damageNumber(scene, x, y, amount, { crit = false, color } = {}) {
  const H = CONFIG.anim.hitFeel;
  const txt = scene.add.text(x + Phaser.Math.Between(-8, 8), y, String(Math.round(amount)), {
    fontFamily: FONT, fontSize: (crit ? H.critFontSize : 18) + 'px', fontStyle: 'bold',
    color: color || (crit ? '#ffd36b' : '#f3e9dc'), stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE,
  }).setOrigin(0.5).setDepth(DEPTH.hud - 1);
  if (crit) {
    // 先从小弹到 critPop 倍，再缩回 1 倍边飘边淡
    txt.setScale(H.critStart);
    scene.tweens.add({ targets: txt, scale: H.critPop, duration: H.critPopMs, ease: 'Back.Out' });
    scene.tweens.add({ targets: txt, y: y - 42, alpha: 0, scale: 1, delay: H.critPopMs, duration: 750, ease: 'Cubic.Out', onComplete: () => txt.destroy() });
  } else scene.tweens.add({ targets: txt, y: y - 42, alpha: 0, duration: 750, ease: 'Cubic.Out', onComplete: () => txt.destroy() });
  return txt;
}

/** 飘字（+1、+20 之类） */
export function floatText(scene, x, y, str, color = '#f3e9dc') {
  const txt = scene.add.text(x, y, str, {
    fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE,
  }).setOrigin(0.5).setDepth(DEPTH.hud - 1);
  scene.tweens.add({ targets: txt, y: y - 34, alpha: 0, duration: 700, ease: 'Cubic.Out', onComplete: () => txt.destroy() });
}

/** 屏幕震动。strength 0～1，0.15 ≈ 测试机里玩家受伤的震动 */
export function shake(scene, strength = 0.15, ms = 150) {
  scene.cameras.main.shake(ms, 0.02 * strength);
}

/** 顿帧：暂停所有实体更新 sec 秒（RoomScene 处理）。测试机：普通命中 0.035 秒，暴击 0.06 秒 */
export function hitstop(scene, sec) {
  scene.hitstop = Math.max(scene.hitstop || 0, sec);
}

/** 爆开的碎块（怪物死亡：南瓜块） */
export function burst(scene, x, y, color = 0xff8a1f, n = 10) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 40;
    const s = scene.add.rectangle(x, y, 6 + Math.random() * 6, 6 + Math.random() * 6, color).setDepth(y + 1);
    s.setStrokeStyle(2, 0x1a1020);
    scene.tweens.add({
      targets: s, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.6 - 10, angle: Phaser.Math.Between(-180, 180),
      alpha: 0, duration: 420 + Math.random() * 200, ease: 'Cubic.Out', onComplete: () => s.destroy(),
    });
  }
  const ring = scene.add.circle(x, y, 10).setStrokeStyle(3, color).setDepth(y + 1);
  scene.tweens.add({ targets: ring, radius: 40, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
}

/** 主角受伤：屏幕四边闪一下红色（边缘最浓，往中间渐隐），很快淡出。参数见 CONFIG.anim.hitFeel */
export function hurtFlash(scene) {
  const H = CONFIG.anim.hitFeel, w = H.hurtFlashWidth, a = H.hurtFlashAlpha, c = 0xe83c3c;
  const g = scene.add.graphics().setDepth(DEPTH.hud + 300);
  g.fillGradientStyle(c, c, c, c, a, a, 0, 0).fillRect(0, 0, GAME_W, w);                     // 上边
  g.fillGradientStyle(c, c, c, c, 0, 0, a, a).fillRect(0, GAME_H - w, GAME_W, w);            // 下边
  g.fillGradientStyle(c, c, c, c, a, 0, a, 0).fillRect(0, 0, w, GAME_H);                     // 左边
  g.fillGradientStyle(c, c, c, c, 0, a, 0, a).fillRect(GAME_W - w, 0, w, GAME_H);            // 右边
  scene.tweens.add({ targets: g, alpha: 0, duration: H.hurtFlashMs, ease: 'Quad.Out', onComplete: () => g.destroy() });
}

/** 玩家被打时，在攻击来源方向亮起淡红色弧线（v2 第三节） */
export function hurtArc(scene, x, y, srcX, srcY, radius = 40) {
  const a = Math.atan2(srcY - y, srcX - x);
  const g = scene.add.graphics().setDepth(DEPTH.hud - 2);
  g.lineStyle(6, 0xff5a5a, 0.85);
  g.beginPath();
  g.arc(x, y, radius, a - 0.7, a + 0.7);
  g.strokePath();
  scene.tweens.add({ targets: g, alpha: 0, duration: 380, onComplete: () => g.destroy() });
}

/**
 * 冲撞预警线：一条从白变红的线，duration 秒内渐变。返回对象，调用 .destroy() 提前移除。
 * @param {Phaser.Scene} scene
 */
export function telegraphLine(scene, x1, y1, x2, y2, width, duration) {
  const g = scene.add.graphics().setDepth(DEPTH.obstacleLow + 1);
  const start = scene.time.now;
  const draw = () => {
    if (!g.active) return;
    const k = Math.min(1, (scene.time.now - start) / (duration * 1000));
    const c = Phaser.Display.Color.Interpolate.ColorWithColor({ r: 255, g: 255, b: 255 }, { r: 232, g: 60, b: 60 }, 100, k * 100);
    g.clear();
    g.lineStyle(width, Phaser.Display.Color.GetColor(c.r, c.g, c.b), 0.35 + 0.35 * k);
    g.lineBetween(x1, y1, x2, y2);
  };
  draw();
  const ev = scene.time.addEvent({ delay: 30, loop: true, callback: draw });
  return { destroy: () => { ev.remove(); g.destroy(); } };
}

/** 地面红圈预警（Boss 砸南瓜、践踏）。返回对象，调用 .destroy() 移除 */
export function telegraphCircle(scene, x, y, r, duration) {
  const g = scene.add.graphics().setDepth(DEPTH.obstacleLow + 1);
  const start = scene.time.now;
  const draw = () => {
    if (!g.active) return;
    const k = Math.min(1, (scene.time.now - start) / (duration * 1000));
    g.clear();
    g.fillStyle(0xe83c3c, 0.12 + 0.2 * k).fillCircle(x, y, r);
    g.lineStyle(3, 0xe83c3c, 0.5 + 0.5 * k).strokeCircle(x, y, r);
    g.fillStyle(0xe83c3c, 0.25).fillCircle(x, y, r * k);
  };
  draw();
  const ev = scene.time.addEvent({ delay: 30, loop: true, callback: draw });
  return { destroy: () => { ev.remove(); g.destroy(); } };
}
