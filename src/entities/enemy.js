// 怪物基类（公共文件）。小怪（src/enemies/）和南瓜王（src/boss/）都继承它，只需要写 think(dt)。
// 基类负责：碰撞体、画面、出生淡入、受击（闪白、伤害数字、击退、减速、头顶血条）、死亡（碎块、发 ENEMY_KILLED 事件）、
// 逐关变难的血量和攻击倍率。掉落由 room 模块监听 ENEMY_KILLED 处理，怪物自己不管。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { ActorView, DEPTH } from '../core/actor-view.js';
import { damageNumber, burst } from '../core/fx.js';
import { playFx } from '../core/fx-anim.js';

const SPAWN_TIME = 0.5; // 出生淡入 0.5 秒，期间不行动（测试机同值）
const KB_TIME = 0.12;   // 击退持续 0.12 秒（测试机同值）

export class Enemy {
  /**
   * @param {Phaser.Scene} scene RoomScene
   * @param {number} x 像素
   * @param {number} y 像素
   * @param {object} o
   * @param {string} o.type 类型 id（vamp / zomb / witch / skel / king）
   * @param {number} o.hp 基础血量（逐关变难前）
   * @param {number} o.radius 碰撞半径（格）
   * @param {string} o.texture 立绘 key
   * @param {number} o.canvas 立绘显示边长（格）
   * @param {boolean} [o.scaled=true] 是否吃逐关变难倍率
   */
  constructor(scene, x, y, o) {
    this.scene = scene;
    this.ctx = scene.ctx;
    this.type = o.type;
    this.stage = 0;
    this.requestedType = o.requestedType || o.type;
    this.isEnemy = true;
    const scaled = o.scaled !== false;
    this.hpScale = scaled ? run.enemyHpScale() : 1;
    this.atkScale = scaled ? run.enemyAtkScale() : 1;
    this.maxHp = o.hp * this.hpScale;
    this.hp = this.maxHp;
    this.radius = cells(o.radius);

    /** 计入「房间里还有活着的怪」，为 false 时门才可能打开 */
    this.alive = true;
    /** 能不能被打 */
    this.hittable = true;
    /** 玩家能不能把它推开 / 被它挡住（冲刺中的僵尸、南瓜王设为 false） */
    this.solidToPlayer = true;

    // 碰撞体：一个看不见的圆
    const d = this.radius * 2;
    this.body = scene.add.zone(x, y, d, d);
    this.body.entity = this;
    this.ctx.groups.enemies.add(this.body);
    this.body.body.setCircle(this.radius).setCollideWorldBounds(true);

    this.view = new ActorView(scene, { texture: o.texture, canvas: o.canvas, x, y, shadow: (o.radius * 2.6), dust: o.type === 'zomb' });

    this.state = 'spawn';
    this.t = 0;
    this.spawnT = SPAWN_TIME;
    this.kbT = 0;
    this.kbVx = 0;
    this.kbVy = 0;
    this.slowT = 0;
    this.slowF = 1;
    this.faceX = 0;
    this.hpBar = null;
    this.hpBarT = 0;
    this.view.setAlpha(0.3);
    bus.emit(EV.ENEMY_SPAWN, { enemy: this });
  }

  get x() { return this.body.x; }
  get y() { return this.body.y; }
  /**
   * 追打的目标。平时是主角；稻草人嘲讽期间（ctx.decoy，见 room/obstacle-fx.js），范围内的近战怪改打稻草人。
   * 稻草人对象有 x、y、radius、dead、hurt()，和主角一样用。
   */
  get player() {
    const d = this.ctx.decoy;
    if (d && d.active && d.types.includes(this.type) && Math.hypot(d.x - this.x, d.y - this.y) < d.reach) return d;
    return this.ctx.player;
  }
  /** 减速倍率（被法杖打中、在干草雾里、被定身时 < 1），午夜狂暴时再乘加速 */
  get clockBuff() { return this.type === 'king' ? null : CONFIG.midnight.stages[this.stage - 1]; }
  get enraged() { return this.stage === CONFIG.midnight.stages.length; }
  get slowFactor() { return (this.slowT > 0 ? this.slowF : 1) * (this.clockBuff?.spd ?? 1) * (this.affixSpd ?? 1); }
  /** 冷却递减速率：切档立即影响剩余冷却，包括出生时的随机冷却；迅捷词缀再快一些 */
  get cdRate() { return (this.affixCd ?? 1) / (this.clockBuff?.cd ?? 1); }
  /** 怪物弹速倍率，南瓜王和缺省档位保持 1 */
  get projSpd() { return this.clockBuff?.pspd ?? 1; }

