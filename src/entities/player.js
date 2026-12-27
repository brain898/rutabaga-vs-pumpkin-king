// 主角（公共文件）：移动、瞄准、武器栏、受伤、无敌帧、死亡。
// 武器的攻击逻辑在 src/weapons/ 里，主角只负责把输入交给当前武器，并把武器图挂在手上。
// 攻击方向跟鼠标；不攻击时武器常驻在手上，方向跟角色朝向（不跟鼠标转）。
// 大改造第一期：右键 = 当前武器的特技（input.secondary，武器自己处理）；Q = 灯笼大招（交给 scene.lantern）；
// 翻滚无敌帧里本该挨的打 = 完美翻滚（子弹时间 + 必定暴击）；武器可以用 lunge() 带着主角冲刺（长剑突刺）。
// 子弹时间里物理世界整体变慢，主角的速度乘 scene.timeComp 抵消，所以主角照常快。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { sfx } from '../core/sfx.js';
import { run } from '../core/run-state.js';
import { bus, EV, listen } from '../core/events.js';
import { ActorView } from '../core/actor-view.js';
import { tex, imageInfo, rollAnim } from '../core/assets.js';
import { playFx } from '../core/fx-anim.js';
import { createWeapon } from '../core/registry.js';
import { damageNumber, shake, hurtArc, hurtFlash } from '../core/fx.js';
import { playStep, warmSteps } from '../core/steps.js';
import { touchMode } from '../ui/touch.js';

/** 攻击后多少秒内身体保持朝向攻击方向 */
const AIM_FACE_HOLD = 0.2;
/** 左键按下后，冷却还没结束也记着这次点击的秒数：冷却一结束就自动出手（点一下松开也不会被吞） */
const ATTACK_BUFFER = 0.18;
const ROLL_BUFFER = 0.14;
const SKILL_BUFFER = 0.15;
/**
 * 不攻击时武器的基准方向（弧度，按朝右写，朝左时左右镜像），再叠加 REST_POSE.off。
 * 正面和侧面一样竖拿在身侧，背面朝上背在身后。
 */
const REST_DIR = { side: 0, down: 0, up: -Math.PI / 2 };
/**
 * 武器待命姿势：手伸在身体外侧（reach = 主角半径的倍数），刃相对瞄准方向往上抬 off 弧度。
 * 武器实例可以提供 pose = { off, reach, aim, trail } 覆盖它（挥砍动画就是 tween 这几个值），见接口约定第四节。
 */
export const REST_POSE = { off: -0.6, reach: 1.0 };

