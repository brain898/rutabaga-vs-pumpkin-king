// 角色的画面部分（和物理碰撞体分开）：立绘、脚下阴影、走路动画或弹跳、呼吸、翻转、闪白、挤压拉伸。
// 动画回退规则：清单里有 `${texture}_walk` 就在移动时播放走路动画；没有就用单图 + 代码上下弹跳。站着不动都是单图 + 轻微呼吸缩放。
// 方向：按移动方向选正面（_walk）、背面（_walk_up）、侧面（_walk_side，朝左镜像），缺哪个方向就用正面。
// 播走路动画时，代码再叠一层和帧同步的起伏、摇摆、落地压扁，并按移动速度调播放快慢。
// 改版 v3（动作手感，参数在 config/anim.js）：身体顺着移动方向前倾；起步、急停、每一步落脚时身体像果冻一样弹一下；
// 左右换向时横向收窄再展开（翻纸片）；开了 dust 的角色落脚扬土；fxRot 让身体绕中心转（主角翻滚）。
import Phaser from 'phaser';
import { cells, CONFIG } from '../config/index.js';
import { tex, imageInfo, walkAnim, animInfo, attackAnim, attackHand, idleAnim, rollAnim, deathAnim } from './assets.js';
import { playFx } from './fx-anim.js';

export const DEPTH = { ground: -1000, obstacleLow: -10, shadow: -5, hud: 10000, overlay: 20000 };

/** 叠加动作的幅度：起伏（画布边长的比例）、摇摆（弧度，约 3°）、落地压扁。强度按帧数乘 CONFIG.anim.overlay */
const WALK_BOB = 0.035, WALK_SWAY = 0.055, WALK_SQUASH = 0.05;

