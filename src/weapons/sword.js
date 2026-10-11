// 长剑：扇形挥砍。数值见 config/weapons.js（v2 第二节）。
// 这也是武器模块的参考写法：子 agent A 写别的武器时照这个结构。
// 挥砍动画：蓄力（往后收）→ 挥出（判定在这一刻）→ 停顿 → 收回。动画只 tween this.pose，主角负责把武器画在对应位置。
// 改版 v3：按住连砍是三连击，第 3 下伤害翻倍、大击退、角度更大，打完多停一会儿；挥砍会打掉范围内的敌方弹幕。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { meleeArc, hitTarget } from '../core/combat.js';
import { tex } from '../core/assets.js';
import { shake, hitstop, burst } from '../core/fx.js';
import { sfx } from '../core/sfx.js';
import { REST_POSE } from '../entities/player.js';
import { slashAnim, embers, ENH_TINT } from './common.js';

/** 挥砍各段时长（毫秒）。总长 290 毫秒，比攻速封顶时的攻击间隔 500 毫秒短 */
const T_WINDUP = 40, T_SWING = 90, T_HOLD = 50, T_RECOVER = 110;

class Sword {
  /** @param {object} ctx 房间上下文  @param {{ enh: boolean, slot: number, id: string }} o */
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = o.id;          // 回退时 id 可能是别的武器（还没实现的武器用长剑行为代替）
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_${o.id}${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    /** 手上武器的姿势（见 entities/player.js 的 REST_POSE） */
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
    /** 三连击第几下（0、1、2），readyAt = 上一下的冷却结束时刻（秒） */
    this.step = 2;
    this.readyAt = -99;
  }

  get cfg() { return CONFIG.weapons.sword; }

  update(dt, input) {
    this.cd -= dt;
    if (input.attack && this.cd <= 0) this.attack(input.aim);
  }

  attack(aim) {
    const scene = this.ctx.scene, cfg = this.cfg, now = scene.time.now / 1000;
    // 冷却结束后 comboWindow 秒内接着按就是下一段，否则从第 1 下重新开始
    this.step = now - this.readyAt <= cfg.comboWindow && this.step < 2 ? this.step + 1 : 0;
    const heavy = this.step === 2;
    const half = ((heavy ? cfg.comboArc : cfg.arc) * Math.PI) / 360;
    this.cd = run.attackInterval('sword') * (heavy ? cfg.comboRest : 1);
    this.readyAt = now + this.cd;
    this.chain?.stop();
    const pose = this.pose;
    pose.aim = aim; // 整次挥砍按出手时的方向，鼠标中途移动不影响
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        // frame：主角有攻击帧时显示第几帧（0 蓄力、1 挥出、2 挥过头、3 收势）
        { off: -(half + 0.45), reach: 0.85, duration: heavy ? T_WINDUP * 1.6 : T_WINDUP, ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        {
          off: half + 0.35, reach: 1.3, duration: T_SWING, ease: 'Quad.In',
          onStart: () => { pose.frame = 1; pose.trail = true; this.strike(aim, heavy); },
        },
        { off: half + 0.35, duration: T_HOLD, onStart: () => { pose.frame = 2; }, onComplete: () => { pose.trail = false; } },
        {
          off: REST_POSE.off, reach: REST_POSE.reach, duration: T_RECOVER, ease: 'Quad.Out',
          onStart: () => { pose.frame = 3; }, onComplete: () => { pose.aim = null; pose.frame = null; },
        },
      ],
    });
  }

  /** 挥出的那一刻：判定、弧光、身体前送 */
  strike(aim, heavy = false) {
    const p = this.ctx.player, cfg = this.cfg, scene = this.ctx.scene;
    const reach = cells(cfg.range) * (heavy ? 1.15 : 1) + p.radius;
    const arcDeg = heavy ? cfg.comboArc : cfg.arc;
    let hits = 0;
    meleeArc(this.ctx, p.x, p.y, aim, reach, arcDeg, p.radius, (t, a) => {
      hitTarget(t, cfg.dmg * (heavy ? cfg.comboMul : 1), { enh: this.enh, angle: a, kb: heavy ? cfg.comboKb : cfg.kb, weapon: 'sword' });
      if (t.isEnemy) hits++;
    });
    if (cfg.deflect) this.deflect(p, aim, reach + 12, arcDeg);
    if (heavy) {
      sfx.heavy();
      if (hits) { shake(scene, 0.18, 120); hitstop(scene, 0.07); }
    }

    // 挥砍拖尾：有美术帧动画（fx_slash_sword）就播它，重击放大染金、强化版染橙加火星；没有就用旧的白色月牙
    // （凸面朝外，从小放大再淡出；朝左时镜像，和挥动方向一致）
    const tint = heavy ? 0xffd36b : this.enh ? ENH_TINT : undefined;
    if (slashAnim(this.ctx, 'fx_slash_sword', aim, reach, { scale: heavy ? 1.3 : 1, tint })) {
      if (this.enh) embers(scene, p.x + Math.cos(aim) * reach * 0.7, p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.6, heavy ? 8 : 5, 30);
    } else {
      const side = Math.cos(aim) < 0 ? -1 : 1;
      const arc = scene.add.image(p.x + Math.cos(aim) * reach * 0.55, p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.5, tex(scene, 'fx_slash'));
      const s = ((reach * 0.95) / arc.height) * (heavy ? 1.3 : 1);
      arc.setRotation(aim).setFlipY(side < 0).setDepth(p.y + 50).setAlpha(0.95).setScale(s * 0.6);
      if (heavy) arc.setTint(0xffd36b);
      scene.tweens.add({ targets: arc, scale: s, duration: 90, ease: 'Quad.Out' });
      scene.tweens.add({ targets: arc, alpha: 0, delay: 60, duration: 140, onComplete: () => arc.destroy() });
    }

    // 身体往攻击方向送一下
    p.view.nudge(Math.cos(aim) * 6, Math.sin(aim) * 4, 180);
    p.view.squash(1.1, 0.92, 160);
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'sword', angle: aim, kind: 'melee' });
  }

  /** 打掉挥砍范围内的敌方弹幕（女巫的小南瓜、骷髅的骨头）。弹道有 onDeflect 就交给它（骨头弹回去），没有就直接打碎 */
  deflect(p, aim, reach, arcDeg) {
    const half = (arcDeg * Math.PI) / 360 + 0.25;
    for (const s of this.ctx.groups.enemyShots.getChildren().slice()) {
      if (!s.active || s.deflected) continue;
      const dx = s.x - p.x, dy = s.y - p.y;
      if (Math.hypot(dx, dy) > reach) continue;
      let d = Math.atan2(dy, dx) - aim;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) > half) continue;
      burst(this.ctx.scene, s.x, s.y, 0xffe9a0, 6);
      sfx.deflect();
      if (s.onDeflect) s.onDeflect(aim); else s.destroy();
    }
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

export default {
  id: 'sword',
  create: (ctx, o) => new Sword(ctx, o),
};