export class Player {
  constructor(scene, x, y) {
    this.scene = scene;
    this.ctx = scene.ctx;
    const d = CONFIG.display.player;
    this.radius = cells(d.radius);
    this.body = scene.add.zone(x, y, this.radius * 2, this.radius * 2);
    scene.physics.add.existing(this.body);
    this.body.body.setCircle(this.radius).setCollideWorldBounds(true);
    this.body.body.pushable = false;
    this.body.entity = this;

    this.view = new ActorView(scene, { texture: d.texture, canvas: d.canvas, x, y, shadow: 0.75, dust: true });
    this.weaponSprite = scene.add.image(x, y, '__DEFAULT').setVisible(false);

    this.aim = -Math.PI / 2;
    this.inv = 0;
    this.dead = false;
    /** 武器可以临时改移速（大锤前摇 40%）和锁定朝向 */
    this.moveMult = 1;
    this.aimLocked = false;
    this.faceX = 1;
    /** 角色朝向向量：移动时跟移动方向，攻击时跟攻击方向，站着不动保持上一次的朝向 */
    this.faceDirX = 0;
    this.faceDirY = 1;

    // 输入
    const kb = scene.input.keyboard;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,ONE,TWO,THREE,FOUR,FIVE,Q,SPACE');
    /** 武器带着主角冲刺（lunge）：剩余时间和速度，期间不读移动输入 */
    this.lungeT = 0;
    this.lungeVx = 0;
    this.lungeVy = 0;
    /** 这次翻滚已经触发过完美翻滚 */
    // 只有真正翻滚的无敌帧能触发连锁，突刺和灯笼无敌单独计算。
    this.rollWindow = 0;
    this.perfectChain = 0;
    this.critLeft = 0;
    this.perfectUsed = false;
    // 闪避翻滚（改版 v3）：dodgeT 翻滚剩余时间，dodgeInv 无敌剩余时间，dodgeCd 冷却
    this.dodgeT = 0;
    this.dodgeInv = 0;
    this.dodgeCd = 0;
    this.ghostT = 0;
    // 被打时的击退
    this.kbT = 0;
    this.kbVx = 0;
    this.kbVy = 0;
    this.secondaryQueued = false;
    /**
     * 左键必须「松开过」之后才算攻击输入。进房间多半是点上一屏的按钮进来的（标题的开始、结算的 Continue、
     * GAME OVER 的返回），点按钮走的是 pointerdown，那一刻左键还按着；直接读左键状态新场景第一帧就会挥一刀。
     */
    this.attackArmed = false;
    /** 点击缓冲剩余秒数：左键按下的那一刻设成 ATTACK_BUFFER，出手后清零 */
    this.attackBufT = 0;
    scene.input.mouse?.disableContextMenu();
    scene.input.on('pointerdown', (p) => {
      if (touchMode.enabled) return;
      if (p.rightButtonDown()) this.secondaryQueued = true;
      if (p.button === 0 && !this.dead) this.attackBufT = ATTACK_BUFFER;
    });
    scene.input.on('wheel', (p, objs, dx, dy) => { if (!touchMode.enabled && !this.dead) run.cycleWeapon(dy > 0 ? 1 : -1); });
    // 数字键切武器栏；平时只有 2 栏，3～5 只在隐藏房间扩栏后有用（空栏 setActiveSlot 会忽略）
    ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE'].forEach((k, i) => this.keys[k].on('down', () => { if (!touchMode.enabled) run.setActiveSlot(i); }));
    // Q：灯笼大招（大改造前 Q 是切武器，切武器还有滚轮、1～5）
    this.lanternQueued = false;
    this.keys.Q.on('down', () => { if (!touchMode.enabled) this.lanternQueued = true; });
    // 翻滚用按下事件排队（按下松开在同一帧里也不会丢）
    this.dodgeQueued = false;
    this.clearBuffer();
    this.keys.SPACE.on('down', () => { if (!touchMode.enabled) this.dodgeQueued = true; });

    // 走路脚步声：落脚由走路动画的相位决定（view 每落一步回调一次），这里只管发声
    this.view.onStep = (walkRate) => { if (!this.rolling && this.lungeT <= 0) playStep(walkRate, this.ctx.info.level); };
    warmSteps(this.ctx.info.level);

    // 武器栏：每栏一个武器实例，换武器时重建
    this.weapons = [];
    this.buildWeapons();
    listen(scene, EV.WEAPONS_CHANGED, () => this.buildWeapons());
  }

  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get weapon() { return this.weapons[run.activeSlot]; }

  buildWeapons() {
    const old = this.weapons;
    this.weapons = run.weapons.map((w, slot) => {
      if (!w) { old[slot]?.destroy?.(); return null; }
      const prev = old[slot];
      if (prev && prev.id === w.id && prev.enh === w.enh && prev.carve === (w.carve ?? null)) return prev;
      prev?.destroy?.();
      return createWeapon(this.ctx, w.id, w.enh, slot, w.carve);
    });
    if (this.activeIndex !== run.activeSlot) {
      old[this.activeIndex]?.onUnequip?.();
      this.activeIndex = run.activeSlot;
      this.weapon?.onEquip?.();
    }
    this.moveMult = 1;
    this.aimLocked = false;
  }

  clearBuffer() {
    this.dodgeBufT = this.skillBufT = this.attackBufT = 0;
    this.secondaryQueued = this.dodgeQueued = this.lanternQueued = false;
    this.attackArmed = false;
  }
  readInput() {
    if (touchMode.enabled) return this.scene.touchInput?.read() || { mx: 0, my: 0, aim: this.aim, attack: false };
    const k = this.keys;
    let mx = 0, my = 0;
    if (k.A.isDown || k.LEFT.isDown) mx -= 1;
    if (k.D.isDown || k.RIGHT.isDown) mx += 1;
    if (k.W.isDown || k.UP.isDown) my -= 1;
    if (k.S.isDown || k.DOWN.isDown) my += 1;
    const m = Math.hypot(mx, my);
    if (m > 0) { mx /= m; my /= m; }
    const p = this.scene.input.activePointer;
    // 摄像机放大了 RENDER_SCALE 倍，pointer.worldX/Y 不会自动按摄像机换算，要自己转成世界坐标
    const wp = this.scene.cameras.main.getWorldPoint(p.x, p.y);
    return { mx, my, aim: Math.atan2(wp.y - this.y, wp.x - this.x), attack: p.leftButtonDown() && p.isDown,
      dodge: this.dodgeQueued, secondary: this.secondaryQueued, lantern: this.lanternQueued };
  }

