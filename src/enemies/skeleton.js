// 骷髅：回旋骨头 + 散架重组（v2 第四节，10/10 已拍板）。
// 回旋骨头：保持约 keep 格，前摇后扔骨头，飞 boneRange 格后折返，飞回骷髅「当前」位置；去程回程各能打中玩家一次。
//   骨头回手前不扔第二根，回手后再等 cdAfterCatch 才扔。骨头在外面时骷髅空手走路（setWalkVariant('empty')）。
// 散架：血量第一次归零时变骨头堆（alive 保持 true，门不开，不发 ENEMY_KILLED），pileTime 秒，最后 pileShake 秒抖动；
//   堆着时被打中一下就 die()（正常掉落）；没人补刀就以 reviveHp 血站起来。每只最多重组 maxRevives 次，再归零直接 die()。
//   散架时还在飞的骨头直接消失。骨头堆期间头顶血条隐藏。
// 骨头和障碍物：去程碰到障碍物 / 可破坏物就立刻折返；回程穿过障碍物（否则可能永远飞不回来）。骨头不受边界限制，去程飞出房间也折返。
import { CONFIG, cells } from '../config/index.js';
import { Enemy } from '../entities/enemy.js';
import { sfx } from '../core/sfx.js';
import { steer, makeShot, outOfRoom, deathBurst } from './common.js';

