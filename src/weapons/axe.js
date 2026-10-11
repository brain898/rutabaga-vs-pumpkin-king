// 斧头：左键近战挥砍（同长剑），右键投掷。扔出去后手上没有斧头，左右键都不能用，
// 斧头落在地上，主角走过去捡回（测试机：距离 < 主角半径 + 26 像素）才能继续用。
// 切到别的武器再切回来，斧头仍在地上（武器实例每栏一个，换武器不会重建）；离开房间时清掉。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { meleeArc, hitTarget } from '../core/combat.js';
import { tex } from '../core/assets.js';
import { REST_POSE } from '../entities/player.js';
import { spawnShot, slashFx, trailEmitter, ENH_TINT } from './common.js';

const T_WINDUP = 40, T_SWING = 90, T_HOLD = 50, T_RECOVER = 110;
const PICKUP_EXTRA = 26;   // 测试机：捡斧头距离 = 主角半径 + 26 像素
const SPIN = 18;           // 飞行旋转速度（弧度/秒，测试机同值）

class Axe {
  constructor(ctx, o) {
    this.ctx = ctx;
    this.id = 'axe';
    this.enh = o.enh;
    this.slot = o.slot;
    this.texture = `weapon_axe${o.enh ? '_plus' : ''}`;
    this.cd = 0;
    this.pose = { ...REST_POSE, aim: null, trail: false, frame: null };
    this.chain = null;
    /** 'hand' 在手上 / 'flying' 飞行中 / 'ground' 落在地上 */
    this.state = 'hand';
    this.hidden = false;
    this.shot = null;
    this.ground = null;
    this.groundPos = null;
    this.onSceneUpdate = () => this.checkPickup();
    ctx.scene.events.on('update', this.onSceneUpdate);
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
    const land = () => { if (this.state === 'flying') this.land(s.x - Math.cos(aim) * 8, s.y - Math.sin(aim) * 8, s.rotation); s.destroy(); };
    s.tick = (dt) => { ghosts.step(dt); if (s.baseTick(dt)) land(); };
    const hit = (t) => {
      if (this.state !== 'flying') return;
      hitTarget(t, cfg.tdmg, { enh, angle: aim, kb: cfg.kb, weapon: 'axe' });
      land();
    };
    s.onHitEnemy = hit;
    s.onHitBreakable = hit;
    s.onHitSolid = land;
    s.on('destroy', () => { if (this.shot === s) this.shot = null; });
    bus.emit(EV.PLAYER_ATTACK, { weapon: 'axe', angle: aim, kind: 'throw' });
  }

  /** 落地：在地上放一把斧头，等主角捡 */
  land(x, y, rot) {
    const scene = this.ctx.scene, b = this.ctx.room.bounds;
    x = Phaser.Math.Clamp(x, b.left + 14, b.right - 14);
    y = Phaser.Math.Clamp(y, b.top + 14, b.bottom - 14);
    this.state = 'ground';
    this.groundPos = { x, y };
    const key = tex(scene, this.texture, 'weapon_axe');
    const g = scene.add.image(x, y, key).setRotation(rot).setDepth(y - 1);
    g.setScale(cells(0.9) / Math.max(g.width, g.height));
    if (this.enh) g.setTint(0xfff0b0);
    // 落地弹一下，之后轻轻闪，提示可以捡
    scene.tweens.add({ targets: g, scaleX: g.scaleX * 1.25, scaleY: g.scaleY * 1.25, yoyo: true, duration: 90 });
    scene.tweens.add({ targets: g, alpha: 0.55, yoyo: true, repeat: -1, duration: 450, delay: 300 });
    this.ground = g;
    bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: true });
  }

  /** 每帧（场景 update 事件，切走武器后也会跑）：主角走到斧头旁就捡回 */
  checkPickup() {
    if (this.state !== 'ground') return;
    const p = this.ctx.player;
    if (!p || p.dead) return;
    const g = this.groundPos;
    if (Math.hypot(p.x - g.x, p.y - g.y) < p.radius + PICKUP_EXTRA) this.pickup();
  }

  pickup() {
    const scene = this.ctx.scene, p = this.ctx.player;
    this.clearGround();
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

  clearGround() {
    if (this.ground) { this.ctx.scene.tweens.killTweensOf(this.ground); this.ground.destroy(); this.ground = null; }
    this.groundPos = null;
  }

  onUnequip() {
    this.chain?.stop();
    // 投掷动作被切武器打断、斧头还没出手：当作没扔
    if (this.state === 'flying' && !this.shot) this.state = 'hand';
    Object.assign(this.pose, REST_POSE, { aim: null, trail: false, frame: null });
  }

  destroy() {
    const wasOut = this.state !== 'hand';
    this.chain?.stop();
    this.ctx.scene.tweens.killTweensOf(this.pose);
    this.ctx.scene.events.off('update', this.onSceneUpdate);
    if (this.shot) { this.shot.destroy(); this.shot = null; }
    this.clearGround();
    this.state = 'hand';
    this.hidden = false;
    if (wasOut) bus.emit(EV.WEAPON_STATE, { slot: this.slot, id: 'axe', grayed: false });
  }
}

export default { id: 'axe', create: (ctx, o) => new Axe(ctx, o) };
