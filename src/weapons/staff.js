// 法杖：左键发紫色光球，命中减速。pierce 为 true 时穿透（每个目标只打一次）。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { hitTarget } from '../core/combat.js';
import { REST_POSE } from '../entities/player.js';
import { spawnShot } from './common.js';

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
    const hitSet = new Set();
    const hit = (t) => {
      if (hitSet.has(t)) return;
      hitSet.add(t);
      hitTarget(t, cfg.dmg, { enh, angle: aim, kb: cfg.kb, slow: { pct: cfg.slow, dur: cfg.slowDur }, weapon: 'staff' });
      if (!cfg.pierce) s.destroy();
    };
    s.onHitEnemy = hit;
    s.onHitBreakable = hit;
    s.onHitSolid = () => s.destroy();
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