  /** 减速 pct%，持续 dur 秒（干草雾、Root Snare 用）。pct = 100 就是定身 */
  applySlow(pct, dur, tint = 0x9a8cff) {
    const f = Phaser.Math.Clamp(1 - pct / 100, 0, 1);
    this.slowF = this.slowT > 0 ? Math.min(this.slowF, f) : f;
    if (this.slowT <= 0) this.view.setBaseTint(tint);
    this.slowT = Math.max(this.slowT, dur);
  }

  /** 午夜狂暴：移速、伤害、出招频率和弹速提高，常驻泛红（见 MIDNIGHT） */
  enrage() {
    this.setClockStage(CONFIG.midnight.stages.length);
  }

  setClockStage(stage) {
    if (this.type === 'king' || stage === this.stage) return;
    this.stage = Phaser.Math.Clamp(stage, 0, CONFIG.midnight.stages.length);
    this.tintWhenNormal = this.clockBuff?.tint ?? null;
    if (this.slowT <= 0) this.view.setBaseTint(this.tintWhenNormal);
    if (this.stage === CONFIG.midnight.stages.length) this.view.squash(1.25, 0.8, 200);
  }

  distToPlayer() { return Phaser.Math.Distance.Between(this.x, this.y, this.player.x, this.player.y); }
  angleToPlayer() { return Math.atan2(this.player.y - this.y, this.player.x - this.x); }
  /** 和玩家身体边缘之间的距离（像素） */
  gapToPlayer() { return this.distToPlayer() - this.radius - this.player.radius; }

  /** 按逐关变难倍率换算后的伤害（午夜狂暴再乘） */
  dmg(base) { return base * this.atkScale * (this.clockBuff?.dmg ?? 1); }
  /** 打玩家一下（自动乘攻击倍率），返回是否真的打中（无敌帧内返回 false） */
  hurtPlayer(base) { return this.player.hurt(this.dmg(base), this.x, this.y); }

  /** 以 speed（格/秒）朝 (x, y) 走，会乘减速倍率 */
  moveToward(x, y, speed) {
    const a = Math.atan2(y - this.y, x - this.x);
    this.moveAngle(a, speed);
  }
  /** 以 speed（格/秒）朝 angle 方向走；特殊移动可指定时钟倍率，仍保留所有减速 */
  moveAngle(angle, speed, clockSpeed = this.clockBuff?.spd ?? 1) {
    const v = cells(speed) * (this.slowT > 0 ? this.slowF : 1) * clockSpeed * (this.affixSpd ?? 1);
    this.body.body.setVelocity(Math.cos(angle) * v, Math.sin(angle) * v);
    this.faceX = Math.cos(angle);
  }
  stop() { this.body.body.setVelocity(0, 0); }

