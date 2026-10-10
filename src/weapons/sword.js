// 长剑：扇形挥砍。数值见 config/weapons.js（v2 第二节）。
// 这也是武器模块的参考写法：子 agent A 写别的武器时照这个结构。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { meleeArc, hitTarget } from '../core/combat.js';
import { tex } from '../core/assets.js';

class Sword {
  /** @param {object} ctx 房间上下文  @param {{ enh: boolean, slot: number, id: string }} o */
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = o.id;          // 回退时 id 可能是别的武器（还没实现的武器用长剑行为代替）
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_${o.id}${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.swing = 0;
  }

  get cfg() { return CONFIG.weapons.sword; }

  update(dt, input) {
    this.cd -= dt;
    if (input.attack && this.cd <= 0) this.attack(input.aim);
  }

  attack(aim) {
    const p = this.ctx.player, cfg = this.cfg, scene = this.ctx.scene;
    this.cd = run.attackInterval('sword');
    const reach = cells(cfg.range) + p.radius;
    meleeArc(this.ctx, p.x, p.y, aim, reach, cfg.arc, p.radius, (t, a) => {
      hitTarget(t, cfg.dmg, { enh: this.enh, angle: a, kb: cfg.kb, weapon: 'sword' });
    });

    // 挥砍弧光：白色月牙图，凸面朝外
    const arc = scene.add.image(p.x + Math.cos(aim) * reach * 0.55, p.y + Math.sin(aim) * reach * 0.55, tex(scene, 'fx_slash'));
    arc.setRotation(aim).setDepth(p.y + 50).setAlpha(0.9);
    arc.setScale((reach * 0.9) / arc.height);
    scene.tweens.add({ targets: arc, alpha: 0, duration: 160, onComplete: () => arc.destroy() });

    // 手上的剑从一侧挥到另一侧
    const half = (cfg.arc * Math.PI) / 360;
    this.swing = -half;
    scene.tweens.add({ targets: this, swing: half, duration: 110, ease: 'Cubic.Out', onComplete: () => { this.swing = 0; } });
    p.view.squash(1.08, 0.94, 120);
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'sword', angle: aim, kind: 'melee' });
  }

  destroy() { this.ctx.scene.tweens.killTweensOf(this); }
}

export default {
  id: 'sword',
  create: (ctx, o) => new Sword(ctx, o),
};
