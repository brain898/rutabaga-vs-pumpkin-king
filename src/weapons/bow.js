// 弓箭：左键按住连射，每次以瞄准方向为中心发射扇形箭。每支独立命中、销毁，被障碍物挡住；一次攻击只播一次音效。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { hitTarget } from '../core/combat.js';
import { REST_POSE } from '../entities/player.js';
import { spawnShot, hitAnim, trailEmitter, ENH_TINT } from './common.js';

class Bow {
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = 'bow';
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_bow${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
  }

  get cfg() { return CONFIG.weapons.bow; }

  update(dt, input) {
    this.cd -= dt;
    if (input.attack && this.cd <= 0) this.attack(input.aim);
  }

  attack(aim) {
    const scene = this.ctx.scene, pose = this.pose, p = this.ctx.player;
    this.cd = run.attackInterval('bow');
    this.chain?.stop();
    pose.aim = aim;
    // 拉弓（往后收）→ 松手（弹出，箭在这一刻离弦）→ 停 → 收回
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: 0, reach: 0.6, duration: 90, ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        { off: 0, reach: 1.25, duration: 60, ease: 'Back.Out', onStart: () => { pose.frame = 1; this.fire(aim); } },
        { off: 0, duration: 60, onStart: () => { pose.frame = 1; } },
        { off: REST_POSE.off, reach: REST_POSE.reach, duration: 160, ease: 'Quad.Out', onComplete: () => { pose.aim = null; pose.frame = null; } },
      ],
    });
    p.view.nudge(-Math.cos(aim) * 3, -Math.sin(aim) * 2, 120);
  }

  fire(aim) {
    const p = this.ctx.player, cfg = this.cfg, enh = this.enh, scene = this.ctx.scene;
    const x = p.x + Math.cos(aim) * (p.radius + 8), y = p.y - p.radius * 0.5 + Math.sin(aim) * (p.radius + 8);
    const count = Math.max(1, Math.floor(cfg.count ?? 1)), spread = (cfg.spread ?? 0) * Math.PI / 180;
    for (let i = 0; i < count; i++) {
      const angle = aim + (i - (count - 1) / 2) * spread;
      const s = spawnShot(this.ctx, {
        key: 'proj_arrow', x, y, angle, speed: cells(cfg.pspd), range: cells(cfg.range),
        length: cells(0.95), radius: 8,
      });
      if (enh) s.setTint(0xffe9a0);
      // 飞行时拖一条短的淡色轨迹（强化版橙色）；命中时炸开叶片和木屑（美术 v4 的 fx_arrow_hit，没有这张图就什么都不加）
      const streak = trailEmitter(scene, s, (tx, ty) => scene.add.rectangle(tx, ty, 30, 3, enh ? ENH_TINT : 0xdff3d0).setRotation(angle).setDepth(s.depth - 1),
        { interval: 0.02, life: 150, alpha: 0.5 });
      s.tick = (dt) => { streak.step(dt); if (s.baseTick(dt)) s.destroy(); };
      const splash = () => hitAnim(scene, 'fx_arrow_hit', s.x, s.y, cells(1.0), enh, { rot: Math.random() * Math.PI });
      const hit = (t) => { hitTarget(t, cfg.dmg, { enh, angle, kb: cfg.kb, weapon: 'bow' }); splash(); s.destroy(); };
      s.onHitEnemy = hit;
      s.onHitBreakable = hit;
      s.onHitSolid = () => { splash(); s.destroy(); };
    }
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'bow', angle: aim, kind: 'shot' });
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

export default { id: 'bow', create: (ctx, o) => new Bow(ctx, o) };
