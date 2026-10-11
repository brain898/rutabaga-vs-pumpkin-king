// 法杖：左键发紫色光球，命中减速。pierce 为 true 时穿透（每个目标只打一次）。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { hitTarget } from '../core/combat.js';
import { REST_POSE } from '../entities/player.js';
import { spawnShot, hitAnim, trailEmitter, ENH_TINT } from './common.js';

class Staff {
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = 'staff';
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_staff${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
  }

  get cfg() { return CONFIG.weapons.staff; }

  update(dt, input) {
    this.cd -= dt;
    if (input.attack && this.cd <= 0) this.attack(input.aim);
  }

  attack(aim) {
    const scene = this.ctx.scene, pose = this.pose;
    this.cd = run.attackInterval('staff');
    this.chain?.stop();
    pose.aim = aim;
    // 往后一收 → 往前一戳（光球在这一刻出手）→ 收回
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: -0.35, reach: 0.75, duration: 70, ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        { off: 0, reach: 1.35, duration: 70, ease: 'Quad.In', onStart: () => { pose.frame = 1; this.fire(aim); } },
        { off: 0, duration: 50, onStart: () => { pose.frame = 1; } },
        { off: REST_POSE.off, reach: REST_POSE.reach, duration: 170, ease: 'Quad.Out', onComplete: () => { pose.aim = null; pose.frame = null; } },
      ],
    });
  }

  fire(aim) {
    const p = this.ctx.player, cfg = this.cfg, enh = this.enh, scene = this.ctx.scene;
    const x = p.x + Math.cos(aim) * (p.radius + 22), y = p.y - p.radius * 0.5 + Math.sin(aim) * (p.radius + 22);
    const s = spawnShot(this.ctx, {
      key: 'proj_orb', x, y, angle: aim, speed: cells(cfg.pspd), range: cells(cfg.range),
      length: cells(0.55), radius: 11, rotate: false,
    });
    if (enh) s.setTint(0xffd6ff);
    // 呼吸缩放，看起来在跳动
    scene.tweens.add({ targets: s, scaleX: s.scaleX * 1.12, scaleY: s.scaleY * 1.12, yoyo: true, repeat: -1, duration: 160 });
    s.on('destroy', () => scene.tweens.killTweensOf(s));
    // 飞行时留紫色小光点（强化版橙色）；打中或飞到射程尽头时炸开紫色灯火（美术 v4 的 fx_magic，没有这张图就什么都不加）
    const sparks = trailEmitter(scene, s, (tx, ty) => scene.add.circle(tx + Phaser.Math.Between(-4, 4), ty + Phaser.Math.Between(-4, 4), 3 + Math.random() * 2, enh ? ENH_TINT : 0xb86bff).setDepth(s.depth - 1),
      { interval: 0.03, life: 240, alpha: 0.7 });
    const pop = () => hitAnim(scene, 'fx_magic', s.x, s.y, cells(1.4), enh);
    s.tick = (dt) => { sparks.step(dt); if (s.baseTick(dt)) { pop(); s.destroy(); } };
    const hitSet = new Set();
    const hit = (t) => {
      if (hitSet.has(t)) return;
      hitSet.add(t);
      pop();
      hitTarget(t, cfg.dmg, { enh, angle: aim, kb: cfg.kb, slow: { pct: cfg.slow, dur: cfg.slowDur }, weapon: 'staff' });
      if (!cfg.pierce) s.destroy();
    };
    s.onHitEnemy = hit;
    s.onHitBreakable = hit;
    s.onHitSolid = () => { pop(); s.destroy(); };
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'staff', angle: aim, kind: 'shot' });
  }

  onUnequip() {
    this.chain?.stop();
    Object.assign(this.pose, REST_POSE, { aim: null, trail: false, frame: null });
  }

  destroy() {
    this.chain?.stop();
    this.ctx.scene.tweens.killTweensOf(this.pose);
  }
}

export default { id: 'staff', create: (ctx, o) => new Staff(ctx, o) };
