// 南瓜王（占位版）。负责人：子 agent C，按 v2 第五节把招式做完整。
// 占位版只做到：大体型、慢慢走向玩家、血量低于 20% 换二阶段立绘、发 BOSS_HP / BOSS_PHASE 事件，让第 9 间能打通。
import { CONFIG } from '../config/index.js';
import { bus, EV } from '../core/events.js';
import { Enemy } from '../entities/enemy.js';

export class PumpkinKing extends Enemy {
  constructor(scene, x, y, opts) {
    const cfg = CONFIG.boss, d = CONFIG.display.boss;
    super(scene, x, y, {
      ...opts, type: 'king', hp: cfg.hp, radius: d.radius, texture: d.texture, canvas: d.canvas,
      scaled: cfg.affectedByDifficulty,
    });
    this.phase = 1;
    this.knockbackable = false;
    this.solidToPlayer = false; // 身体接触不扣血，也不互相推挤
    this.showHpBar = false;     // 用顶部的 Boss 血条
    bus.emit(EV.BOSS_HP, { hp: this.hp, maxHp: this.maxHp });
  }

  think() {
    if (this.distToPlayer() > this.radius + this.player.radius + 20) this.moveToward(this.player.x, this.player.y, 1);
    else this.stop();
  }

  takeHit(amount, o) {
    super.takeHit(amount, o);
    bus.emit(EV.BOSS_HP, { hp: Math.max(0, this.hp), maxHp: this.maxHp });
    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * CONFIG.boss.enrageAt) {
      this.phase = 2;
      this.view.setTexture(CONFIG.display.boss.textureEnraged);
      bus.emit(EV.BOSS_PHASE, { phase: 2 });
    }
  }
}

export default {
  id: 'king',
  create: (scene, x, y, opts) => new PumpkinKing(scene, x, y, opts),
};
