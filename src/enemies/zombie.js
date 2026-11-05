// 僵尸：追玩家，进入 4 格后原地预警 0.6 秒，再直线冲撞（数值和行为照搬测试机，v2 第三节）。
// 这也是怪物模块的参考写法：子 agent B 写别的怪时照这个结构。
// 改版 v3：冲撞撞上石头、石墙、栅栏会眩晕 wallStun 秒，眩晕时受到的伤害 ×stunDmgMul；冲撞路上碰到炸药南瓜会把它点燃。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { telegraphLine, shake } from '../core/fx.js';
import { DEPTH } from '../core/actor-view.js';
import { sfx } from '../core/sfx.js';
import { deathBurst } from './common.js';

export class Zombie extends Enemy {
  // type：沿用这套行为的别的怪（蜡滴 drip）传自己的 id，数值和图按 id 取
  constructor(scene, x, y, opts, type = 'zomb') {
    const cfg = CONFIG.monsters[type], d = CONFIG.display.monsters[type];
    super(scene, x, y, { ...opts, type, hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 0.6 + Math.random() * 0.6; // 出生后先缓一下再冲（测试机同值）
    this.dir = 0;
    this.hitDone = false;
    this.warn = null;
  }

  get cfg() { return CONFIG.monsters[this.type]; }

  think(dt) {
    const c = this.cfg, p = this.player;
    this.cd -= dt * this.cdRate;
    const dist = this.distToPlayer(), touch = this.radius + p.radius;
    if (this.state === 'stun') {
      this.stop();
      this.t -= dt;
      this.drawStars();
      this.holdPose(3); // 撞晕坐地
      if (this.t <= 0) { this.endStun(); this.clearPose(); }
      return;
    }
    if (this.state === 'idle' || this.state === 'walk') {
      this.state = 'walk';
      if (dist > touch + 2) this.moveToward(p.x, p.y, c.spd);
      else this.stop();
      if (dist < cells(c.trigger) && this.cd <= 0) this.startTele();
    } else if (this.state === 'tele') {
      this.t -= dt;
      this.stop();
      this.holdPose(0); // 后仰刨地
      if (this.t <= 0) {
        this.clearWarn();
        this.state = 'dash';
        sfx.lunge(this.x);
        this.t = c.dashDur;
        this.solidToPlayer = false; // 冲刺时穿过玩家，不被推开
        this.view.squash(1.3, 0.78, 160); // 冲出去时拉长一下
      }
    } else if (this.state === 'dash') {
      this.moveAngle(this.dir, c.dash, this.clockBuff?.dash ?? 1); // 冲刺独立倍率，减速仍生效
      this.holdPose(this.t > c.dashDur - 0.12 ? 1 : 2); // 冲出去 → 全速冲刺
      if (!this.hitDone && dist < touch + 2) { this.hurtPlayer(c.dmg); this.hitDone = true; }
      this.t -= dt;
      // 冲撞路上碰到炸药南瓜：点燃它
      for (const br of this.ctx.breakables) {
        if (br.hittable && br.def.kind === 'bomb' && Math.hypot(br.x - this.x, br.y - this.y) < this.radius + br.radius + 6) br.takeHit(1, { angle: this.dir });
      }
      const b = this.body.body.blocked, t = this.body.body.touching;
      // 撞到世界边界（栅栏）或障碍物才算撞墙；撞到别的怪不算
      const hitWall = b.left || b.right || b.up || b.down || ((t.left || t.right || t.up || t.down) && this.nearSolid());
      if (hitWall && this.t < c.dashDur - 0.05) this.startStun();
      else if (this.t <= 0) this.endDash();
    }
  }

  startTele() {
    const c = this.cfg;
    this.state = 'tele';
    sfx.groan(this.x);
    this.t = c.tele;
    this.dir = this.angleToPlayer();
    this.hitDone = false;
    this.faceX = Math.cos(this.dir);
    this.view.setBaseTint(0xff9a9a); // 蓄力泛红 + 抖动
    this.view.jitter = 2;
    const len = cells(c.dash * c.dashDur);
    this.warn = telegraphLine(this.scene, this.x, this.y, this.x + Math.cos(this.dir) * len, this.y + Math.sin(this.dir) * len, this.radius * 1.6, c.tele);
  }

  endDash() {
    this.clearPose();
    this.state = 'walk';
    this.cd = this.cfg.cd;
    this.solidToPlayer = true;
    this.stop();
  }

  onKnockback() {
    // 测试机：冲刺中被击退就打断，进入冷却
    if (this.state === 'dash') this.endDash();
  }

  /** 身边有没有障碍物（打不碎的和打得碎的碰撞块） */
  nearSolid() {
    const g = this.ctx.groups, r = this.radius + 6;
    return [...g.solids.getChildren(), ...g.breakables.getChildren()].some((z) => {
      const dx = Math.max(0, Math.abs(this.x - z.x) - z.width / 2), dy = Math.max(0, Math.abs(this.y - z.y) - z.height / 2);
      return Math.hypot(dx, dy) < r;
    });
  }

  /** 撞墙眩晕：头上转星星，受到的伤害变高 */
  startStun() {
    const c = this.cfg;
    this.endDash();
    this.state = 'stun';
    this.t = c.wallStun;
    this.damageTakenMult = c.stunDmgMul;
    this.knockbackable = false;
    this.view.squash(0.7, 1.25, 260);
    this.view.setBaseTint(0xfff2a0);
    shake(this.scene, 0.2, 120);
    sfx.stun();
  }

  endStun() {
    this.state = 'walk';
    this.damageTakenMult = 1;
    this.knockbackable = true;
    this.cd = Math.max(this.cd, 0.8);
    this.view.setBaseTint(this.tintWhenNormal ?? null);
    if (this.stars) { this.stars.destroy(); this.stars = null; }
  }

  drawStars() {
    if (!this.stars) this.stars = this.scene.add.graphics();
    const g = this.stars, top = this.view.sprite.getTopCenter().y + 6, now = this.scene.time.now / 1000;
    g.clear().setDepth(DEPTH.hud - 4);
    for (let i = 0; i < 3; i++) {
      const a = now * 6 + (i * Math.PI * 2) / 3, x = this.x + Math.cos(a) * 18, y = top + Math.sin(a) * 6;
      g.fillStyle(0xffe066, 1).fillCircle(x, y, 4.5).lineStyle(2, 0x1a1020, 1).strokeCircle(x, y, 4.5);
    }
  }

  die(o) { deathBurst(this); super.die(o); }

  clearWarn() {
    if (this.warn) { this.warn.destroy(); this.warn = null; }
    this.view.setBaseTint(this.tintWhenNormal ?? null);
    this.view.jitter = 0;
  }

  onDestroy() { this.clearWarn(); if (this.stars) this.stars.destroy(); }
}

export default {
  id: 'zomb',
  create: (scene, x, y, opts) => new Zombie(scene, x, y, opts),
};