  /** 每帧由 RoomScene 调用 */
  update(dt) {
    if (!this.alive && !this.body.active) return;
    // Keep a surrounded hero visible. Only fade actors drawn in front, leaving
    // their warning circles, health bars and the King's own fade untouched.
    if (this.spawnT <= 0 && this.type !== 'king') {
      const p = this.ctx.player, size = this.view.canvasPx;
      const ahead = this.y + this.radius * 0.9 - (p.y + p.radius);
      const overlap = ahead > 0 && !p.dead
        ? Math.hypot((this.x - p.x) / (size * 0.59), ahead / (size * 0.8)) : 1;
      const alpha = 1 - 0.65 * Phaser.Math.Clamp((1 - overlap) * 2.1, 0, 1);
      const s = this.view.sprite;
      if (alpha !== s.alpha) s.setAlpha(Math.abs(alpha - s.alpha) < 0.01 ? alpha : Phaser.Math.Linear(s.alpha, alpha, Math.min(1, dt * 18)));
    }
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      this.view.setAlpha(1 - (Math.max(0, this.spawnT) / SPAWN_TIME) * 0.7);
      this.stop();
      if (this.spawnT <= 0) { this.state = 'idle'; this.onSpawned(); }
    } else if (this.kbT > 0) {
      this.kbT -= dt;
      this.body.body.setVelocity(this.kbVx, this.kbVy);
    } else {
      if (this.slowT > 0) { this.slowT -= dt; if (this.slowT <= 0) this.view.setBaseTint(this.tintWhenNormal ?? null); }
      if (this.slowT > 0 && this.slowF <= 0) { this.stop(); this.view.update(this.x, this.y + this.radius * 0.9, dt, { moving: false, faceX: this.faceX }); this.updateHpBar(dt); return; }
      this.think(dt);
    }
    if (!this.body.active) return; // think() 里可能已经死了（被反伤、撞上炸药南瓜等），物理体没了
    this.tickPose(dt);
    const v = this.body.body.velocity, spd = Math.hypot(v.x, v.y), moving = spd > 5;
    // 方向：走动时按速度方向，站着时朝向玩家
    const dirX = moving ? v.x : this.player.x - this.x, dirY = moving ? v.y : this.player.y - this.y;
    this.view.update(this.x, this.y + this.radius * 0.9, dt, { moving, faceX: this.faceX, speed: spd / cells(1), dirX, dirY });
    this.updateHpBar(dt);
  }

  /** 出生淡入结束时调用一次，子类可重写 */
  onSpawned() {}

  // ---------- 出招帧（美术 v4） ----------
  // 有 `<贴图>_attack` 动画的怪，出招时显示 4 帧：0 蓄力、1 出手、2 跟进、3 收势（僵尸第 3 帧是撞晕坐地）。
  // 没有出招动画时 ActorView 自动忽略 attackFrame，这几个方法什么都不影响。
  /** 按 [[帧, 秒], ...] 依次显示，播完回到走路 */
  playPose(seq) {
    this.poseSeq = seq.map((s) => [...s]);
    this.view.attackFrame = this.poseSeq[0][0];
  }
  /** 一直停在某一帧（按状态驱动，例如僵尸蓄力），直到 clearPose */
  holdPose(f) { this.poseSeq = null; this.view.attackFrame = f; }
  clearPose() { this.poseSeq = null; this.view.attackFrame = null; }
  get posing() { return !!this.poseSeq; }
  tickPose(dt) {
    const q = this.poseSeq;
    if (!q) return;
    q[0][1] -= dt;
    while (q.length && q[0][1] <= 0) {
      const left = q[0][1];
      q.shift();
      if (q.length) q[0][1] += left;
    }
    if (q.length) this.view.attackFrame = q[0][0];
    else this.clearPose();
  }

  /** 子类实现：每帧的行为（追击、攻击、状态机） */
  think(dt) {}

  /** 被击退时调用（例如冲刺中被打断），子类可重写 */
  onKnockback() {}

  /**
   * 受击。由 core/combat.js 的 hitTarget 调用，一般不需要直接调用。
   * @param {number} amount 最终伤害
   * @param {{ crit?: boolean, angle?: number, kb?: number, slow?: {pct:number,dur:number} }} o
   */
  takeHit(amount, o = {}) {
    if (!this.hittable) return;
    amount *= this.damageTakenMult ?? 1;
    this.hp -= amount;
    this.view.flash();
    this.view.squash(1.15, 0.85);
    // 命中火花（美术 v4）：打在身体上半截，随机转一点角度
    playFx(this.scene, 'fx_hit', this.x + Phaser.Math.Between(-6, 6), this.y - this.radius * 0.9 + Phaser.Math.Between(-6, 6),
      cells(o.crit ? 1.25 : 0.95), { rot: Math.random() * Math.PI });
    // 受击后仰：顺着受击方向（o.angle，从主角指向怪）往后仰一下，重击幅度更大。只动画面，不影响行为
    const HF = CONFIG.anim.hitFeel;
    if (o.angle != null) this.view.recoil(Math.cos(o.angle), Math.sin(o.angle), o.kb >= HF.heavyKb ? HF.heavyMul : 1);
    // 伤害数字：短时间内连续受击就往上错开，不叠在同一个位置
    const now = this.scene.time.now;
    this.numStack = now - (this.numAt ?? -1e9) < HF.numberStackMs ? Math.min(HF.numberStackMax, (this.numStack ?? 0) + 1) : 0;
    this.numAt = now;
    damageNumber(this.scene, this.x, this.y - this.radius - 20 - this.numStack * HF.numberStep, amount, { crit: o.crit });
    if (o.kb > 0 && o.angle != null && this.knockbackable !== false) {
      const kb = o.kb * (this.kbMul ?? 1);
      this.kbT = KB_TIME;
      this.kbVx = (Math.cos(o.angle) * cells(kb)) / KB_TIME;
      this.kbVy = (Math.sin(o.angle) * cells(kb)) / KB_TIME;
      this.onKnockback();
    }
    if (o.slow) this.applySlow(o.slow.pct, o.slow.dur); // 被减速染蓝紫色
    this.hpBarT = 3;
    bus.emit(EV.ENEMY_HURT, { enemy: this, amount, crit: !!o.crit, weapon: o.weapon, angle: o.angle });
    if (this.hp <= 0) this.onZeroHp();
  }

  /** 血量归零时调用。默认直接死；骷髅重写成散架 */
  onZeroHp() { this.die(); }

  /** 死亡：碎块特效、发 ENEMY_KILLED（drops = 是否掉落）、销毁 */
  die({ drops = true } = {}) {
    if (!this.alive) return;
    this.alive = false;
    this.hittable = false;
    run.stats.kills++;
    // 南瓜头碎裂（美术 v4）；没有特效帧时退回代码碎块
    if (playFx(this.scene, 'fx_smash', this.x, this.y - this.radius * 0.6, cells(1.7))) burst(this.scene, this.x, this.y, 0xff8a1f, 5);
    else burst(this.scene, this.x, this.y, 0xff8a1f, 12);
    bus.emit(EV.ENEMY_KILLED, { enemy: this, type: this.type, x: this.x, y: this.y, drops });
    this.destroy();
  }

  updateHpBar(dt) {
    if (this.hpBarT > 0) this.hpBarT -= dt;
    const show = this.hpBarT > 0 && this.hp > 0 && this.showHpBar !== false;
    if (!show) { if (this.hpBar) this.hpBar.setVisible(false); return; }
    if (!this.hpBar) this.hpBar = this.scene.add.graphics();
    const w = Math.max(36, this.radius * 2.4), k = Phaser.Math.Clamp(this.hp / this.maxHp, 0, 1);
    const x = this.x - w / 2, y = this.view.sprite.getTopCenter().y - 8;
    this.hpBar.clear().setVisible(true).setDepth(DEPTH.hud - 3);
    this.hpBar.fillStyle(0x000000, 0.6).fillRect(x - 1, y - 1, w + 2, 7);
    this.hpBar.fillStyle(0xe8586a, 1).fillRect(x, y, w * k, 5);
  }

  destroy() {
    this.alive = false;
    this.hittable = false;
    this.aura?.destroy();
    this.nameTag?.destroy();
    this.onDestroy();
    this.view.destroy();
    if (this.hpBar) this.hpBar.destroy();
    this.body.destroy();
  }

  /** 销毁时调用，子类清理自己的特效、弹道 */
  onDestroy() {}
}
