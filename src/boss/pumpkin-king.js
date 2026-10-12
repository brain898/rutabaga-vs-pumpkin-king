// 南瓜王（v2 第五节）。负责人：子 agent C。
// 近处优先践踏，中距离按pattern，超过farDist优先炸弹；间隔里主动逼近玩家。
// 第一管血归零恢复 phase2HpRatio 血量并立即无敌吼叫；二阶段再归零才死亡，溢出伤害不带入。
// 身体接触不扣血，只有招式扣血；不吃击退；和玩家互相穿过。死亡时房间里其余的怪一起消失，播 1.3 秒左右的爆炸演出。
//
// 状态（this.state）：gap 招式间隔 / roar 进狂暴吼叫 / chargeWind 冲撞蓄力 / chargeGo 冲撞中 / stun 冲撞没撞到发呆 /
//                    recover 收势 / bomb 扔南瓜 / stomp 践踏（蓄力、跳起、砸地、收势都在里面）
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { bus, EV } from '../core/events.js';
import { Enemy } from '../entities/enemy.js';
import { DEPTH } from '../core/actor-view.js';
import { poseAnim } from '../core/assets.js';
import { playFx } from '../core/fx-anim.js';
import { telegraphLine, telegraphCircle, burst, shake, hitstop, floatText } from '../core/fx.js';
import { PumpkinBomb } from './bomb.js';
import { bossSfx } from './sfx.js';

const RED = { r: 255, g: 90, b: 90 };
const WHITE = { r: 255, g: 255, b: 255 };
/** 白 → 红的插值颜色（蓄力泛红用），k 0～1 */
function redTint(k) {
  const c = Phaser.Display.Color.Interpolate.ColorWithColor(WHITE, RED, 100, Phaser.Math.Clamp(k, 0, 1) * 100);
  return Phaser.Display.Color.GetColor(c.r, c.g, c.b);
}

