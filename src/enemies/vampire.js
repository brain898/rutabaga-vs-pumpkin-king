// 吸血鬼：追玩家，贴身撕咬（数值和行为照搬测试机 updMon 的 vamp 段，v2 第三节）。
// 撕咬 0.25 秒前摇，结束时还在范围内（+容差）才咬中；前摇期间一圈红色预警；咬中时玩家身上出现牙齿啃咬的效果。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { sfx } from '../core/sfx.js';
import { DEPTH } from '../core/actor-view.js';
import { steer, deathBurst } from './common.js';

export class Vampire extends Enemy {
  // type：沿用这套行为的别的怪（蜡烛蛾 moth）传自己的 id，数值和图按 id 取
  constructor(scene, x, y, opts, type = 'vamp') {
    const cfg = CONFIG.monsters[type], d = CONFIG.display.monsters[type];
    super(scene, x, y, { ...opts, type, hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 0.3 + Math.random() * 0.4; // 出生后不要同一帧一起咬
    this.ring = null;
  }

  get cfg() { return CONFIG.monsters[this.type]; }

  think(dt) {
    const c = this.cfg, p = this.player;
    this.cd -= dt * this.cdRate;
    const dist = this.distToPlayer(), touch = this.radius + p.radius, reach = touch + cells(c.reach);
    if (this.state === 'bite') {
      this.stop();
      this.t -= dt;
      this.drawRing();
      if (this.t <= 0) {
        this.clearRing();
        if (dist <= reach + cells(c.biteTol) && this.hurtPlayer(c.dmg) && !this.champion) this.fangs(); // 首领 Wax Miller 是抡磨盘，不画咬痕
        this.state = 'walk';
        this.cd = c.cd;
      }
    } else {
      this.state = 'walk';
      if (dist > touch + 4) steer(this, this.angleToPlayer(), c.spd, dt);
      else { this.stop(); this.faceX = Math.cos(this.angleToPlayer()); }
      if (dist <= reach && this.cd <= 0) {
        this.state = 'bite';
        sfx.vampHiss(this.x);
        this.t = c.biteTime;
        this.stop();
        this.faceX = Math.cos(this.angleToPlayer());
        this.view.squash(1.12, 0.88, c.biteTime * 1000); // 张嘴前蹲一下
        // 出招帧：蹲下蓄力 → 扑出去 → 咬合 → 收势，扑出那一帧正好在咬中判定时结束
        this.playPose([[0, c.biteTime * 0.55], [1, c.biteTime * 0.45], [2, 0.12], [3, 0.14]]);
      }
    }
  }

  /** 撕咬预警：一圈红色，从身体边缘往外扩（测试机 drawMon） */
  drawRing() {
    if (!this.ring) this.ring = this.scene.add.graphics().setDepth(DEPTH.obstacleLow + 1);
    const k = 1 - Math.max(0, this.t) / this.cfg.biteTime;
    this.ring.clear();
    this.ring.fillStyle(0xe8586a, 0.12 + 0.18 * k).fillCircle(this.x, this.y, this.radius + 8 + k * 14);
    this.ring.lineStyle(3, 0xe8586a, 0.6 + 0.4 * k).strokeCircle(this.x, this.y, this.radius + 6 + k * 18);
  }

  clearRing() { if (this.ring) { this.ring.destroy(); this.ring = null; } }

  /** 咬中：玩家身上闪一下牙齿（上下两排白色尖牙合拢，再淡出） */
  fangs() {
    const sc = this.scene, p = this.player;
    const g = sc.add.graphics().setDepth(p.y + p.radius + 5);
    const draw = (k) => { // k 0 → 1：上下牙从张开到合拢
      g.clear();
      const gap = (1 - k) * 16 + 2, w = 8;
      g.fillStyle(0xfff6ea, 1).lineStyle(2, 0x3a1020, 1);
      for (let i = -2; i <= 2; i++) {
        const x = p.x + i * (w + 2);
        g.fillTriangle(x - w / 2, p.y - gap - 12, x + w / 2, p.y - gap - 12, x, p.y - gap + 6);
        g.strokeTriangle(x - w / 2, p.y - gap - 12, x + w / 2, p.y - gap - 12, x, p.y - gap + 6);
        g.fillTriangle(x - w / 2, p.y + gap + 12, x + w / 2, p.y + gap + 12, x, p.y + gap - 6);
        g.strokeTriangle(x - w / 2, p.y + gap + 12, x + w / 2, p.y + gap + 12, x, p.y + gap - 6);
      }
    };
    const st = { k: 0 };
    draw(0);
    sc.tweens.add({ targets: st, k: 1, duration: 110, ease: 'Quad.In', onUpdate: () => draw(st.k) });
    sc.tweens.add({ targets: g, alpha: 0, delay: 200, duration: 220, onComplete: () => g.destroy() });
  }

  onKnockback() {
    if (this.state === 'bite') { this.clearRing(); this.clearPose(); this.state = 'walk'; this.cd = Math.max(this.cd, 0.3); }
  }

  die(o) { deathBurst(this); super.die(o); }
  onDestroy() { this.clearRing(); }
}

export default {
  id: 'vamp',
  create: (scene, x, y, opts) => new Vampire(scene, x, y, opts),
};
