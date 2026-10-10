// 角色的画面部分（和物理碰撞体分开）：立绘、脚下阴影、走路动画或弹跳、呼吸、翻转、闪白、挤压拉伸。
// 动画回退规则：清单里有 `${texture}_walk` 就在移动时播放走路动画；没有就用单图 + 代码上下弹跳。站着不动都是单图 + 轻微呼吸缩放。
// 播走路动画时，代码再叠一层和帧同步的起伏、摇摆、落地压扁，并按移动速度调播放快慢。
import Phaser from 'phaser';
import { cells } from '../config/index.js';
import { tex, imageInfo, walkAnim } from './assets.js';

export const DEPTH = { ground: -1000, obstacleLow: -10, shadow: -5, hud: 10000, overlay: 20000 };

/** 走路动画按移动速度变快变慢：3 格/秒时原速，限制在 0.85～1.35 倍 */
const WALK_REF_SPEED = 3;
/** 叠加动作的幅度：起伏（画布边长的比例）、摇摆（弧度，约 3°）、落地压扁 */
const WALK_BOB = 0.035, WALK_SWAY = 0.055, WALK_SQUASH = 0.05;

export class ActorView {
  /**
   * @param {Phaser.Scene} scene
   * @param {{ texture: string, canvas: number, x?: number, y?: number, shadow?: number }} o
   *   texture：清单里的图片 key；canvas：立绘画布在画面上的边长（格）；shadow：阴影宽度（格，0 = 不画）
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
    this.t = Math.random() * 10;
    this.facing = 1;
    this.baseTint = null;
    this.flashUntil = 0;
    this.lying = false;
    /** 抖动幅度（像素），> 0 时每帧随机偏移，用于蓄力、骨头堆快站起来 */
    this.jitter = 0;
  }

  /** 换立绘（例如南瓜王进二阶段），走路动画跟着换 */
  setTexture(key) {
    this.baseKey = key;
    this.texKey = tex(this.scene, key);
    this.walkKey = walkAnim(key);
    const info = imageInfo(this.texKey);
    this.sprite.anims.stop();
    this.sprite.setTexture(this.texKey).setOrigin(0.5, info?.originY ?? 0.97);
    this.baseScale = this.canvasPx / this.sprite.frame.height;
  }

  /** 换走路动画的变体，例如骷髅骨头扔出去后用 'empty'（enemy_skeleton_walk_empty）；没有这个变体就用普通走路动画。'' 换回普通 */
  setWalkVariant(variant) {
    this.walkKey = (variant && walkAnim(this.baseKey, variant)) || walkAnim(this.baseKey);
  }

  /**
   * 每帧调用。x, y = 脚底位置（像素）。
   * @param {number} dt 秒
   * @param {{ moving?: boolean, faceX?: number, speed?: number }} s
   *   faceX：水平朝向（<0 朝左，>0 朝右，0 不变）；speed：移动速度（格/秒），走路动画按它调快慢
   */
  update(x, y, dt, s = {}) {
    this.t += dt;
    if (s.faceX) this.facing = s.faceX < 0 ? -1 : 1;
    let sx = 1, sy = 1, oy = 0, rot = 0;
    if (this.lying) {
      // 躺下后不动
    } else if (s.moving) {
      if (this.walkKey) {
        const anims = this.sprite.anims;
        if (anims.currentAnim?.key !== this.walkKey || !anims.isPlaying) { this.sprite.play(this.walkKey); this.walkT = 0; }
        const rate = s.speed ? Phaser.Math.Clamp(s.speed / WALK_REF_SPEED, 0.85, 1.35) : 1;
        anims.timeScale = rate;
        this.walkT += dt * rate;
        // u = 正在播第几帧（连续值）。一个循环两步：前半抬左脚、落地，后半抬右脚、落地。
        // 叠加和帧同步的起伏（抬脚帧最高、落地帧最低）、落地压扁、左右摇摆，让帧与帧之间也在动
        const n = anims.currentAnim.frames.length, u = this.walkT * anims.currentAnim.frameRate;
        const lift = 0.5 + 0.5 * Math.cos((2 * Math.PI * (u - 0.5)) / (n / 2));
        oy = -lift * this.canvasPx * WALK_BOB;
        sy = 1 - WALK_SQUASH * (1 - lift) + 0.02 * lift;
        sx = 1 + WALK_SQUASH * 0.6 * (1 - lift);
        rot = WALK_SWAY * Math.cos((2 * Math.PI * (u - 0.5)) / n) * this.facing;
      } else {
        // 没有走路动画：上下弹跳，落地时压扁一点，轻微摇摆
        const h = Math.abs(Math.sin(this.t * Math.PI * 4));
        oy = -h * this.canvasPx * 0.07;
        sy = 0.94 + 0.08 * h;
        sx = 1.04 - 0.05 * h;
        rot = WALK_SWAY * 0.6 * Math.sin(this.t * Math.PI * 2) * this.facing;
      }
    } else {
      if (this.sprite.anims.isPlaying) { this.sprite.anims.stop(); this.sprite.setTexture(this.texKey); }
      const b = Math.sin(this.t * Math.PI * 1.6);
      sy = 1 + 0.025 * b;
      sx = 1 - 0.012 * b;
    }
    this.sprite.setFlipX(this.facing < 0);
    const jx = this.jitter ? (Math.random() - 0.5) * 2 * this.jitter : 0;
    this.sprite.setPosition(x + jx, y + oy);
    this.sprite.setScale(this.baseScale * sx * this.fxScaleX, this.baseScale * sy * this.fxScaleY);
    if (!this.lying) this.sprite.setRotation(rot);
    this.sprite.setDepth(y);
    if (this.shadow) this.shadow.setPosition(x, y);
    if (this.flashUntil && this.scene.time.now >= this.flashUntil) { this.flashUntil = 0; this._applyTint(); }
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

  /** 原地躺下（死亡） */
  lieDown() {
    this.lying = true;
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
    if (this.shadow) this.shadow.setVisible(v);
  }

  destroy() {
    this.scene.tweens.killTweensOf(this);
    this.sprite.destroy();
    if (this.shadow) this.shadow.destroy();
  }
}
