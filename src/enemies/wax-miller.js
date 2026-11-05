// 蜡磨坊主（第三关 The Candle Mill 的守门首领，只作 champion 用）：慢慢逼近，进入 trigger 格后原地举起磨盘蓄力，
// 脚下亮红圈（半径 slamRadius 格）；蓄力结束砸地，圈内的主角挨一下，冲击波 + 震屏，四周溅出 pools 摊减速蜡池
// （和蜡滴的蜡池同一套，见 core/affixes.js 的 ctx.dropWax）；砸完原地收势 recover 秒，是玩家反打的窗口。
// 出招帧（waxmiller_attack）：0 举起磨盘、1 抡下、2 砸地、3 背回磨盘。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { telegraphCircle, shake, hitstop, burst } from '../core/fx.js';
import { playFx } from '../core/fx-anim.js';
import { DEPTH } from '../core/actor-view.js';
import { bossSfx } from '../boss/sfx.js';
import { deathBurst } from './common.js';

export class WaxMiller extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.monsters.miller, d = CONFIG.display.monsters.miller;
    super(scene, x, y, { ...opts, type: 'miller', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 1.2; // 登场后先走两步再砸
    this.warn = null;
  }

  get cfg() { return CONFIG.monsters.miller; }

  think(dt) {
    const c = this.cfg, p = this.player;
    this.cd -= dt * this.cdRate;
    const dist = this.distToPlayer(), touch = this.radius + p.radius;
    if (this.state === 'slam') {
      this.stop();
      this.t += dt;
      const swing = c.windup - 0.12; // 最后 0.12 秒是抡下那一帧
      if (!this.hit) {
        this.holdPose(this.t < swing ? 0 : 1);
        this.view.jitter = this.t < swing ? 1 + 2 * (this.t / swing) : 0;
        if (this.t >= c.windup) this.impact();
      } else if (this.t >= c.windup + c.recover) {
        this.clearPose();
        this.state = 'walk';
        this.cd = c.cd;
      } else this.holdPose(this.t < c.windup + 0.3 ? 2 : 3);
      return;
    }
    this.state = 'walk';
    if (dist > touch + cells(0.3)) this.moveToward(p.x, p.y, c.spd);
    else { this.stop(); this.faceX = Math.cos(this.angleToPlayer()); }
    if (dist < cells(c.trigger) && this.cd <= 0) this.startSlam();
  }

  startSlam() {
    const c = this.cfg;
    this.state = 'slam';
    this.t = 0;
    this.hit = false;
    this.stop();
    this.faceX = Math.cos(this.angleToPlayer());
    this.slamX = this.x;
    this.slamY = this.y;
    this.warn = telegraphCircle(this.scene, this.x, this.y, cells(c.slamRadius), c.windup);
    this.view.setBaseTint(0xffc49a);
    bossSfx.stompWindup(c.windup);
  }

  impact() {
    const c = this.cfg, scene = this.scene, p = this.player, R = cells(c.slamRadius), x = this.slamX, y = this.slamY;
    this.hit = true;
    this.clearWarn();
    this.view.squash(1.08, 0.92, 260);
    if (!p.dead && Math.hypot(p.x - x, p.y - y) - p.radius <= R) p.hurt(this.dmg(c.dmg), x, y);
    shake(scene, 0.6, 320);
    hitstop(scene, 0.05);
    // 冲击波图的圆环约占格子 80%，按这个比例让圆环最大宽度等于伤害直径（同南瓜王践踏）
    if (!playFx(scene, 'fx_shockwave', x, y, (R * 2) / 0.8, { depth: DEPTH.obstacleLow + 2 })) {
      const ring = scene.add.circle(x, y, R * 0.4).setStrokeStyle(6, 0xffe08a).setDepth(DEPTH.obstacleLow + 2);
      scene.tweens.add({ targets: ring, radius: R, alpha: 0, duration: 340, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    }
    burst(scene, x, y + this.radius * 0.6, 0xffe08a, 14);
    // 溅出的蜡池：均匀分在圈内一圈，起始角度随机
    const a0 = Math.random() * Math.PI * 2;
    for (let i = 0; i < c.pools; i++) {
      const a = a0 + (i / c.pools) * Math.PI * 2, d = R * (0.55 + Math.random() * 0.3);
      this.ctx.dropWax?.(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, CONFIG.monsters.drip.pool);
    }
    bossSfx.boom(true);
  }

  clearWarn() {
    if (this.warn) { this.warn.destroy(); this.warn = null; }
    this.view.setBaseTint(this.tintWhenNormal ?? null);
    this.view.jitter = 0;
  }

  die(o) { deathBurst(this); super.die(o); }
  onDestroy() { this.clearWarn(); }
}

export default {
  id: 'miller',
  create: (scene, x, y, opts) => new WaxMiller(scene, x, y, opts),
};
