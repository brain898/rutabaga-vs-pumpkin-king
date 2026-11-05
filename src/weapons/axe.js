// 斧头：左键慢重近战，右键回旋投掷。去程穿透敌人，满射程或撞墙/障碍立即回头。
// 回程以投掷速度追踪主角当前位置，穿透障碍；每个目标去程、回程各最多命中一次。
// 飞行期间左右键不能用、武器栏置灰；切武器后仍会回旋接住，离开房间清掉飞斧。
// 大改造第一期：右键投掷就是斧头的特技（冷却跟攻击间隔走）。
// 雕刻 a「Ricochet」：去程打中怪后弹向附近另一只，最多 2 次；雕刻 b「Cleaver」：近战命中让怪眩晕一小会儿。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { meleeArc, hitTarget, stun, nearestEnemies } from '../core/combat.js';
import { REST_POSE } from '../entities/player.js';
import { spawnShot, slashFx, trailEmitter, ENH_TINT } from './common.js';

const T_WINDUP = 40, T_SWING = 90, T_HOLD = 50, T_RECOVER = 110;
const PICKUP_EXTRA = 26;   // 接住距离 = 主角半径 + 26 像素
const SPIN = 18;           // 飞行旋转速度（弧度/秒，测试机同值）

class Axe {
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = 'axe';
    this.enh = o.enh;
    this.carve = o.carve;
    this.slot = o.slot;
    this.texture = `weapon_axe${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
    /** 'hand' 在手上 / 'flying' 去程（含投掷前摇） / 'returning' 回程 */
    this.state = 'hand';
    this.hidden = false;
    this.shot = null;
  }

  get cfg() { return CONFIG.weapons.axe; }

  update(dt, input) {
    this.cd -= dt;
    if (this.state !== 'hand') return; // 斧头不在手上：左键、右键都无效
    if (input.secondary && this.cd <= 0 && CONFIG.rules.axeThrowButton === 'right') { this.throwAxe(input.aim); return; }
    if (input.attack && this.cd <= 0) this.attack(input.aim);
  }

  // ---------- 近战 ----------
  attack(aim) {
    const scene = this.ctx.scene, half = (this.cfg.arc * Math.PI) / 360;
    this.cd = run.attackInterval('axe');
    this.chain?.stop();
    const pose = this.pose;
    pose.aim = aim;
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: -(half + 0.45), reach: 0.85, duration: T_WINDUP, ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        { off: half + 0.35, reach: 1.3, duration: T_SWING, ease: 'Quad.In', onStart: () => { pose.frame = 1; pose.trail = true; this.strike(aim); } },
        { off: half + 0.35, duration: T_HOLD, onStart: () => { pose.frame = 2; }, onComplete: () => { pose.trail = false; } },
        { off: REST_POSE.off, reach: REST_POSE.reach, duration: T_RECOVER, ease: 'Quad.Out', onStart: () => { pose.frame = 3; }, onComplete: () => { pose.aim = null; pose.frame = null; } },
      ],
    });
  }

  strike(aim) {
    const p = this.ctx.player, cfg = this.cfg;
    const reach = cells(cfg.range) + p.radius;
    meleeArc(this.ctx, p.x, p.y, aim, reach, cfg.arc, p.radius, (t, a) => {
      hitTarget(t, cfg.dmg, { enh: this.enh, angle: a, kb: cfg.kb, weapon: 'axe' });
      if (this.carve === 'b' && t.isEnemy) stun(t, CONFIG.carveFx.cleaver.stun);
    });
    slashFx(this.ctx, aim, reach, cfg.arc, this.enh, 'fx_slash_axe');
    p.view.nudge(Math.cos(aim) * 6, Math.sin(aim) * 4, 180);
    p.view.squash(1.1, 0.92, 160);
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'axe', angle: aim, kind: 'melee' });
  }

  // ---------- 投掷 ----------
  throwAxe(aim) {
    const scene = this.ctx.scene, pose = this.pose, p = this.ctx.player;
    this.cd = run.attackInterval('axe');
    this.chain?.stop();
    this.state = 'flying';
    bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: true });
    pose.aim = aim;
    this.chain = scene.tweens.chain({
      targets: pose,
      tweens: [
        { off: -1.3, reach: 0.65, duration: 80, ease: 'Quad.Out', onStart: () => { pose.frame = 0; } },
        { off: 0.25, reach: 1.45, duration: 70, ease: 'Quad.In', onStart: () => { pose.frame = 1; this.release(aim); } },
        { duration: 60, onStart: () => { pose.frame = 2; }, onComplete: () => { pose.frame = null; pose.aim = null; } },
      ],
    });
    p.view.nudge(Math.cos(aim) * 5, Math.sin(aim) * 3, 160);
  }

  /** 斧头离手：手上不显示，生成飞斧 */
  release(aim) {
    const p = this.ctx.player, cfg = this.cfg, enh = this.enh;
    this.hidden = true;
    const x = p.x + Math.cos(aim) * (p.radius + 10), y = p.y - p.radius * 0.4 + Math.sin(aim) * (p.radius + 10);
    const s = spawnShot(this.ctx, {
      key: this.texture, fallback: 'weapon_axe', x, y, angle: aim, speed: cells(cfg.tspd), range: cells(cfg.trange),
      length: cells(0.9), radius: 13, rotate: false, spin: SPIN,
    });
    s.setRotation(aim);
    if (enh) s.setTint(0xfff0b0);
    this.shot = s;
    // 飞行时留几个淡出的旋转残影（和飞斧同样的图、角度、大小，强化版橙色）
    const scene = this.ctx.scene;
    const ghosts = trailEmitter(scene, s, (gx, gy) => {
      const g = scene.add.image(gx, gy, s.texture.key).setScale(s.scaleX, s.scaleY).setRotation(s.rotation).setDepth(s.depth - 1);
      g.setTintFill(enh ? ENH_TINT : 0xd9c7a8);
      return g;
    }, { interval: 0.035, life: 200, alpha: 0.4 });
    const hitSet = new Set();
    const chasePlayer = () => {
      const angle = Math.atan2(p.y - s.y, p.x - s.x);
      s.body.setVelocity(Math.cos(angle) * cells(cfg.tspd), Math.sin(angle) * cells(cfg.tspd));
    };
    const turnBack = () => {
      if (this.state !== 'flying') return;
      this.state = 'returning';
      hitSet.clear();
      chasePlayer();
    };
    // RoomScene 更新所有弹道，切走武器后也会继续回旋。
    s.tick = (dt) => {
      ghosts.step(dt);
      if (this.state === 'flying') {
        if (s.baseTick(dt)) turnBack();
      } else {
        s.setDepth(s.y + 40);
        s.rotation += SPIN * dt;
      }
      if (this.state === 'returning') {
        if (!p.dead && Math.hypot(p.x - s.x, p.y - s.y) <= p.radius + PICKUP_EXTRA) { this.pickup(); return; }
        chasePlayer();
      }
    };
    let bounces = this.carve === 'a' ? CONFIG.carveFx.ricochet.bounces : 0;
    const hit = (t) => {
      if (!s.active || !t?.hittable || hitSet.has(t)) return;
      hitSet.add(t);
      const angle = Math.atan2(s.body.velocity.y, s.body.velocity.x);
      hitTarget(t, cfg.tdmg, { enh, angle, kb: cfg.kb, weapon: 'axe' });
      // Ricochet：去程打中一只后，弹向附近还没打过的另一只（重新算射程）
      if (this.state === 'flying' && bounces > 0 && t.isEnemy) {
        const nxt = nearestEnemies(this.ctx, s.x, s.y, cells(CONFIG.carveFx.ricochet.range), 1, hitSet)[0];
        if (nxt) {
          bounces--;
          const a = Math.atan2(nxt.y - s.y, nxt.x - s.x);
          s.body.setVelocity(Math.cos(a) * cells(cfg.tspd), Math.sin(a) * cells(cfg.tspd));
          s.travelled = 0;
        }
      }
    };
    s.onHitEnemy = hit;
    s.onHitBreakable = (t) => { hit(t); turnBack(); };
    s.onHitSolid = turnBack;
    s.on('destroy', () => { if (this.shot === s) this.shot = null; });
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'axe', angle: aim, kind: 'throw' });
  }

  /** 回程飞到主角身边：接住并恢复武器栏，保留 squash 和白圈反馈。 */
  pickup() {
    const scene = this.ctx.scene, p = this.ctx.player;
    this.shot?.destroy();
    this.shot = null;
    this.state = 'hand';
    this.hidden = false;
    this.cd = 0;
    this.chain?.stop();
    Object.assign(this.pose, REST_POSE, { aim: null, trail: false, frame: null });
    p.view.squash(1.12, 0.9, 140);
    const ring = scene.add.circle(p.x, p.y, 10).setStrokeStyle(3, 0xffffff).setDepth(p.y + 40);
    scene.tweens.add({ targets: ring, radius: 36, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
    bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: false });
  }

  onUnequip() {
    this.chain?.stop();
    // 投掷动作被切武器打断、斧头还没出手：当作没扔
    if (this.state === 'flying' && !this.shot) {
      this.state = 'hand';
      bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: false });
    }
    Object.assign(this.pose, REST_POSE, { aim: null, trail: false, frame: null });
  }

  destroy() {
    const wasOut = this.state !== 'hand';
    this.chain?.stop();
    this.ctx.scene.tweens.killTweensOf(this.pose);
    if (this.shot) { this.shot.destroy(); this.shot = null; }
    this.state = 'hand';
    this.hidden = false;
    if (wasOut) bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: false });
  }
}

export default { id: 'axe', create: (ctx, o) => new Axe(ctx, o) };