export class Skeleton extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.monsters.skel, d = CONFIG.display.monsters.skel;
    super(scene, x, y, { ...opts, type: 'skel', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas });
    this.cd = 0.6 + Math.random() * 0.8;
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.revives = 0;
    this.bone = null;
  }

  get cfg() { return CONFIG.monsters.skel; }

  think(dt) {
    const c = this.cfg;
    if (this.state === 'pile') return this.thinkPile(dt);
    if (!this.bone) this.cd -= dt * this.cdRate;
    const dist = this.distToPlayer(), a = this.angleToPlayer(), keep = cells(c.keep), band = cells(c.band);
    if (this.state === 'wind') {
      this.stop();
      this.faceX = Math.cos(a);
      this.t -= dt;
      this.holdPose(0); // 骨头举到脑后
      if (this.t <= 0) { this.endWind(); this.throwBone(a); this.playPose([[1, 0.1], [2, 0.18]]); }
      return;
    }
    this.state = 'walk';
    if (!this.posing && this.view.attackFrame != null) this.clearPose(); // 蓄力被打断时放下骨头
    if (dist > keep + band) steer(this, a, c.spd, dt);
    else if (dist < keep - band) steer(this, a + Math.PI, c.spd, dt);
    else {
      steer(this, a + (Math.PI / 2) * this.side, c.spd * 0.6, dt);
      if (Math.random() < dt * 0.4) this.side *= -1;
    }
    if (!this.bone && this.cd <= 0 && dist < cells(c.throwRange)) {
      this.state = 'wind';
      this.t = c.windup;
      this.stop();
      this.view.setBaseTint(0xd8ffb0); // 举起手：泛绿 + 往上拉伸
      this.view.squash(0.92, 1.12, c.windup * 1000);
    }
  }

  endWind() {
    this.state = 'walk';
    this.view.setBaseTint(this.slowT > 0 ? 0x9a8cff : this.tintWhenNormal ?? null);
  }

  throwBone(a) {
    const c = this.cfg, shot = CONFIG.display.monsters.skel.shot, scene = this.scene;
    sfx.boneThrow(this.x);
    const s = makeShot(this, this.x + Math.cos(a) * this.radius, this.y + Math.sin(a) * this.radius, shot);
    // 去程、回程共用加速后的 sp；累计飞行距离仍与原 boneRange 比较，射程不变。
    const sp = cells(c.boneSpd) * this.projSpd, dmg = this.dmg(c.dmg), range = cells(c.boneRange), me = this;
    const glow = scene.add.circle(s.x, s.y, 16, 0x7dff3a, 0.28).setStrokeStyle(2, 0xb6ff7a, 0.5);
    s.body.setVelocity(Math.cos(a) * sp, Math.sin(a) * sp);
    s.phase = 'out';
    let flown = 0, backT = 0, hitOut = false, hitBack = false;
    this.bone = s;
    this.view.setWalkVariant('empty'); // 空手走路
    const finish = (caught) => {
      if (me.bone === s) {
        me.bone = null;
        if (caught && me.state !== 'pile') { me.cd = c.cdAfterCatch; me.view.setWalkVariant(''); me.view.squash(1.1, 0.92, 120); }
      }
      s.destroy();
    };
    s.on('destroy', () => glow.destroy());
    s.tick = (dt) => {
      s.rotation += dt * 18; // 飞行时旋转（测试机 spin）
      s.setDepth(s.y + 20);
      glow.setPosition(s.x, s.y).setDepth(s.y + 19);
      if (s.phase === 'out') {
        flown += sp * dt;
        if (flown >= range || outOfRoom(me, s, 0)) s.phase = 'back';
      }
      if (s.phase === 'back') {
        backT += dt;
        const ang = Math.atan2(me.y - s.y, me.x - s.x); // 追着骷髅「当前」位置
        s.body.setVelocity(Math.cos(ang) * sp, Math.sin(ang) * sp);
        if (Math.hypot(me.x - s.x, me.y - s.y) < me.radius + 8 || backT > 5) finish(true);
      }
    };
    s.onHitPlayer = (player) => {
      if (s.phase === 'out' && !hitOut) { hitOut = true; player.hurt(dmg, s.x, s.y); }
      else if (s.phase === 'back' && !hitBack) { hitBack = true; player.hurt(dmg, s.x, s.y); }
    };
    s.onHitSolid = () => { if (s.phase === 'out') s.phase = 'back'; }; // 去程碰墙折返，回程穿过去
    // 被长剑打掉：骨头直接飞回骷髅手里，路上不再伤人（改版 v3）
    s.onDeflect = () => { s.deflected = true; s.phase = 'back'; hitOut = hitBack = true; glow.setFillStyle(0xffffff, 0.2); };
  }

  /** 血量归零：第一次散架，重组次数用完（或已经是骨头堆）就死 */
  onZeroHp() {
    if (this.state === 'pile' || this.revives >= this.cfg.maxRevives) { this.die(); return; }
    this.revives++;
    this.enterPile();
  }

  enterPile() {
    const c = this.cfg;
    this.clearPose();
    this.removeBone();
    if (this.state === 'wind') this.endWind();
    this.state = 'pile';
    sfx.collapse(this.x);
    this.t = c.pileTime;
    this.kbT = 0;
    this.stop();
    this.showHpBar = false;
    this.solidToPlayer = false; // 骨头堆不挡路
    this.view.setBaseTint(null);
    this.view.setWalkVariant('');
    this.view.setTexture(CONFIG.display.monsters.skel.pileTexture);
    this.view.squash(1.25, 0.7, 220);
    this.view.jitter = 0;
  }

  thinkPile(dt) {
    const c = this.cfg;
    this.stop();
    this.t -= dt;
    this.view.jitter = this.t <= c.pileShake ? 3 : 0; // 最后 1 秒抖动，提醒要站起来了
    if (this.t <= 0) this.revive();
  }

  revive() {
    const c = this.cfg;
    this.hp = c.reviveHp * this.hpScale;
    this.state = 'walk';
    this.cd = c.cdAfterCatch;
    this.showHpBar = true;
    this.hpBarT = 3;
    this.solidToPlayer = true;
    this.view.jitter = 0;
    this.view.setTexture(CONFIG.display.monsters.skel.texture);
    this.view.setBaseTint(this.tintWhenNormal ?? null);
    this.view.squash(0.85, 1.2, 240);
    sfx.rise(this.x);
  }

  /** 骨头堆挨打：任何攻击打中一下就碎（onZeroHp 里 hp 已经 ≤ 0，会走到 die）。骨头堆不吃击退 */
  takeHit(amount, o = {}) {
    if (this.state === 'pile') o = { ...o, kb: 0 };
    super.takeHit(amount, o);
  }

  onKnockback() {
    if (this.state === 'wind') { this.endWind(); this.cd = 0.4; }
  }

  removeBone() {
    if (this.bone) { const b = this.bone; this.bone = null; b.destroy(); }
  }

  die(o) { deathBurst(this); super.die(o); }
  onDestroy() { this.removeBone(); }
}

export default {
  id: 'skel',
  create: (scene, x, y, opts) => new Skeleton(scene, x, y, opts),
};