  /** 子弹时间里主角速度的补偿倍率（物理世界变慢了多少倍，主角就快多少倍） */
  get timeComp() { return this.scene.timeComp || 1; }

  /**
   * 武器带着主角冲刺：dur 秒内朝 angle 冲 dist 像素，期间无敌、不读移动输入，武器照常 update。
   * 长剑突刺用；冲刺结束时调 onEnd。
   */
  lunge(angle, dist, dur, onEnd) {
    this.lungeT = dur;
    this.lungeVx = (Math.cos(angle) * dist) / dur;
    this.lungeVy = (Math.sin(angle) * dist) / dur;
    this.lungeEnd = onEnd;
    this.dodgeInv = Math.max(this.dodgeInv, dur + 0.08);
    this.kbT = 0;
    this.faceDirX = Math.cos(angle); this.faceDirY = Math.sin(angle);
    if (Math.abs(this.faceDirX) > 0.01) this.faceX = Math.sign(this.faceDirX);
    this.view.squash(1.3, 0.75, 120);
    this.dust(4);
  }

  update(dt) {
    if (this.dead) { this.body.body.setVelocity(0, 0); this.view.update(this.x, this.y + this.radius, dt, {}); this.weaponSprite.setVisible(false); return; }
    const input = this.readInput();
    const { mx, my } = input;
    const m = Math.hypot(mx, my);
    // 踩在蜡池里（第 4 章蜡滴留下的，见 core/affixes.js）：每帧由蜡池续上 waxT，离开后很快恢复
    if (this.waxT > 0) this.waxT -= dt;
    const spd = cells(run.moveSpeed()) * this.moveMult * (this.waxT > 0 ? this.waxMul : 1);
    if (input.switchWeapon) run.cycleWeapon(1);
    // Preserve a tap across the end of a cooldown, including touch release aim.
    this.skillBufT -= dt;
    if (input.secondary) {
      this.skillBufT = Math.max(SKILL_BUFFER, this.dodgeT + 0.08);
      this.skillAim = input.aim;
      this.skillWeapon = this.weapon;
    }
    this.secondaryQueued = false;
    if (this.weapon !== this.skillWeapon) this.skillBufT = 0;
    if (input.lantern) this.scene.lantern?.trigger();
    this.lanternQueued = false;
    if (!this.aimLocked) this.aim = input.aim;
    this.inv -= dt;
    this.dodgeInv -= dt;
    this.critLeft = Math.max(0, this.critLeft - dt);
    if (this.rollWindow > 0) {
      this.rollWindow -= dt;
      if (this.rollWindow <= 0 && !this.perfectUsed) this.perfectChain = 0;
    }
    this.dodgeCd -= dt;

    // 空格：闪避翻滚（大锤前摇这类锁定瞄准的时候不能滚）
    this.dodgeBufT -= dt;
    if (input.dodge) {
      this.dodgeBufT = ROLL_BUFFER;
      this.rollX = m > 0 ? mx : this.faceDirX;
      this.rollY = m > 0 ? my : this.faceDirY;
    }
    this.dodgeQueued = false;
    if (this.dodgeBufT > 0 && this.dodgeT <= 0 && this.lungeT <= 0 && this.dodgeCd <= 0 && !this.aimLocked) {
      this.dodgeBufT = 0;
      this.startDodge(this.rollX, this.rollY);
      if (input.secondary) this.skillBufT = this.dodgeT + 0.08;
    }
    this.attackBufT -= dt;
    if (this.dodgeT > 0) { this.updateDodge(dt); return; }
    const tc = this.timeComp;
    if (this.lungeT > 0) {
      this.lungeT -= dt;
      this.body.body.setVelocity(this.lungeVx * tc, this.lungeVy * tc);
      this.ghostT -= dt;
      if (this.ghostT <= 0) { this.ghost(); this.ghostT = 0.03; }
      if (this.lungeT <= 0) { this.body.body.setVelocity(0, 0); this.lungeEnd?.(); this.lungeEnd = null; }
    } else if (this.kbT > 0) { this.kbT -= dt; this.body.body.setVelocity(this.kbVx * tc, this.kbVy * tc); }
    else this.body.body.setVelocity(mx * spd * tc, my * spd * tc);

    // 攻击：左键按住就连续出手，但进场景时那次「按着不放」（上一屏点按钮的那一下）不算，要先松开一次
    const down = input.attack;
    if (!down) this.attackArmed = true;
    const holding = down && this.attackArmed;
    const w = this.weapon;
    if (w) {
      // 按住 = 连续出手；点一下松开的话，缓冲期内冷却一结束就出手（用冷却被重置来判断这一帧出手了没有）
      const buffered = this.attackBufT > 0;
      const cd0 = w.cd;
      const readyIn = w.id === 'axe' ? w.cd : w.scd || 0;
      const skill = this.skillBufT > 0 && readyIn <= dt && !this.aimLocked && this.lungeT <= 0;
      if (skill) { this.aim = this.skillAim; this.skillBufT = 0; this.aimFaceT = AIM_FACE_HOLD; }
      w.update(dt, { aim: this.aim, attack: holding || buffered, secondary: skill });
      if (buffered && w.cd > cd0 - dt + 1e-6) this.attackBufT = 0;
    }
    if (holding) this.aimFaceT = AIM_FACE_HOLD;
    this.aimFaceT = (this.aimFaceT || 0) - dt;

    // 朝向：挥砍中或按住攻击时朝攻击方向；不挥砍时移动就立刻朝移动方向；站着不动时，攻击后 AIM_FACE_HOLD 秒内仍朝攻击方向，之后保持
    const swinging = w?.pose?.aim != null;
    if (swinging || holding || input.aiming) { this.faceDirX = Math.cos(this.aim); this.faceDirY = Math.sin(this.aim); }
    else if (m > 0) { this.faceDirX = mx; this.faceDirY = my; }
    else if (this.aimFaceT > 0) { this.faceDirX = Math.cos(this.aim); this.faceDirY = Math.sin(this.aim); }
    const dirX = this.faceDirX, dirY = this.faceDirY;
    if (Math.abs(dirX) > 0.01) this.faceX = Math.sign(dirX);
    // 武器挥砍时告诉画面显示第几个攻击帧（有攻击动画才生效）。收势（第 3 帧）时如果在移动，身体正常播走路，不显示攻击帧，免得「滑」
    const af = w?.pose?.frame ?? null;
    this.view.attackFrame = af === 3 && m > 0 ? null : af;
    // 出招时身体跟着武器动（11/05）：武器往后收身体后仰，挥出去身体往前送、跟着转一点，和武器 tween 同步，攻击帧之间也连续在动
    const A = CONFIG.anim, pose = w?.pose, v = this.view;
    let gx = 0, gy = 0, gr = 0;
    if (pose?.aim != null) {
      const side = Math.cos(pose.aim) < 0 ? -1 : 1, dr = (pose.reach ?? REST_POSE.reach) - REST_POSE.reach;
      gx = Math.cos(pose.aim) * dr * A.attackLunge;
      gy = Math.sin(pose.aim) * dr * A.attackLunge * 0.6;
      gr = ((pose.off ?? REST_POSE.off) - REST_POSE.off) * side * A.attackTilt;
    }
    const ease = Math.min(1, dt * 30);
    v.poseOffX += (gx - v.poseOffX) * ease;
    v.poseOffY += (gy - v.poseOffY) * ease;
    v.poseRot += (gr - v.poseRot) * ease;

    // 无敌帧闪烁
    this.view.setAlpha(this.inv > 0 ? (Math.floor(this.inv * 20) % 2 ? 0.45 : 1) : 1);
    this.view.update(this.x, this.y + this.radius, dt, { moving: m > 0, faceX: this.faceX, speed: run.moveSpeed() * this.moveMult, dirX, dirY });
    this.updateWeaponSprite();
  }

