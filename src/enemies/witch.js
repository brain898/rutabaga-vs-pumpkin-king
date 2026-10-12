// 女巫：和玩家保持约 5 格，绕着走，隔一会儿扔一个毒绿色小南瓜（测试机 updMon 的 witch 段，v2 第三节）。
// 小南瓜：直线飞，最远 14 格，碰到玩家扣血，碰到障碍物消失（RoomScene 对 enemyShots 的默认处理）。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { sfx } from '../core/sfx.js';
import { steer, makeShot, outOfRoom, deathBurst } from './common.js';

export class Witch extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.monsters.witch, d = CONFIG.display.monsters.witch;
    super(scene, x, y, { ...opts, type: 'witch', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 0.6 + Math.random() * 0.8; // 出生后先缓一下再扔
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.cast = 0;
  }

  get cfg() { return CONFIG.monsters.witch; }

  think(dt) {
    const c = this.cfg;
    this.cd -= dt * this.cdRate;
    const dist = this.distToPlayer(), a = this.angleToPlayer(), keep = cells(c.keep), band = cells(c.band);
    if (this.cast > 0) { // 施法小动作：绿光 + 挤压，不停步
      this.cast -= dt;
      if (this.cast <= 0) this.view.setBaseTint(this.slowT > 0 ? 0x9a8cff : this.tintWhenNormal ?? null);
    }
    if (dist > keep + band) steer(this, a, c.spd, dt);
    else if (dist < keep - band) steer(this, a + Math.PI, c.spd, dt);
    else {
      steer(this, a + (Math.PI / 2) * this.side, c.spd * 0.6, dt);
      if (Math.random() < dt * 0.4) this.side *= -1;
    }
    // 出招帧：快要扔的时候先举起小南瓜、再仰头蓄力（给玩家一个提示），扔出后播出手和收势
    const inRange = dist < cells(c.castRange);
    if (!this.posing) {
      if (inRange && this.cd < 0.4) this.holdPose(this.cd < 0.18 ? 1 : 0);
      else if (this.view.attackFrame != null) this.clearPose();
    }
    if (this.cd <= 0 && inRange) this.throwHex(a);
  }

  throwHex(a) {
    const c = this.cfg, shot = CONFIG.display.monsters.witch.shot;
    this.cd = c.cd;
    this.cast = c.castTime;
    this.faceX = Math.cos(a);
    this.view.squash(1.22, 0.8, 200);
    this.view.setBaseTint(0xb6ff7a);
    this.playPose([[2, 0.16], [3, 0.22]]);
    sfx.witchCast(this.x);
    const s = makeShot(this, this.x + Math.cos(a) * this.radius, this.y + Math.sin(a) * this.radius, shot);
    const sp = cells(c.pspd) * this.projSpd, dmg = this.dmg(c.dmg), range = cells(c.range);
    s.body.setVelocity(Math.cos(a) * sp, Math.sin(a) * sp);
    let flown = 0, spin = Math.random() * 6;
    s.tick = (dt) => {
      flown += sp * dt;
      spin += dt * 9;
      s.setRotation(Math.sin(spin) * 0.35); // 左右晃，看起来像在翻滚
      s.setDepth(s.y + 20);
      if (flown >= range || outOfRoom(this, s)) s.destroy();
    };
    s.onHitPlayer = (player) => { player.hurt(dmg, s.x, s.y); s.destroy(); };
    // 碰到障碍物 / 可破坏物：不挂 onHitSolid，RoomScene 默认 destroy
  }

  onKnockback() { if (this.cast > 0) { this.cast = 0; this.view.setBaseTint(this.slowT > 0 ? 0x9a8cff : this.tintWhenNormal ?? null); } }

  die(o) { deathBurst(this); super.die(o); }
}

export default {
  id: 'witch',
  create: (scene, x, y, opts) => new Witch(scene, x, y, opts),
};
