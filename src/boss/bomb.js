// 南瓜王的「砸南瓜」：地上先亮红圈，南瓜沿抛物线飞过去，落地后变成通红的待爆炸弹，fall 秒后爆炸。
// 不走物理分组：南瓜是从头顶扔过去的，飞行中不该被障碍物挡住，也不该碰到主角就炸；只在爆炸那一刻按红圈判定。
// 由 PumpkinKing 持有并每帧调用 update(dt)（顿帧时不调，计时和 Boss 一致）；Boss 销毁时调用 destroy()。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { telegraphCircle, burst, shake } from '../core/fx.js';
import { bossSfx } from './sfx.js';
import { playFx } from '../core/fx-anim.js';

export class PumpkinBomb {
  /**
   * @param {import('./pumpkin-king.js').PumpkinKing} boss
   * @param {number} tx 落点（像素）
   * @param {number} ty
   */
  constructor(boss, tx, ty) {
    const cfg = CONFIG.boss.bomb, d = CONFIG.display.boss;
    this.boss = boss;
    this.scene = boss.scene;
    this.tx = tx;
    this.ty = ty;
    this.t = 0;
    this.fall = cfg.fall;
    this.flight = Math.min(cfg.flight, cfg.fall * 0.8);
    this.R = cells(cfg.radius);
    this.done = false;
    this.landed = false;
    this.nextTick = 0;
    // 出手点：Boss 头顶附近；地面起点：Boss 脚下
    this.sx = boss.x;
    this.sy = boss.y - cells(d.canvas) * 0.45;
    this.gx = boss.x;
    this.gy = boss.y + boss.radius * 0.9;
    this.arcH = cells(0.8) + Math.hypot(tx - this.sx, ty - this.sy) * 0.2;

    const scene = this.scene;
    this.warn = telegraphCircle(scene, tx, ty, this.R, this.fall);
    // 地上一个跟着南瓜走的小影子，玩家能看出它往哪落
    this.shadow = scene.add.ellipse(this.gx, this.gy, cells(0.6), cells(0.2), 0x000000, 0.35).setDepth(DEPTH.shadow);
    this.img = scene.add.image(this.sx, this.sy, tex(scene, 'proj_bomb')).setDepth(DEPTH.hud - 20);
    this.flyScale = cells(d.bomb) / (imageInfo('proj_bomb')?.h || this.img.height);
    this.armedKey = tex(scene, 'boss_bomb_armed', 'proj_bomb');
    this.armedScale = cells(d.bombArmed) / (imageInfo(this.armedKey)?.h || 128);
    this.img.setScale(this.flyScale);
    this.spin = (tx < this.sx ? -1 : 1) * 9;
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    if (!this.landed) {
      const k = Math.min(1, this.t / this.flight);
      const gx = Phaser.Math.Linear(this.gx, this.tx, k), gy = Phaser.Math.Linear(this.gy, this.ty, k);
      const y = Phaser.Math.Linear(this.sy, this.ty, k) - this.arcH * 4 * k * (1 - k);
      this.img.setPosition(gx, y).setRotation(this.img.rotation + this.spin * dt);
      this.shadow.setPosition(gx, gy).setScale(0.6 + 0.4 * k);
      if (k >= 1) this.land();
    } else {
      const left = this.fall - this.t;
      // 越接近爆炸跳得越快，最后 0.4 秒闪白
      const freq = left < 0.8 ? 14 : 7;
      const pulse = 1 + 0.08 * Math.sin(this.t * freq);
      this.img.setScale(this.armedScale * pulse, this.armedScale / pulse);
      if (left < 0.4 && Math.floor(this.t * 16) % 2 === 0) this.img.setTintFill(0xffffff);
      else this.img.clearTint();
      if (this.t >= this.nextTick) {
        bossSfx.bombTick(left < 0.8);
        this.nextTick = this.t + (left < 0.8 ? 0.2 : 0.45);
      }
    }
    if (this.t >= this.fall) this.explode();
  }

  land() {
    this.landed = true;
    this.nextTick = this.t;
    this.img.setTexture(this.armedKey).setRotation(0).setOrigin(0.5, 0.85).setPosition(this.tx, this.ty);
    // 画在站在落点上的主角前面，玩家站着不动时也一眼看到脚下有炸弹
    this.img.setDepth(this.ty + cells(1));
    this.img.setScale(this.armedScale * 1.25, this.armedScale * 0.75);
    this.shadow.setPosition(this.tx, this.ty).setScale(1.2);
    burst(this.scene, this.tx, this.ty, 0x8a6a4a, 5);
  }

  explode() {
    const scene = this.scene, x = this.tx, y = this.ty, R = this.R;
    // 判定：主角身体边缘进入红圈就算
    const p = this.boss.player;
    if (p && !p.dead && Math.hypot(p.x - x, p.y - y) - p.radius <= R) p.hurt(this.boss.dmg(CONFIG.boss.bomb.dmg), x, y);
    const anim = playFx(scene, 'fx_explosion', x, y - R * 0.25, R * 2.5);
    burst(scene, x, y, 0xff5a1f, anim ? 8 : 16);
    if (!anim) burst(scene, x, y - 10, 0xffd36b, 10);
    const flash = scene.add.circle(x, y, R, 0xffb040, anim ? 0.3 : 0.55).setDepth(DEPTH.hud - 25);
    scene.tweens.add({ targets: flash, alpha: 0, scale: 1.15, duration: 260, onComplete: () => flash.destroy() });
    const ring = scene.add.circle(x, y, R * 0.3).setStrokeStyle(5, 0xffe08a).setDepth(DEPTH.hud - 25);
    scene.tweens.add({ targets: ring, radius: R * 1.05, alpha: 0, duration: 320, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    shake(scene, 0.35, 200);
    bossSfx.boom(false);
    this.destroy();
  }

  destroy() {
    if (this.done) return;
    this.done = true;
    this.warn.destroy();
    this.img.destroy();
    this.shadow.destroy();
  }
}