  creditDodge() {
    if (this.dead || this.rollWindow <= 0 || this.perfectUsed) return;
    this.perfectUsed = true;
    this.scene.onPerfectDodge?.();
  }

  /** 开始翻滚：朝 (dx, dy) 冲出 DODGE.dist 格，前 iframe 秒无敌 */
  startDodge(dx, dy) {
    const D = CONFIG.dodge, len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    this.dodgeT = D.dur;
    this.rollFromX = this.x;
    this.rollFromY = this.y;
    this.rollWindow = D.iframe;
    this.dodgeInv = Math.max(this.dodgeInv, D.iframe);
    this.dodgeCd = D.cd;
    this.perfectUsed = false;
    const v = cells(D.dist) / D.dur;
    this.dodgeVx = dx * v;
    this.dodgeVy = dy * v;
    this.dodgeSpin = (Math.abs(dx) > 0.2 ? Math.sign(dx) : this.faceX) * Math.PI * 2;
    this.faceDirX = dx; this.faceDirY = dy;
    if (Math.abs(dx) > 0.01) this.faceX = Math.sign(dx);
    this.kbT = 0;
    this.ghostT = 0;
    this.view.squash(1.25, 0.75, 120);
    this.dust(5);
    sfx.roll();
    bus.emit(EV.PLAYER_DODGE, { x: this.x, y: this.y, dirX: dx, dirY: dy });
  }