export class PumpkinKing extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.boss, d = CONFIG.display.boss;
    super(scene, x, y, {
      ...opts, type: 'king', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas,
      scaled: cfg.affectedByDifficulty,
    });
    this.phase = 1;
    this.knockbackable = false;
    this.solidToPlayer = false; // 身体接触不扣血（contactDamage 0），也不互相推挤
    this.showHpBar = false;     // 用顶部的 Boss 血条
    this.pi = 0;                // 出招循环里下一招的下标
    this.warns = [];            // 当前的预警（telegraphLine / telegraphCircle），onDestroy 清掉
    this.bombs = [];            // 场上的南瓜炸弹
    this.pendingRoar = false;
    this.gapLeft = 0;
    this.stars = null;          // 冲撞撞墙后头顶转的小星星
    this.dustT = 0;
    bus.emit(EV.BOSS_HP, { hp: this.hp, maxHp: this.maxHp });
  }

  get cfg() { return CONFIG.boss; }
  get enraged() { return this.phase === 2; }

  /**
   * 这一次冲撞实际用的参数：普通冲撞就是 cfg.charge，践踏后的追击冲撞会用 cfg.stomp.followUp 覆盖一部分
   * （冲得更远、蓄力更短）。冲锋的四个环节都读这里，不要直接读 cfg.charge。
   */
  get chargeCfg() {
    return this.chargeOverride ? { ...this.cfg.charge, ...this.chargeOverride } : this.cfg.charge;
  }

  onSpawned() { this.enterGap(this.cfg.firstDelay); }

  /** 只选招式姿势，不参与计时、移动或伤害判定；每帧由 Enemy.update 在 think 之后调用。 */
  tickPose() {
    let move = null, frame = 0;
    switch (this.state) {
      case 'chargeWind': move = 'charge'; break;
      case 'chargeGo': move = 'charge'; frame = 1; break;
      case 'stun': move = 'charge'; frame = this.t <= 0.18 ? 3 : 2; break;
      case 'recover': move = 'charge'; frame = 3; break;
      case 'bomb':
        move = 'bomb';
        frame = Phaser.Math.Clamp(Math.floor((1 - this.t / Math.max(0.001, this.cfg.bomb.throwTime)) * 4), 0, 3);
        break;
      case 'stomp': {
        move = 'stomp';
        if (!this.stompHit) frame = this.stopT < this.stompWind - this.stompAir ? 0 : 1;
        else {
          const recover = this.cfg.stomp.followUp?.enabled ? this.cfg.stomp.followUp.delay ?? 0.35 : Math.max(0.12, this.cfg.stomp.total - this.stompWind);
          frame = this.stopT - this.stompWind < Math.min(0.18, recover * 0.5) ? 2 : 3;
        }
        break;
      }
      case 'roar': move = 'special'; break;
    }
    this.view.poseKey = move ? poseAnim(this.view.baseKey, move) : null;
    this.view.poseFrame = this.view.poseKey ? frame : null;
  }

  // ---------------------------------------------------------------- 主循环

  think(dt) {
    // 炸弹自己计时（和 Boss 一样，顿帧时暂停）
    for (const b of this.bombs) b.update(dt);
    if (this.bombs.some((b) => b.done)) this.bombs = this.bombs.filter((b) => !b.done);

    const p = this.player;
    this.seeThrough(p);
    if (p.dead) { this.stop(); return; }
    this.t -= dt;
    switch (this.state) {
      case 'gap': this.thinkGap(dt); break;
      case 'roar': this.stop(); if (this.t <= 0) this.endRoar(); break;
      case 'chargeWind': this.thinkChargeWind(); break;
      case 'chargeGo': this.thinkChargeGo(dt); break;
      case 'stun': this.stop(); this.drawStars(); if (this.t <= 0) this.enterGap(); break;
      case 'recover':
      case 'bomb': this.stop(); this.faceX = Math.cos(this.angleToPlayer()); if (this.t <= 0) this.enterGap(); break;
      case 'stomp': this.thinkStomp(dt); break;
      default: this.enterGap(this.cfg.firstDelay); // 'idle'（出生刚结束）
    }
  }

  /** 进入招式间隔。sec 不传 = 按阶段的 gap */
  enterGap(sec) {
    this.clearPose();
    this.state = 'gap';
    this.t = sec ?? (this.enraged ? this.cfg.gapEnraged : this.cfg.gap);
    if (this.pendingRoar) this.startRoar();
  }

  thinkGap() {
    const c = this.cfg;
    // 主动逼近到walkStopDist，进入nearDist后才选践踏。
    if (c.walkSpd > 0 && this.distToPlayer() > cells(c.walkStopDist)) this.moveToward(this.player.x, this.player.y, c.walkSpd);
    else { this.stop(); this.faceX = Math.cos(this.angleToPlayer()); }
    if (this.t <= 0) this.nextMove();
  }

  /** 近处践踏、远处炸弹（不推进循环），中距离按循环出招 */
  nextMove() {
    const c = this.cfg;
    const stompNear = this.enraged ? c.stompWhenNearEnraged : c.stompWhenNear;
    if (stompNear && this.distToPlayer() <= cells(c.nearDist)) { this.startStomp(); return; }
    if (this.distToPlayer() > cells(c.farDist)) { this.startBomb(); return; }
    const pat = this.enraged ? c.patternEnraged : c.pattern;
    const move = pat[this.pi % pat.length];
    this.pi++;
    if (move === 'charge') this.startCharge();
    else if (move === 'bomb') this.startBomb();
    else if (move === 'stomp') this.startStomp();
    else this.enterGap();
  }

  // ---------------------------------------------------------------- 狂暴

  takeHit(amount, o) {
    if (!this.alive || !this.hittable) return;
    super.takeHit(amount, o);
    bus.emit(EV.BOSS_HP, { hp: Math.max(0, this.hp), maxHp: this.maxHp });
  }

  enrage() {
    if (!this.alive || this.phase === 2) return;
    this.clearPose();
    for (const w of this.warns.slice()) this.removeWarn(w);
    this.chargeOverride = null;
    this.spawnT = 0;
    this.slowT = 0;
    this.slowF = 1;
    this.phase = 2;
    this.view.setTexture(CONFIG.display.boss.textureEnraged);
    bus.emit(EV.BOSS_PHASE, { phase: 2 });
    this.pi = 0;
    this.gapLeft = this.cfg.gapEnraged;
    this.startRoar();
  }

  startRoar() {
    if (this.state === 'gap') this.gapLeft = Math.max(0, this.t);
    this.pendingRoar = false;
    this.state = 'roar';
    this.hittable = false;
    this.t = this.cfg.enrageRoar;
    this.stop();
    this.view.jitter = 4;
    this.view.setBaseTint(0xff7a7a);
    this.view.squash(poseAnim(this.view.baseKey, 'special') ? 1.06 : 1.25, poseAnim(this.view.baseKey, 'special') ? 0.96 : 0.8, 260);
    shake(this.scene, 0.5, 450);
    burst(this.scene, this.x, this.y - this.radius, 0xb04aff, 18);
    floatText(this.scene, this.x, this.y - cells(CONFIG.display.boss.canvas) * 0.75, 'ENRAGED!', '#ff6a5a');
    bossSfx.roar();
  }

  endRoar() {
    this.clearPose();
    this.hittable = true;
    this.state = 'gap';
    this.t = Math.min(this.gapLeft || this.cfg.gapEnraged, this.cfg.gapEnraged);
  }

  // ---------------------------------------------------------------- 冲撞

  /**
   * 开始蓄力冲撞。
   * @param {object|null} override 覆盖 cfg.charge 的部分字段（践踏后的追击冲撞用），不传就是普通冲撞
   */
  startCharge(override = null) {
    this.chargeOverride = override;
    const c = this.chargeCfg;
    this.state = 'chargeWind';
    this.windup = this.enraged ? c.windupEnraged : c.windup;
    this.t = this.windup;
    this.stop();
    // 方向在蓄力开始时锁定
    this.dir = this.angleToPlayer();
    this.faceX = Math.cos(this.dir);
    this.hitDone = false;
    const len = this.chargeLength(this.dir);
    const ex = this.x + Math.cos(this.dir) * len, ey = this.y + Math.sin(this.dir) * len;
    // 提示条宽度 = Boss 碰撞直径，正好是会被撞到的范围
    this.chargeWarn = this.addWarn(telegraphLine(this.scene, this.x, this.y, ex, ey, this.radius * 2, this.windup));
    bossSfx.chargeWindup(this.windup);
  }

  /** 沿 dir 冲多远会停：撞到可活动范围边界或冲满 maxDist */
  chargeLength(dir) {
    const b = this.ctx.room.bounds, r = this.radius, x = this.x, y = this.y;
    const cx = Math.cos(dir), cy = Math.sin(dir);
    let L = cells(this.chargeCfg.maxDist);
    if (cx > 1e-6) L = Math.min(L, (b.right - r - x) / cx);
    else if (cx < -1e-6) L = Math.min(L, (b.left + r - x) / cx);
    if (cy > 1e-6) L = Math.min(L, (b.bottom - r - y) / cy);
    else if (cy < -1e-6) L = Math.min(L, (b.top + r - y) / cy);
    return Math.max(0, L);
  }

  thinkChargeWind() {
    this.stop();
    this.scene.tweens.killTweensOf(this.view); // 蓄力时自己控制挤压，不让受击挤压打断
    const k = 1 - Math.max(0, this.t) / this.windup;
    const squash = poseAnim(this.view.baseKey, 'charge') ? 0.03 : 0.08;
    this.view.setBaseTint(redTint(0.3 + 0.7 * k));
    this.view.jitter = 1 + 3 * k;
    // 往后缩一点蓄力
    this.view.fxScaleX = 1 + squash * k;
    this.view.fxScaleY = 1 - squash * k;
    if (this.t <= 0) {
      this.removeWarn(this.chargeWarn);
      this.chargeWarn = null;
      this.state = 'chargeGo';
      this.travel = 0;
      this.lastX = this.x;
      this.lastY = this.y;
      const c = this.chargeCfg, spd = this.enraged ? c.spdEnraged : c.spd;
      this.chargeSpd = spd;
      this.t = c.maxDist / spd + 0.6; // 保险：卡住了也会停
      this.view.jitter = 0;
      this.view.fxScaleX = 1;
      this.view.fxScaleY = 1;
      this.view.setBaseTint(0xff9a9a);
      bossSfx.chargeGo();
    }
  }

  thinkChargeGo(dt) {
    const c = this.chargeCfg, p = this.player;
    this.travel += Math.hypot(this.x - this.lastX, this.y - this.lastY);
    this.lastX = this.x;
    this.lastY = this.y;
    // 冲撞中碰到玩家扣血，一次冲撞只打一次（无敌帧、god 模式下也算撞到）
    if (!this.hitDone && this.distToPlayer() < this.radius + p.radius) {
      this.hitDone = true;
      this.hurtPlayer(c.dmg);
    }
    const blk = this.body.body.blocked, cx = Math.cos(this.dir), cy = Math.sin(this.dir);
    const hitWall = this.travel > 4 && ((blk.left && cx < -0.1) || (blk.right && cx > 0.1) || (blk.up && cy < -0.1) || (blk.down && cy > 0.1));
    if (hitWall || this.travel >= cells(c.maxDist) || this.t <= 0) { this.endCharge(hitWall); return; }
    this.moveAngle(this.dir, this.chargeSpd);
    // 身后扬起尘土
    this.dustT -= dt;
    if (this.dustT <= 0) { this.dustT = 0.05; this.dust(this.x - cx * this.radius, this.y + this.radius * 0.8 - cy * this.radius); }
  }

  endCharge(hitWall) {
    const c = this.chargeCfg;      // 先取合并后的参数（recover / missStun 也可能被覆盖）
    this.chargeOverride = null;    // 这一招收尾，下一次冲撞恢复普通参数
    this.stop();
    this.view.setBaseTint(null);
    if (hitWall) {
      shake(this.scene, 0.3, 160);
      this.view.squash(0.8, 1.15, 200);
      burst(this.scene, this.x + Math.cos(this.dir) * this.radius, this.y + Math.sin(this.dir) * this.radius, 0x8a6a4a, 8);
      bossSfx.thud();
    }
    if (this.hitDone) { this.state = 'recover'; this.t = c.recover; return; }
    // 没撞到（含撞墙）：原地发呆，狂暴后不停顿
    const stun = this.enraged ? c.missStunEnraged : c.missStun;
    if (stun > 0) { this.state = 'stun'; this.t = stun; this.view.setBaseTint(0xc8c8e8); } else this.enterGap();
  }

  dust(x, y) {
    const s = this.scene.add.ellipse(x, y, 18 + Math.random() * 14, 10 + Math.random() * 6, 0xb59a7a, 0.55).setDepth(y - 1);
    this.scene.tweens.add({ targets: s, scale: 1.8, alpha: 0, y: y - 8, duration: 380, onComplete: () => s.destroy() });
  }

  /** 发呆时头顶转圈的小星星 */
  drawStars() {
    if (!this.stars) this.stars = this.scene.add.graphics();
    const g = this.stars.clear().setDepth(this.y + this.radius + 2);
    const hx = this.x, hy = this.y + this.radius * 0.9 - cells(CONFIG.display.boss.canvas) * 0.78;
    const now = this.scene.time.now / 1000;
    for (let i = 0; i < 3; i++) {
      const a = now * 4 + (i * Math.PI * 2) / 3;
      const sx = hx + Math.cos(a) * 50, sy = hy + Math.sin(a) * 14, r = 9, ri = 4;
      const pts = [];
      for (let j = 0; j < 8; j++) { const b = a * 0.5 + (j * Math.PI) / 4; const rr = j % 2 ? ri : r; pts.push({ x: sx + Math.cos(b) * rr, y: sy + Math.sin(b) * rr }); }
      g.fillStyle(0xffe066, 1).lineStyle(2, 0x1a1020, 1);
      g.fillPoints(pts, true).strokePoints(pts, true);
    }
  }

  // ---------------------------------------------------------------- 砸南瓜

  startBomb() {
    const c = this.cfg.bomb, p = this.player;
    this.state = 'bomb';
    this.t = c.throwTime;
    this.stop();
    this.faceX = Math.cos(this.angleToPlayer());
    const drawn = !!poseAnim(this.view.baseKey, 'bomb');
    this.view.squash(drawn ? 0.98 : 0.88, drawn ? 1.03 : 1.15, 220);
    const n = Math.max(1, Math.floor(this.enraged ? c.countEnraged : c.count));
    const targets = [this.clampToRoom(p.x, p.y)];
    // 第二个预判移动；后续落点检查全部已选点，避免3个以上南瓜重叠。
    const v = p.body.body.velocity;
    const minD = cells(c.spread);
    const baseAngle = Math.hypot(v.x, v.y) > 4 ? Math.atan2(v.y, v.x) : Math.random() * Math.PI * 2;
    for (let i = 1; i < n; i++) {
      const predicted = this.clampToRoom(p.x + v.x * c.lead, p.y + v.y * c.lead);
      const separated = (t) => targets.every((prev) => Math.hypot(t.x - prev.x, t.y - prev.y) >= minD - 0.01);
      let target = separated(predicted) ? predicted : null;
      // 候选先限到房间内再检查间距，房角也能向内分散封路。
      for (let ring = 1; !target && ring <= n + 2; ring++) {
        for (let j = 0; !target && j < 24; j++) {
          const a = baseAngle + j * Math.PI * 2 / 24;
          const candidate = this.clampToRoom(predicted.x + Math.cos(a) * minD * ring, predicted.y + Math.sin(a) * minD * ring);
          if (separated(candidate)) target = candidate;
        }
      }
      if (target) targets.push(target);
    }
    for (const t of targets) this.bombs.push(new PumpkinBomb(this, t.x, t.y));
    bossSfx.bombThrow();
  }

  clampToRoom(x, y) {
    const b = this.ctx.room.bounds, m = cells(0.3);
    return { x: Phaser.Math.Clamp(x, b.left + m, b.right - m), y: Phaser.Math.Clamp(y, b.top + m, b.bottom - m) };
  }

  // ---------------------------------------------------------------- 践踏

  startStomp() {
    const c = this.cfg.stomp;
    this.state = 'stomp';
    this.stopT = 0;
    this.stompWind = this.enraged ? c.windupEnraged : c.windup;
    this.stompAir = Math.min(c.air, this.stompWind * 0.5);
    this.stompHit = false;
    this.stompBlink = null;
    // 追击冲撞的倒计时：砸地那一刻才开始走（见 stompImpact），关闭时给 0 就不会触发
    this.stompFollowT = 0;
    this.t = c.total;
    this.stop();
    this.stompX = this.x;
    this.stompY = this.y;
    this.stompWarn = this.addWarn(telegraphCircle(this.scene, this.x, this.y, cells(c.radius), this.stompWind));
    bossSfx.stompWindup(this.stompWind);
  }

  thinkStomp(dt) {
    const c = this.cfg.stomp, v = this.view;
    const drawn = !!poseAnim(v.baseKey, 'stomp');
    this.stop();
    this.stopT += dt;
    const st = this.stopT, wind = this.stompWind, air = this.stompAir, crouch = wind - air;
    if (st < wind) this.scene.tweens.killTweensOf(v); // 蓄力和跳起时自己控制挤压，不让受击挤压打断
    if (st < crouch) {
      // 下蹲蓄力：越来越扁、越来越红、抖动
      const k = st / crouch;
      v.fxScaleX = 1 + (drawn ? 0.03 : 0.14) * k;
      v.fxScaleY = 1 - (drawn ? 0.04 : 0.2) * k;
      v.fxOffY = 0;
      v.jitter = 1 + 3 * k;
      v.setBaseTint(redTint(0.3 + 0.7 * k));
    } else if (st < wind) {
      // 跳在空中：先升后砸
      const a = (st - crouch) / air;
      const h = a < 0.65 ? Math.sin((a / 0.65) * Math.PI * 0.5) : 1 - ((a - 0.65) / 0.35) ** 2;
      v.fxOffY = -cells(1.4) * h;
      v.fxScaleX = drawn ? 0.98 : 0.88;
      v.fxScaleY = drawn ? 1.02 : 1.15;
      v.jitter = 0;
      // 砸下前圈外再亮一道白边，提醒马上判定
      if (!this.stompBlink) this.stompBlink = this.addWarn(this.blinkRing(this.stompX, this.stompY, cells(c.radius)));
    } else if (!this.stompHit) {
      this.stompImpact();
    }
    // 砸地之前这一招不能结束（total 调得比 windup 小时也不会漏掉砸地这一下）
    if (!this.stompHit) return;
    // 砸完之后紧接着接一个远距离冲撞（惩罚贴脸打法）：计时从砸地那一刻开始，不等这一招收尾。
    // 这里要提前 return：total 可能比「windup + delay」还短（比如 total 1.3、windup 1、delay 0.35），
    // 要是让 total 先到期，这一招就收尾了，追击永远轮不到。
    if (this.stompFollowT > 0) {
      this.stompFollowT -= dt;
      if (this.stompFollowT <= 0) { this.startStompFollow(); return; }
      return;
    }
    if (this.t <= 0) this.enterGap();
  }

  /** 践踏之后立刻朝玩家接一个冲得更远、蓄力更短的冲撞 */
  startStompFollow() {
    const f = this.cfg.stomp.followUp;
    this.stompFollowT = 0;
    this.removeWarn(this.stompWarn);
    this.removeWarn(this.stompBlink);
    this.stompWarn = this.stompBlink = null;
    this.startCharge(f);
  }

  stompImpact() {
    const c = this.cfg.stomp, v = this.view, scene = this.scene, p = this.player;
    this.stompHit = true;
    // 砸地这一刻开始算追击冲撞的起手时间（连招的感觉，不是等这一招收完）
    this.stompFollowT = c.followUp?.enabled ? (c.followUp.delay ?? 0.35) : 0;
    this.removeWarn(this.stompWarn);
    this.removeWarn(this.stompBlink);
    this.stompWarn = this.stompBlink = null;
    v.fxOffY = 0;
    v.jitter = 0;
    v.setBaseTint(null);
    const drawn = !!poseAnim(v.baseKey, 'stomp');
    v.squash(drawn ? 1.06 : 1.35, drawn ? 0.95 : 0.7, 320);
    const R = cells(c.radius), x = this.x, y = this.y;
    if (!p.dead && Math.hypot(p.x - x, p.y - y) - p.radius <= R) p.hurt(this.dmg(c.dmg), x, y);
    shake(scene, 0.8, 380);
    hitstop(scene, 0.06);
    // 图中的圆环占格子约 80%，按这个比例使最大冲击波宽度对应伤害直径。
    const wave = playFx(scene, 'fx_shockwave', x, y, R * 2 / 0.8, { depth: DEPTH.obstacleLow + 2 });
    if (!wave) {
      const flash = scene.add.circle(x, y, R, 0xe83c3c, 0.4).setDepth(DEPTH.obstacleLow + 2);
      scene.tweens.add({ targets: flash, alpha: 0, duration: 300, onComplete: () => flash.destroy() });
      const ring = scene.add.circle(x, y, R * 0.4).setStrokeStyle(6, 0xf3e9dc).setDepth(DEPTH.obstacleLow + 2);
      scene.tweens.add({ targets: ring, radius: R, alpha: 0, duration: 340, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.dust(x + Math.cos(a) * R * 0.6, y + this.radius * 0.8 + Math.sin(a) * R * 0.3);
    }
    burst(scene, x, y + this.radius * 0.8, 0x8a6a4a, 10);
    bossSfx.boom(true);
  }

  /** 白色闪烁外圈（判定前的最后提醒） */
  blinkRing(x, y, r) {
    const g = this.scene.add.graphics().setDepth(DEPTH.obstacleLow + 2);
    const ev = this.scene.time.addEvent({
      delay: 50, loop: true,
      callback: () => { g.clear(); if (Math.floor(this.scene.time.now / 80) % 2 === 0) g.lineStyle(5, 0xffffff, 0.95).strokeCircle(x, y, r); },
    });
    g.lineStyle(5, 0xffffff, 0.95).strokeCircle(x, y, r);
    return { destroy: () => { ev.remove(); g.destroy(); } };
  }

  // ---------------------------------------------------------------- 工具

  addWarn(w) { this.warns.push(w); return w; }
  removeWarn(w) {
    if (!w) return;
    w.destroy();
    this.warns = this.warns.filter((x) => x !== w);
  }

  /** 主角走到 Boss 身后（被大立绘挡住）时把 Boss 变半透明，玩家始终看得见自己 */
  seeThrough(p) {
    const cw = cells(CONFIG.display.boss.canvas), feet = this.y + this.radius * 0.9;
    const behind = Math.abs(p.x - this.x) < cw * 0.32 && p.y < feet && p.y > feet - cw * 0.75;
    this.view.setAlpha(behind ? 0.55 : 1);
  }

  /** 收起蓄力时的抖动、泛红、挤压、星星 */
  clearPose() {
    super.clearPose();
    const v = this.view;
    v.poseKey = null;
    v.poseFrame = null;
    v.jitter = 0;
    v.fxOffY = 0;
    v.fxScaleX = 1;
    v.fxScaleY = 1;
    v.setBaseTint(null);
    if (this.stars) { this.stars.destroy(); this.stars = null; }
  }

  // ---------------------------------------------------------------- 死亡

  onZeroHp() {
    if (this.phase === 1) {
      bus.emit(EV.BOSS_HP, { hp: 0, maxHp: this.maxHp });
      this.hp = this.maxHp * this.cfg.phase2HpRatio;
      this.enrage();
      bus.emit(EV.BOSS_HP, { hp: this.hp, maxHp: this.maxHp });
    } else this.die({ drops: false });
  }

  die() {
    if (!this.alive) return;
    this.deathShow();
    super.die({ drops: false });
    // 房间里其余的怪（2 只骷髅）一起倒下，RoomScene 判定清场 → VICTORY
    for (const e of this.ctx.enemies.slice()) if (e !== this && e.alive) e.die({ drops: false });
  }

  /** 死亡演出：复制一张立绘留在原地，连续爆几次，最后一声大爆炸后放大淡出。总时长 CONFIG.boss.death.time 秒 */
  deathShow() {
    const scene = this.scene, s = this.view.sprite, T = this.cfg.death.time * 1000;
    const x = this.x, y = this.y, cw = cells(CONFIG.display.boss.canvas);
    const deathKey = poseAnim('boss_phase2', 'special');
    const corpse = scene.add.sprite(s.x, s.y, s.texture.key, s.frame.name)
      .setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY).setFlipX(s.flipX).setDepth(s.depth);
    if (deathKey) {
      corpse.setTexture(deathKey, 1).setPosition(x, y + this.radius * 0.9).setScale(this.view.baseScale);
      scene.time.delayedCall(T * 0.22, () => corpse.active && corpse.setFrame(2));
      scene.time.delayedCall(T * 0.44, () => corpse.active && corpse.setFrame(3));
    }
    const deathScaleX = corpse.scaleX, deathScaleY = corpse.scaleY;
    corpse.setTintFill(0xffffff);
    scene.time.delayedCall(90, () => { if (corpse.active) { if (deathKey) corpse.clearTint(); else corpse.setTint(0xff9a7a); } });
    hitstop(scene, 0.15);
    shake(scene, 0.7, 420);
    bossSfx.boom(true);
    const shakeTw = scene.tweens.add({ targets: corpse, x: corpse.x + 5, duration: 45, yoyo: true, repeat: -1 });
    const pops = 6, popEnd = T * 0.7;
    const colors = [0xff8a1f, 0xffd36b, 0xe83c3c];
    for (let i = 0; i < pops; i++) {
      scene.time.delayedCall((i * popEnd) / pops + 60, () => {
        burst(scene, x + Phaser.Math.Between(-50, 50), y - Phaser.Math.Between(0, Math.round(cw * 0.5)), colors[i % 3], 10);
        if (i % 2 === 0) { shake(scene, 0.3, 120); bossSfx.boom(false); }
      });
    }
    scene.time.delayedCall(popEnd, () => {
      shakeTw.stop();
      playFx(scene, 'fx_explosion', x, y - cw * 0.2, cw * 1.25);
      burst(scene, x, y - cw * 0.2, 0xff8a1f, 26);
      burst(scene, x, y - cw * 0.3, 0xffd36b, 18);
      const flash = scene.add.circle(x, y - cw * 0.25, cw * 0.5, 0xfff2c0, 0.8).setDepth(DEPTH.hud - 30);
      scene.tweens.add({ targets: flash, alpha: 0, scale: 1.6, duration: 320, onComplete: () => flash.destroy() });
      shake(scene, 1, 380);
      bossSfx.boom(true);
      if (!corpse.active) return;
      if (!deathKey) corpse.setTintFill(0xffffff);
      scene.tweens.add({
        targets: corpse, scaleX: deathScaleX * (deathKey ? 1 : 1.2), scaleY: deathScaleY * (deathKey ? 1 : 1.2), alpha: 0,
        duration: T - popEnd, ease: 'Cubic.Out', onComplete: () => corpse.destroy(),
      });
    });
  }

  onDestroy() {
    for (const w of this.warns) w.destroy();
    this.warns = [];
    for (const b of this.bombs) b.destroy();
    this.bombs = [];
    if (this.stars) { this.stars.destroy(); this.stars = null; }
  }
}

export default {
  id: 'king',
  create: (scene, x, y, opts) => new PumpkinKing(scene, x, y, opts),
};
