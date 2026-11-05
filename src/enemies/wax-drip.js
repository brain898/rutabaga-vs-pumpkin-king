// 蜡滴（第 4 章 The Candle Mill）：追击、预警、冲撞、撞墙眩晕全部沿用僵尸；冲撞停下（冲完、撞墙、被击退打断）时
// 在脚下留一摊蜡池，主角踩进去会变慢（蜡池由 core/affixes.js 的 ctx.dropWax 管理，怪死了蜡池照样留到时间结束）。
import { Zombie } from './zombie.js';

export class WaxDrip extends Zombie {
  constructor(scene, x, y, opts) { super(scene, x, y, opts, 'drip'); }

  endDash() {
    super.endDash();
    this.ctx.dropWax?.(this.x, this.y + this.radius * 0.6, this.cfg.pool);
  }
}

export default {
  id: 'drip',
  create: (scene, x, y, opts) => new WaxDrip(scene, x, y, opts),
};
