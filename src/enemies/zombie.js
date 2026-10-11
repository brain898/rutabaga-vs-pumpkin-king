// 僵尸：追玩家，进入 4 格后原地预警 0.6 秒，再直线冲撞（数值和行为照搬测试机，v2 第三节）。
// 这也是怪物模块的参考写法：子 agent B 写别的怪时照这个结构。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { telegraphLine } from '../core/fx.js';
import { deathBurst } from './common.js';

export class Zombie extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.monsters.zomb, d = CONFIG.display.monsters.zomb;
    super(scene, x, y, { ...opts, type: 'zomb', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 0.6 + Math.random() * 0.6; // 出生后先缓一下再冲（测试机同值）
    this.dir = 0;
    this.hitDone = false;
    this.warn = null;
  }

  get cfg() { return CONFIG.monsters.zomb; }

  think(dt) {
    const c = this.cfg, p = this.player;
    this.cd -= dt;
    const dist = this.distToPlayer(), touch = this.radius + p.radius;
    if (this.state === 'idle' || this.state === 'walk') {
      this.state = 'walk';
      if (dist > touch + 2) this.moveToward(p.x, p.y, c.spd);
      else this.stop();
      if (dist < cells(c.trigger) && this.cd <= 0) this.startTele();
    } else if (this.state === 'tele') {
      this.t -= dt;
      this.stop();
      if (this.t <= 0) {
        this.clearWarn();
        this.state = 'dash';
        this.t = c.dashDur;
        this.solidToPlayer = false; // 冲刺时穿过玩家，不被推开
        this.view.squash(1.3, 0.78, 160); // 冲出去时拉长一下
      }
    } else if (this.state === 'dash') {
      this.moveAngle(this.dir, c.dash);
      if (!this.hitDone && dist < touch + 2) { this.hurtPlayer(c.dmg); this.hitDone = true; }
      this.t -= dt;
      const b = this.body.body.blocked;
      if (this.t <= 0 || b.left || b.right || b.up || b.down) this.endDash();
    }
  }

  startTele() {
    const c = this.cfg;
    this.state = 'tele';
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
    this.state = 'walk';
    this.cd = this.cfg.cd;
    this.solidToPlayer = true;
    this.stop();
  }

  onKnockback() {
    // 测试机：冲刺中被击退就打断，进入冷却
    if (this.state === 'dash') this.endDash();
  }

  die(o) { deathBurst(this); super.die(o); }

  clearWarn() {
    if (this.warn) { this.warn.destroy(); this.warn = null; }
    this.view.setBaseTint(null);
    this.view.jitter = 0;
  }

  onDestroy() { this.clearWarn(); }
}

export default {
  id: 'zomb',
  create: (scene, x, y, opts) => new Zombie(scene, x, y, opts),
};