export class ActorView {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ texture: string, canvas: number, x?: number, y?: number, shadow?: number, dust?: boolean }} o
   *   texture：清单里的图片 key；canvas：立绘画布在画面上的边长（格）；shadow：阴影宽度（格，0 = 不画）；dust：落脚扬土
   */
  constructor(scene, o) {
    this.scene = scene;
    this.canvasPx = cells(o.canvas);
    this.sprite = scene.add.sprite(o.x || 0, o.y || 0, '__DEFAULT');
    this.setTexture(o.texture);
    const sw = cells(o.shadow ?? o.canvas * 0.45);
    this.shadow = sw > 0 ? scene.add.ellipse(o.x || 0, o.y || 0, sw, sw * 0.32, 0x000000, 0.3).setDepth(DEPTH.shadow) : null;
    this.fxScaleX = 1;
    this.fxScaleY = 1;
    this.fxOffX = 0;
    this.fxOffY = 0;
    /** 受击后仰（弧度）和后顿位移（像素），由 recoil() 驱动，和 nudge 的 fxOff 分开，互不覆盖 */
    this.hitRot = 0;
    this.hitOffX = 0;
    this.hitOffY = 0;
    this.t = Math.random() * 10;
    this.facing = 1;
    this.baseTint = null;
    this.flashUntil = 0;
    this.lying = false;
    /** 抖动幅度（像素），> 0 时每帧随机偏移，用于蓄力、骨头堆快站起来 */
    this.jitter = 0;
    /** 当前方向：'down' 正面 / 'up' 背面 / 'side' 侧面（朝左时镜像） */
    this.dir = 'down';
    /** 攻击帧：null = 不在攻击；0～3 = 显示攻击动画的第几帧（由武器的 pose.frame 驱动） */
    this.attackFrame = null;
    /** Boss 招式由状态机指定贴图和帧，优先于走路、待机。 */
    this.poseKey = null;
    this.poseFrame = null;
    /** 绕身体中心的额外旋转（弧度），主角翻滚用；rotPivot 是转动中心离脚底的高度（画布边长的比例） */
    this.fxRot = 0;
    this.rotPivot = 0.42;
    /** 出招时身体跟着武器的位移（像素）和转角（弧度），由主角每帧设置，见 CONFIG.anim.attackLunge */
    this.poseOffX = 0;
    this.poseOffY = 0;
    this.poseRot = 0;
    /** 换帧过渡：第二张立绘显示上一张图，叠在当前图上面淡出（见 CONFIG.anim.blend）。lastFrame 记上一帧显示的是哪张图 */
    this.blend = scene.add.sprite(0, 0, '__DEFAULT').setVisible(false);
    this.blendT = 0;
    this.blendDur = 0;
    this.lastFrame = null;
    /** 翻滚帧（美术 v4）：null = 不在翻滚；0～3 = 显示翻滚动画第几帧（收身、滚 A、滚 B、落地），由 player 按翻滚进度驱动 */
    this.rollFrame = null;
    // 手感层的状态：前倾角、上一帧是否在走、转身计时、果冻弹簧（jy 竖直拉伸量、jv 速度）、走到第几步
    this.lean = 0;
    this.wasMoving = false;
    this.turnT = 0;
    this.jy = 0;
    this.jv = 0;
    this.stepIdx = null;
    this.dust = !!o.dust;
    /** 落脚回调：走路时每落一步调一次 onStep(走路动画的播放倍率)，主角用它放脚步声 */
    this.onStep = null;
    /** 上一次回调时走到的「第几步」（走路相位），null = 没在走路，下一次动起来先算一步 */
    this.lastStep = null;
  }

  /** 换立绘（例如南瓜王进二阶段），走路动画跟着换 */
  setTexture(key) {
    this.baseKey = key;
    this.texKey = tex(this.scene, key);
    this.walkVariant = this.walkVariant || '';
    const info = imageInfo(this.texKey);
    this.sprite.anims.stop();
    this.sprite.setTexture(this.texKey).setOrigin(0.5, info?.originY ?? 0.97);
    this.baseScale = this.canvasPx / this.sprite.frame.height;
  }

  /** 换走路动画的变体，例如骷髅骨头扔出去后用 'empty'（enemy_skeleton_walk_empty）；没有这个变体就用普通走路动画。'' 换回普通 */
  setWalkVariant(variant) {
    this.walkVariant = variant || '';
  }

  /** 当前方向、变体对应的走路动画 key（缺方向时退回正面，见 assets.walkAnim），没有返回 null */
  get walkKey() { return walkAnim(this.baseKey, this.walkVariant, this.dir); }

  /**
   * 每帧调用。x, y = 脚底位置（像素）。
   * @param {number} dt 秒
   * @param {{ moving?: boolean, faceX?: number, speed?: number, dirX?: number, dirY?: number }} s
   *   faceX：水平朝向（<0 朝左，>0 朝右，0 不变）；speed：移动速度（格/秒），走路动画按它调快慢；
   *   dirX, dirY：朝向向量（移动方向，站着时可传朝向目标的方向），决定用正面、背面还是侧面
   */
  update(x, y, dt, s = {}) {
    this.t += dt;
    const A = CONFIG.anim, J = A.jelly;
    const prevFacing = this.facing;
    if (s.faceX) this.facing = s.faceX < 0 ? -1 : 1;
    if (this.facing !== prevFacing && !this.lying && A.turnTime > 0) this.turnT = A.turnTime;
    this.updateDir(s.dirX || 0, s.dirY || 0);
    const moving = !!s.moving;
    // 起步压扁、急停拉长：给果冻弹簧一下
    if (moving !== this.wasMoving && !this.lying) this.jv += (moving ? -1 : 1) * A.startSquash * 18;
    this.wasMoving = moving;
    if (J) {
      this.jv += (-J.stiff * this.jy - J.damp * this.jv) * dt;
      this.jy = Phaser.Math.Clamp(this.jy + this.jv * dt, -J.max, J.max);
    }
    // 前倾：按移动方向的水平分量，平滑过去
    const dl = Math.hypot(s.dirX || 0, s.dirY || 0) || 1;
    const leanGoal = moving && !this.lying ? (A.lean || 0) * ((s.dirX || 0) / dl) : 0;
    this.lean += (leanGoal - this.lean) * Math.min(1, dt * 12);
    let sx = 1, sy = 1, oy = 0, rot = 0;
    const walkKey = this.walkKey;
    const atkKey = this.attackFrame != null ? attackAnim(this.baseKey, this.dir) : null;
    const rollKey = this.rollFrame != null ? rollAnim(this.baseKey) : null;
    if (this.lying) {
      // 躺下后不动
    } else if (this.poseKey && this.poseFrame != null && animInfo(this.poseKey)) {
      const a = this.sprite.anims;
      if (a.isPlaying) a.stop();
      this.walkU = null;
      this.walkInfo = null;
      this.lastStep = null;
      this.stepIdx = null;
      const f = Phaser.Math.Clamp(this.poseFrame, 0, animInfo(this.poseKey).frames - 1);
      if (this.sprite.texture.key !== this.poseKey || this.sprite.frame.name !== f) this.sprite.setTexture(this.poseKey, f);
    } else if (rollKey) {
      // 翻滚帧最优先：停掉别的动画，直接显示那一帧
      const a = this.sprite.anims;
      if (a.isPlaying) a.stop();
      this.walkU = null;
      this.walkInfo = null;
      this.lastStep = null;
      const f = Math.min(this.rollFrame, animInfo(rollKey).frames - 1);
      if (this.sprite.texture.key !== rollKey || this.sprite.frame.name !== f) this.sprite.setTexture(rollKey, f);
    } else if (atkKey) {
      // 攻击帧优先于走路和站立：停掉走路动画，直接显示那一帧（攻击时移动照常，身体保持攻击姿势）
      const a = this.sprite.anims;
      if (a.isPlaying) a.stop();
      this.walkU = null;
      this.walkInfo = null;
      this.lastStep = null;
      const f = Math.min(this.attackFrame, animInfo(atkKey).frames - 1);
      if (this.sprite.texture.key !== atkKey || this.sprite.frame.name !== f) this.sprite.setTexture(atkKey, f);
    } else if (s.moving && walkKey) {
      const anims = this.sprite.anims, info = animInfo(walkKey);
      const A = CONFIG.anim, n = info.frames;
      const rate = s.speed ? Phaser.Math.Clamp(s.speed / A.refSpeed, A.rateMin, A.rateMax) : 1;
      if (anims.currentAnim?.key !== walkKey || !anims.isPlaying) {
        // 换方向时接着当前步伐的相位播，不从头开始
        const prev = this.walkInfo;
        this.walkU = prev && this.walkU != null
          ? info.liftFrame + ((((this.walkU - prev.liftFrame) / prev.frames) % 1 + 1) % 1) * n
          : info.idleFrame;
        this.walkInfo = info;
        this.sprite.play({ key: walkKey, startFrame: Math.floor(this.walkU) % n });
      }
      anims.timeScale = rate;
      this.walkU += dt * rate * anims.currentAnim.frameRate;
      // 每走一步（半个循环）：果冻弹一下，开了 dust 的扬一点土
      const step = Math.floor((this.walkU - info.liftFrame) / (n / 2));
      if (this.stepIdx != null && step !== this.stepIdx) {
        if (J) this.jv -= J.step * 18;
        if (this.dust && A.dust) this.puff(x, y);
      }
      this.stepIdx = step;
      // 落脚声（同学的脚步声）：和上面的果冻、扬土用同一个相位，声音和画面在同一刻
      this.emitStep((this.walkU - info.liftFrame) / (n / 2), rate);
      // 叠加和帧同步的起伏（抬脚最高的帧最高、落地帧最低）、落地压扁、左右摇摆，让帧与帧之间也在动。
      // 强度见 CONFIG.anim.overlay（8 帧动画本身画了起伏，默认不叠加）
      const amp = A.overlayBy?.[this.baseKey] ?? A.overlay[n] ?? (n > 4 ? 0 : 1);
      const lift = 0.5 + 0.5 * Math.cos((2 * Math.PI * (this.walkU - 0.5 - info.liftFrame)) / (n / 2));
      oy = -lift * this.canvasPx * WALK_BOB * amp;
      sy = 1 - WALK_SQUASH * amp * (1 - lift) + 0.02 * amp * lift;
      sx = 1 + WALK_SQUASH * 0.6 * amp * (1 - lift);
      rot = WALK_SWAY * amp * Math.cos((2 * Math.PI * (this.walkU - 0.5 - info.liftFrame)) / n) * this.facing;
    } else if (s.moving) {
      // 没有走路动画：上下弹跳，落地时压扁一点，轻微摇摆。弹跳一次算落一步
      const h = Math.abs(Math.sin(this.t * Math.PI * 4));
      oy = -h * this.canvasPx * 0.07;
      sy = 0.94 + 0.08 * h;
      sx = 1.04 - 0.05 * h;
      rot = WALK_SWAY * 0.6 * Math.sin(this.t * Math.PI * 2) * this.facing;
      const rate = s.speed ? Phaser.Math.Clamp(s.speed / CONFIG.anim.refSpeed, CONFIG.anim.rateMin, CONFIG.anim.rateMax) : 1;
      this.emitStep(this.t * 4, rate);
    } else {
      this.stepIdx = null;
      const idleAnimated = this.showIdle(walkKey);
      // 有待机动画时呼吸已经画在帧里，代码只叠一点
      const b = Math.sin(this.t * Math.PI * 1.6), k = idleAnimated ? 0.35 : 1;
      sy = 1 + 0.025 * b * k;
      sx = 1 - 0.012 * b * k;
    }
    // 手感层叠上去：果冻拉伸（竖着拉长时横着变窄）、转身收窄、前倾
    if (!this.lying) {
      sy *= 1 + this.jy;
      sx *= 1 - this.jy * 0.8;
      rot += this.lean + this.hitRot + this.poseRot;
    }
    if (this.turnT > 0) {
      this.turnT -= dt;
      sx *= 0.3 + 0.7 * Phaser.Math.Clamp(1 - this.turnT / A.turnTime, 0, 1);
    }
    this.sprite.setFlipX(this.facing < 0);
    const jx = this.jitter ? (Math.random() - 0.5) * 2 * this.jitter : 0;
    let px = x + jx + this.fxOffX + this.hitOffX + this.poseOffX, py = y + oy + this.fxOffY + this.hitOffY + this.poseOffY;
    if (this.fxRot) {
      // 绕身体中心转：立绘原点在脚底，把原点挪到「中心转过 fxRot 之后脚底该在的位置」
      const H = this.canvasPx * this.rotPivot;
      px += -Math.sin(this.fxRot) * H;
      py += -H + Math.cos(this.fxRot) * H;
    }
    this.sprite.setPosition(px, py);
    this.sprite.setScale(this.baseScale * sx * this.fxScaleX, this.baseScale * sy * this.fxScaleY);
    if (!this.lying) this.sprite.setRotation(rot + this.fxRot);
    this.sprite.setDepth(y);
    if (this.shadow) this.shadow.setPosition(x, y);
    if (this.flashUntil && this.scene.time.now >= this.flashUntil) { this.flashUntil = 0; this._applyTint(); }
    this.updateBlend(dt);
  }

  /**
   * 换帧过渡：这一帧换了图，就把上一张图放到过渡立绘上，叠在当前图上面从不透明淡到透明；
   * 过渡立绘的位置、缩放、转角、闪白每帧跟着当前图走。转身（左右翻转变了）不过渡，交给翻纸片效果。
   */
  updateBlend(dt) {
    const s = this.sprite, b = this.blend, key = s.texture.key, fr = s.frame.name, last = this.lastFrame;
    this.lastFrame = { key, fr, flip: s.flipX };
    const ms = last && (last.key !== key || last.fr !== fr) && last.flip === s.flipX && !this.lying ? this.blendMs(last.key !== key, key) : 0;
    if (ms > 0) {
      b.setTexture(last.key, last.fr);
      this.blendT = this.blendDur = ms / 1000;
    } else if (this.blendT > 0) this.blendT -= dt;
    if (this.blendT <= 0 || this.lying || !s.visible) { b.setVisible(false); return; }
    b.setVisible(true).setPosition(s.x, s.y).setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY)
      .setRotation(s.rotation).setFlipX(s.flipX).setDepth(s.depth + 0.01).setAlpha(s.alpha * (this.blendT / this.blendDur));
    if (s.tintFill) b.setTintFill(s.tintTopLeft);
    else if (s.isTinted) b.setTint(s.tintTopLeft);
    else b.clearTint();
  }

  /** 换到 key 这张图时过渡多久（毫秒）。同一条走路、待机动画往下走一帧按帧时长的比例算，其余按 poseMs */
  blendMs(newSheet, key) {
    const B = CONFIG.anim.blend;
    if (!B) return 0;
    const info = animInfo(key), a = this.sprite.anims;
    const looping = !newSheet && info && (info.kind === 'walk' || info.kind === 'idle') && a.isPlaying && a.currentAnim?.key === key;
    if (!looping) return B.poseMs || 0;
    const frameMs = 1000 / (a.currentAnim.frameRate * (a.timeScale || 1));
    return frameMs * (info.kind === 'idle' ? B.idle || 0 : B.walk?.[info.frames] ?? 0);
  }

  /**
   * 当前攻击帧里手心在世界坐标的位置（武器握把对准这里）。不在攻击、没有攻击动画或这一帧没有手心数据时返回 null。
   * 调用前先 update（要用这一帧的位置、缩放、翻转）。
   */
  handPoint() {
    const key = this.sprite.texture.key, info = animInfo(key);
    if (this.attackFrame == null || !info || info.kind !== 'attack') return null;
    const h = attackHand(key, this.sprite.frame.name);
    if (!h) return null;
    const s = this.sprite, flip = s.flipX ? -1 : 1;
    const lx = (h[0] - s.originX) * s.frame.width * s.scaleX * flip, ly = (h[1] - s.originY) * s.frame.height * s.scaleY;
    const c = Math.cos(s.rotation), sn = Math.sin(s.rotation);
    return { x: s.x + lx * c - ly * sn, y: s.y + lx * sn + ly * c };
  }

  /**
   * 落脚回调：相位每跨过一整步就调一次 onStep(走路动画的播放倍率)。
   * 刚起步（lastStep 为 null）时第一帧就算一步，不然按下方向键要等半拍才有声音。
   */
  emitStep(phase, rate) {
    const step = Math.floor(phase);
    if (this.lastStep === step) return;
    this.lastStep = step;
    this.onStep?.(rate);
  }

  /** 按朝向向量选方向：明显横着走用侧面，明显竖着走用正面/背面，斜着走保持当前方向（避免来回闪） */
  updateDir(dx, dy) {
    if (!dx && !dy) return;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax > ay * 1.2) this.dir = 'side';
    else if (ay > ax * 1.2 || this.dir !== 'side') this.dir = dy < 0 ? 'up' : 'down';
  }

  /** 站着不动：正面有待机动画就循环播（返回 true），没有用站立单图；背面、侧面有动画就用那条动画的站立帧 */
  showIdle(walkKey) {
    const a = this.sprite.anims;
    this.walkU = null;
    this.walkInfo = null;
    this.lastStep = null;   // 停下再走，第一步重新算
    const idle = this.dir === 'down' ? idleAnim(this.baseKey) : null;
    if (idle) {
      if (a.currentAnim?.key !== idle || !a.isPlaying) { this.sprite.play(idle); a.timeScale = 1; }
      return true;
    }
    if (a.isPlaying) a.stop();
    const info = walkKey && this.dir !== 'down' && walkKey.endsWith('_' + this.dir) ? animInfo(walkKey) : null;
    if (info) {
      if (this.sprite.texture.key !== walkKey || this.sprite.frame.name !== info.idleFrame) this.sprite.setTexture(walkKey, info.idleFrame);
    } else if (this.sprite.texture.key !== this.texKey) this.sprite.setTexture(this.texKey);
  }

  /** 落脚扬起的小土团：有尘土特效帧就播一个小的，没有用代码画的圆点 */
  puff(x, y) {
    const sc = this.scene;
    if (sc.anims.exists('fx_dust')) {
      playFx(sc, 'fx_dust', x - this.facing * this.canvasPx * 0.12, y + 2, this.canvasPx * 0.42, { depth: y - 1, alpha: 0.75, origin: [0.5, 0.85], flip: this.facing < 0 });
      return;
    }
    for (let i = 0; i < 2; i++) {
      const c = sc.add.circle(x + (Math.random() - 0.5) * this.canvasPx * 0.3, y - 2, 3 + Math.random() * 3, 0xc9a77a, 0.6).setDepth(y - 1);
      sc.tweens.add({ targets: c, x: c.x + (Math.random() - 0.5) * 20 - this.facing * 8, y: c.y - 4 - Math.random() * 6, scale: 1.7, alpha: 0, duration: 320, ease: 'Quad.Out', onComplete: () => c.destroy() });
    }
  }

  /** 受击闪白 */
  flash(ms = 90) {
    this.flashUntil = this.scene.time.now + ms;
    this.sprite.setTintFill(0xffffff);
  }

  /** 常驻色调（例如被减速染蓝紫、蓄力泛红），null 取消 */
  setBaseTint(color) {
    this.baseTint = color;
    if (!this.flashUntil) this._applyTint();
  }

  _applyTint() {
    if (this.baseTint == null) this.sprite.clearTint();
    else this.sprite.setTint(this.baseTint);
  }

  /** 挤压拉伸：瞬间变成 (sx, sy) 倍，再弹回 1 */
  squash(sx, sy, ms = 140) {
    this.fxScaleX = sx;
    this.fxScaleY = sy;
    this.scene.tweens.add({ targets: this, fxScaleX: 1, fxScaleY: 1, duration: ms, ease: 'Back.Out' });
  }

  /** 往 (dx, dy) 方向顶一下再弹回（像素），挥砍时身体跟着往前送 */
  nudge(dx, dy, ms = 160) {
    this.fxOffX = dx;
    this.fxOffY = dy;
    this.scene.tweens.add({ targets: this, fxOffX: 0, fxOffY: 0, duration: ms, ease: 'Quad.Out' });
  }

  /**
   * 受击反馈：身体顺着 (dirX, dirY)（受击方向，单位向量）往后仰并顿几个像素，再弹回。
   * power 是幅度倍数（重击传大一点），参数见 CONFIG.anim.hitFeel。只动画面，不碰物理。
   */
  recoil(dirX, dirY, power = 1) {
    const H = CONFIG.anim.hitFeel;
    if (!H || this.lying) return;
    this._recoilTween?.stop();
    // 立绘原点在脚底，正角度 = 顺时针 = 头往右倒；受击方向朝右就往右仰
    this.hitRot = (Math.sign(dirX) || this.facing) * Phaser.Math.DegToRad(H.recoilDeg) * power;
    this.hitOffX = dirX * H.recoilPx * power;
    this.hitOffY = dirY * H.recoilPx * power * 0.6;
    this._recoilTween = this.scene.tweens.add({ targets: this, hitRot: 0, hitOffX: 0, hitOffY: 0, duration: H.recoilMs, ease: 'Quad.Out' });
  }

  /**
   * 死亡帧（11/05）：显示死亡四帧的第 f 帧（0 受击、1 倒下、2 躺地、3 灯灭），之后 update 不再换帧、不再转身体。
   * 没有死亡图返回 false（调用方退回 lieDown）
   */
  deathPose(f) {
    const key = deathAnim(this.baseKey);
    if (!key) return false;
    this.lying = true;
    this.blend.setVisible(false);
    this.attackFrame = null;
    this.rollFrame = null;
    this.fxRot = 0;
    this.sprite.anims.stop();
    this.sprite.setRotation(0).setTexture(key, Math.min(f, animInfo(key).frames - 1));
    return true;
  }

  /** 原地躺下（死亡） */
  lieDown() {
    this.lying = true;
    this.blend.setVisible(false);
    this.sprite.anims.stop();
    this.sprite.setTexture(this.texKey);
    this.scene.tweens.add({ targets: this.sprite, angle: 90 * this.facing, duration: 350, ease: 'Bounce.Out' });
  }

  setAlpha(a) {
    this.sprite.setAlpha(a);
    if (this.shadow) this.shadow.setAlpha(a);
  }

  setVisible(v) {
    this.sprite.setVisible(v);
    if (!v) this.blend.setVisible(false);
    if (this.shadow) this.shadow.setVisible(v);
  }

  destroy() {
    this.scene.tweens.killTweensOf(this);
    this.sprite.destroy();
    this.blend.destroy();
    if (this.shadow) this.shadow.destroy();
  }
}