  /** 翻滚中：按翻滚速度走，身体转一圈（芜菁甘蓝是圆的，直接滚），留残影，不攻击 */
  updateDodge(dt) {
    const D = CONFIG.dodge;
    this.dodgeT -= dt;
    this.body.body.setVelocity(this.dodgeVx * this.timeComp, this.dodgeVy * this.timeComp);
    const k = Phaser.Math.Clamp(1 - this.dodgeT / D.dur, 0, 1);
    if (rollAnim(this.view.baseKey)) {
      // 有翻滚帧（美术 v4）：收身 → 滚 A → 滚 B → 落地，按翻滚进度切帧，身体不再整体转圈
      this.view.rollFrame = k < 0.16 ? 0 : k < 0.5 ? 1 : k < 0.84 ? 2 : 3;
      // 两张球形帧期间球体绕球心连续转（CONFIG.anim.rollSpin 圈），转满一圈正好接上落地帧，帧与帧之间不再跳
      const ball = k >= 0.16 && k < 0.84;
      this.view.rotPivot = 0.32;
      this.view.fxRot = ball ? this.dodgeSpin * (CONFIG.anim.rollSpin || 0) * Phaser.Math.Easing.Sine.InOut((k - 0.16) / 0.68) : 0;
    } else this.view.fxRot = this.dodgeSpin * Phaser.Math.Easing.Quadratic.Out(k);
    this.ghostT -= dt;
    if (this.ghostT <= 0) { this.ghost(); this.ghostT = 0.035; }
    this.view.setAlpha(1);
    this.view.update(this.x, this.y + this.radius, dt, { moving: true, faceX: this.faceX, speed: run.moveSpeed(), dirX: this.faceDirX, dirY: this.faceDirY });
    this.weaponSprite.setVisible(false);
    if (this.dodgeT <= 0) {
      this.view.fxRot = 0;
      this.view.rotPivot = 0.42;
      this.view.rollFrame = null;
      this.body.body.setVelocity(0, 0);
      this.view.squash(1.18, 0.84, 160);
      this.dust(3);
    }
  }

