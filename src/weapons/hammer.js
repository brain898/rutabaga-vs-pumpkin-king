// 大锤：左键开始前摇（期间移速降低、朝向锁定、大锤举过头顶），前摇结束砸地，范围内全部命中。
// 冷却 = max(攻击间隔, 前摇)。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { inCircle, hitTarget } from '../core/combat.js';
import { shake, hitstop } from '../core/fx.js';
import { REST_POSE } from '../entities/player.js';
import { hitAnim } from './common.js';

class Hammer {
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = 'hammer';
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_hammer${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.wind = 0;        // 前摇剩余秒数，> 0 表示正在蓄力
    this.aimAt = 0;       // 前摇开始时锁定的方向
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
  }

  get cfg() { return CONFIG.weapons.hammer; }

  update(dt, input) {
    this.cd -= dt;
    if (this.wind > 0) {
      this.wind -= dt;
      if (this.wind <= 0) this.slam();
      return;
    }
    if (input.attack && this.cd <= 0) this.startWind(input.aim);
  }

  startWind(aim) {
    const cfg = this.cfg, p = this.ctx.player, scene = this.ctx.scene, pose = this.pose;
    this.wind = cfg.windup;
    this.aimAt = aim;
    this.cd = Math.max(run.attackInterval('hammer'), cfg.windup);
    p.moveMult = cfg.windMove / 100;
    p.aimLocked = true;
    this.chain?.stop();
    pose.aim = aim;
    // 高举过头：off 往上转，reach 收小；前摇快结束时微微发抖
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: -2.0, reach: 0.55, duration: Math.max(60, cfg.windup * 1000 * 0.8), ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        { off: -2.1, duration: Math.max(20, cfg.windup * 1000 * 0.2), ease: 'Sine.InOut' },
      ],
    });
  }

  /** 前摇结束：砸下 */
  slam() {
    const p = this.ctx.player, cfg = this.cfg, scene = this.ctx.scene, pose = this.pose, aim = this.aimAt;
    p.moveMult = 1;
    p.aimLocked = false;
    const cx = p.x + Math.cos(aim) * (cells(cfg.reach) + p.radius);
    const cy = p.y + Math.sin(aim) * (cells(cfg.reach) + p.radius);
    const r = cells(cfg.radius);

    this.chain?.stop();
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: 0.55, reach: 1.3, duration: 70, ease: 'Quad.In', onStart: () => { pose.frame = 1; pose.trail = true; } },
        { off: 0.55, duration: 160, onStart: () => { pose.frame = 2; }, onComplete: () => { pose.trail = false; } },
        { off: REST_POSE.off, reach: REST_POSE.reach, duration: 260, ease: 'Quad.Out', onStart: () => { pose.frame = 3; }, onComplete: () => { pose.aim = null; pose.frame = null; } },
      ],
    });

    let hits = 0;
    inCircle(this.ctx, cx, cy, r, (t, a) => {
      if (hitTarget(t, cfg.dmg, { enh: this.enh, angle: a, kb: cfg.kb, weapon: 'hammer' })) hits++;
    });
    if (hits) hitstop(scene, 0.09); // 大锤顿帧最长
    shake(scene, 0.45, 200);
    // 砸地落点的裂纹（美术 v4 的扁椭圆），大小盖住伤害范围，压在角色下面；没有这张图就只有下面的尘土圈
    hitAnim(scene, 'fx_crack', cx, cy, r * 2.8, this.enh, { depth: cy - 3 });
    this.dust(cx, cy, r);
    p.view.nudge(Math.cos(aim) * 8, Math.sin(aim) * 5, 200);
    p.view.squash(1.12, 0.88, 200);
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'hammer', angle: aim, kind: 'slam' });
  }

  /** 砸地的尘土圈：扩散的环 + 几团尘土 + 落点冲击 */
  dust(cx, cy, r) {
    const scene = this.ctx.scene, tint = this.enh ? 0xffe38a : 0xf3e9dc;
    const ring = scene.add.circle(cx, cy, r * 0.35, 0xffffff, 0.18).setStrokeStyle(4, tint, 0.95).setDepth(cy - 2);
    scene.tweens.add({ targets: ring, radius: r, alpha: 0, duration: 260, ease: 'Quad.Out', onComplete: () => ring.destroy() });
    const ring2 = scene.add.circle(cx, cy, r * 0.2).setStrokeStyle(2, tint, 0.7).setDepth(cy - 2);
    scene.tweens.add({ targets: ring2, radius: r * 0.8, alpha: 0, duration: 200, delay: 40, onComplete: () => ring2.destroy() });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4, d = r * (0.55 + Math.random() * 0.4);
      const puff = scene.add.circle(cx + Math.cos(a) * d * 0.3, cy + Math.sin(a) * d * 0.25, 6 + Math.random() * 6, 0xc9b79c, 0.8).setDepth(cy + 1);
      scene.tweens.add({
        targets: puff, x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.55 - 8, radius: puff.radius * 1.8, alpha: 0,
        duration: 380 + Math.random() * 160, ease: 'Cubic.Out', onComplete: () => puff.destroy(),
      });
    }
  }

  /** 前摇中被切走：取消前摇，把移速和朝向还给主角 */
  cancelWind() {
    this.wind = 0;
    const p = this.ctx.player;
    p.moveMult = 1;
    p.aimLocked = false;
  }

  onUnequip() {
    this.chain?.stop();
    if (this.wind > 0) this.cancelWind();
    Object.assign(this.pose, REST_POSE, { aim: null, trail: false, frame: null });
  }

  destroy() {
    this.chain?.stop();
    this.ctx.scene.tweens.killTweensOf(this.pose);
  }
}

export default { id: 'hammer', create: (ctx, o) => new Hammer(ctx, o) };
