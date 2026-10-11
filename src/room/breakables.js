// 可破坏障碍物（干草捆、木条箱、菜篮、稻草人、炸药南瓜）。实现 Hittable 接口，挨 hits 下碎。负责人：子 agent D。
// 改版 v3：hooks.onHit 返回 true 时这一下不扣耐久（炸药南瓜被点燃）；碎了干什么见 room/obstacle-fx.js。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { bus } from '../core/events.js';
import { sfx } from '../core/sfx.js';
import { groundShadow } from './scenery.js';

const HIT_GUARD = 0.08; // 秒，同一件东西两次受击的最短间隔（防止一次挥砍/穿透弹道连扣好几下）

export class Breakable {
  /**
   * @param {Phaser.Scene} scene
   * @param {{key:string,x:number,y:number}} o x、y：脚底中心（像素）
   * @param {{ onBreak?: (b: Breakable) => void, onHit?: (b: Breakable, opts: object) => boolean }} hooks
   */
  constructor(scene, o, hooks = {}) {
    this.scene = scene;
    this.key = o.key;
    const def = (this.def = CONFIG.obstacles[o.key]);
    this.footX = o.x;
    this.footY = o.y;
    this.w = cells(def.body[0]);
    this.h = cells(def.body[1]);
    // Hittable：坐标是碰撞块中心，半径取半宽
    this.x = o.x;
    this.y = o.y - this.h / 2;
    this.radius = this.w / 2;
    this.hittable = true;
    this.isEnemy = false;
    this.maxHits = def.hits || 2;
    this.hp = this.maxHits;
    this.hooks = hooks;
    this.guard = 0;

    const key = def.texture || o.key;
    const img = (this.img = scene.add.image(o.x, o.y, tex(scene, key)).setOrigin(0.5, 0.95));
    this.baseScale = cells(def.width) / (imageInfo(key)?.w || img.width);
    img.setScale(this.baseScale).setDepth(o.y);
    this.shadow = groundShadow(scene, o.x, o.y, this.w, this.h);

    // 碰撞块：脚下一块看不见的矩形，zone.entity 指回自己
    const zone = (this.zone = scene.add.zone(this.x, this.y, this.w, this.h));
    scene.ctx.groups.breakables.add(zone);
    zone.entity = this;
    scene.ctx.breakables.push(this);
  }

  takeHit(amount, opts = {}) {
    if (!this.hittable) return;
    const now = this.scene.time.now / 1000;
    if (now - this.guard < HIT_GUARD) return;
    this.guard = now;
    if (this.hooks.onHit?.(this, opts)) return;
    this.hp -= 1;
    if (this.hp <= 0) return this.shatter(opts.angle);
    sfx.woodHit(this.x);
    this.react(opts.angle);
  }

  /** 被打中的反应：闪白、顺着受击方向晃一下、掉两三块木屑，伤得越重颜色越暗 */
  react(angle) {
    const s = this.scene, img = this.img;
    img.setTintFill(0xffffff);
    s.time.delayedCall(70, () => {
      if (!img.active) return;
      img.clearTint();
      const hurt = 1 - this.hp / this.maxHits;
      // 打掉一半耐久换成「打坏」的图（美术 v4，`<key>_hit`），有图就不再压暗
      const hitKey = `${this.key}_hit`;
      if (this.hp <= this.maxHits / 2 && img.texture.key !== hitKey && s.textures.exists(hitKey)) img.setTexture(hitKey);
      if (img.texture.key === hitKey) return;
      if (hurt > 0) { const c = Math.round(255 - 60 * hurt); img.setTint(Phaser.Display.Color.GetColor(c, c - 8, c - 18)); }
    });
    const dir = angle === undefined ? (Math.random() < 0.5 ? -1 : 1) : Math.cos(angle) >= 0 ? 1 : -1;
    s.tweens.killTweensOf(img);
    img.setPosition(this.footX, this.footY).setScale(this.baseScale).setAngle(0);
    s.tweens.add({ targets: img, x: this.footX + dir * 5, angle: dir * 4, scaleX: this.baseScale * 1.05, scaleY: this.baseScale * 0.94, duration: 55, yoyo: true, repeat: 1, ease: 'Sine.InOut', onComplete: () => img.active && img.setPosition(this.footX, this.footY).setAngle(0).setScale(this.baseScale) });
    this.chips(this.x, this.y - this.h, 3, 0.6);
  }

  /** 碎片粒子：浅木色小方块往四周飞再淡出 */
  chips(x, y, n, power = 1) {
    const s = this.scene, color = this.def.chip || 0xd9b36b;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = (24 + Math.random() * 40) * power;
      const p = s.add.rectangle(x, y, 5 + Math.random() * 7, 4 + Math.random() * 5, Math.random() < 0.3 ? 0xa86f3c : color).setDepth(this.footY + 2);
      p.setStrokeStyle(2, 0x3b2410).setAngle(Math.random() * 90);
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d * 0.4 + 14, lift = 26 + Math.random() * 18;
      const spin = Phaser.Math.Between(-240, 240), a0 = p.angle;
      s.tweens.addCounter({
        from: 0, to: 1, duration: 480,
        onUpdate: (tw) => {
          const t = tw.getValue();
          p.setPosition(x + dx * t, y + dy * t - 4 * lift * t * (1 - t)).setAngle(a0 + spin * t).setAlpha(t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45);
        },
        onComplete: () => p.destroy(),
      });
    }
  }

  shatter() {
    if (!this.hittable) return;
    this.hittable = false;
    sfx.woodBreak(this.x);
    const s = this.scene, ctx = s.ctx;
    // 先摘掉碰撞块和列表里的自己，物理体立刻消失，主角和怪马上能走过去
    ctx.groups.breakables.remove(this.zone, true, true);
    const i = ctx.breakables.indexOf(this);
    if (i >= 0) ctx.breakables.splice(i, 1);
    // 碎片：一大把木块 + 一圈灰尘
    this.chips(this.x, this.y - this.h, 12, 1.25);
    const puff = s.add.circle(this.x, this.y, this.w * 0.35, 0xe9d7b0, 0.55).setDepth(this.footY + 1);
    s.tweens.add({ targets: puff, radius: this.w * 0.9, alpha: 0, duration: 340, ease: 'Cubic.Out', onComplete: () => puff.destroy() });
    // 图本身：压扁散开消失，不留残骸
    s.tweens.add({ targets: this.shadow, alpha: 0, duration: 220, onComplete: () => this.shadow.destroy() });
    s.tweens.killTweensOf(this.img);
    s.tweens.add({ targets: this.img, scaleX: this.baseScale * 1.25, scaleY: this.baseScale * 0.3, alpha: 0, duration: 140, ease: 'Quad.Out', onComplete: () => this.img.destroy() });
    this.hooks.onBreak?.(this);
    bus.emit('room:break', { key: this.key, x: this.x, y: this.y });
  }
}