  /** 翻滚残影：当前这一帧的身体，金色半透明，很快淡出 */
  ghost() {
    const s = this.view.sprite;
    const g = this.scene.add.image(s.x, s.y, s.texture.key, s.frame.name)
      .setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY).setRotation(s.rotation).setFlipX(s.flipX)
      .setDepth(s.depth - 1).setTintFill(0xffd36b).setAlpha(0.45);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 180, onComplete: () => g.destroy() });
  }

  /** 脚下扬起几团土 */
  dust(n) {
    const sc = this.scene, x = this.x, y = this.y + this.radius;
    // 有尘土特效帧（美术 v4）就播一团，大小随 n
    if (playFx(sc, 'fx_dust', x, y + 2, cells(0.5 + n * 0.12), { depth: y - 1, origin: [0.5, 0.85], flip: this.faceX < 0 })) return;
    for (let i = 0; i < n; i++) {
      const c = sc.add.circle(x + Phaser.Math.Between(-14, 14), y + Phaser.Math.Between(-4, 4), 5 + Math.random() * 5, 0xc9a77a, 0.7).setDepth(y - 1);
      sc.tweens.add({ targets: c, x: c.x + Phaser.Math.Between(-22, 22), y: c.y - 6 - Math.random() * 10, scale: 1.8, alpha: 0, duration: 380 + Math.random() * 200, ease: 'Quad.Out', onComplete: () => c.destroy() });
    }
  }

  /** 正在翻滚 */
  get rolling() { return this.dodgeT > 0; }

  /** 不攻击时武器的基准方向：跟角色朝向（view.dir + faceX），不跟鼠标 */
  restAim() {
    const base = REST_DIR[this.view.dir] ?? 0;
    return this.faceX < 0 ? Math.PI - base : base;
  }

  /** 把当前武器图挂在手上，握把在手里。出手时刃指向攻击方向（pose.aim），待命时跟角色朝向 */
  updateWeaponSprite() {
    const w = this.weapon, s = this.weaponSprite;
    if (!w || w.hidden) { s.setVisible(false); return; }
    const key = tex(this.scene, w.texture, 'weapon_' + w.id);
    if (s.texture.key !== key) {
      s.setTexture(key);
      const disp = CONFIG.display.weapons[w.id] || { length: 1, gripX: 0.12 };
      s.setOrigin(disp.gripX, 0.5);
      const info = imageInfo(key);
      s.setScale(cells(disp.length) / Math.max(info?.w || s.width, info?.h || s.height));
    }
    // 姿势：off 是相对基准方向的偏转（朝右时正值往下转；朝左时自动镜像，所以挥砍总是从上往下）
    // 基准方向：武器出手时用 pose.aim（锁定出手方向），待命时用角色朝向
    const pose = w.pose || REST_POSE;
    const aim = pose.aim ?? this.restAim();
    const side = pose.aim != null ? (Math.cos(aim) < 0 ? -1 : 1) : this.faceX;
    const a = aim + (pose.off ?? REST_POSE.off) * side + (w.swing || 0);
    // 手的位置：有攻击帧且标了手心，就对准画里的手；否则手绕着肩膀转（肩膀在身体中心偏上，伸出 reach 倍半径）
    const hand = this.view.handPoint();
    const r = this.radius * (pose.reach ?? REST_POSE.reach);
    const hx = hand ? hand.x : this.x + this.view.fxOffX + Math.cos(a) * r;
    const hy = hand ? hand.y : this.y - this.radius * 0.7 + this.view.fxOffY + Math.sin(a) * r * 0.75;
    s.setVisible(true).setPosition(hx, hy).setRotation(a);
    s.setFlipY(side < 0); // 朝左时上下翻转，刃不会倒过来；整次挥砍按出手时的方向，不中途翻
    // 武器朝上时在身体后面，朝下时在前面
    s.setDepth(this.view.sprite.depth + (Math.sin(a) < -0.25 ? -1 : 1));
    if (pose.trail) this.weaponGhost(s);
  }

  /** 挥动中的白色残影 */
  weaponGhost(s) {
    const g = this.scene.add.image(s.x, s.y, s.texture.key)
      .setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY).setRotation(s.rotation).setFlipY(s.flipY)
      .setDepth(s.depth - 0.5).setTintFill(0xffffff).setAlpha(0.45);
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 110, onComplete: () => g.destroy() });
  }

  /**
   * 受伤。所有伤害玩家的地方都调用这里。返回是否真的扣了血（无敌帧内、已死亡返回 false）。
   * @param {number} amount
   * @param {number} [srcX] 攻击来源，用来画方向弧线
   * @param {number} [srcY]
   */
  hurt(amount, srcX, srcY) {
    if (amount > 0) this.creditDodge();
    if (this.dead || this.inv > 0 || this.dodgeInv > 0 || amount <= 0) return false;
    if (run.god) { damageNumber(this.scene, this.x, this.y - 40, 0, { color: '#9be29b' }); this.inv = CONFIG.base.iframe; return false; }
    this.perfectChain = 0;
    run.damage(amount);
    this.inv = CONFIG.base.iframe;
    this.view.flash(110);
    this.view.squash(0.85, 1.15);
    shake(this.scene, 0.15);
    hurtFlash(this.scene);
    damageNumber(this.scene, this.x, this.y - this.radius - 30, amount, { color: '#e8586a' });
    if (srcX != null) {
      hurtArc(this.scene, this.x, this.y, srcX, srcY);
      // 往攻击来源的反方向退一点
      const K = CONFIG.playerKb, a = Math.atan2(this.y - srcY, this.x - srcX);
      this.kbT = K.time;
      this.kbVx = (Math.cos(a) * cells(K.dist)) / K.time;
      this.kbVy = (Math.sin(a) * cells(K.dist)) / K.time;
    }
    bus.emit(EV.PLAYER_HURT, { amount, hp: run.hp, maxHp: run.maxHp(), srcX, srcY });
    if (run.hp <= 0) this.die();
    return true;
  }

  die() {
    if (this.dead) return;
    this.dead = true;
    this.view.setAlpha(1);
    this.weaponSprite.setVisible(false);  // 倒地动作由 RoomScene 放死亡演出（core/death-fx.js）
    bus.emit(EV.PLAYER_DEAD, {});
  }

  destroy() {
    this.weapons.forEach((w) => w?.destroy?.());
    this.view.destroy();
    this.weaponSprite.destroy();
    this.body.destroy();
  }
}
