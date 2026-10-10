// 掉落物：怪物死亡时按概率掉南瓜和心，玩家靠近吸过来，碰到就捡（数值见 config/economy.js，吸附照搬测试机）。
// 负责人：子 agent D（落地弹两下、浮动等表现在这里补）。
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV, listen } from '../core/events.js';
import { tex, imageInfo } from '../core/assets.js';
import { floatText } from '../core/fx.js';

const MAGNET_DIST = 1.3; // 格，测试机同值
const MAGNET_SPEED = 6;  // 格/秒（测试机 360px/s ÷ 60）
const SIZE = 0.45;       // 显示大小（格）

export function setupPickups(scene) {
  const items = [];

  function spawn(kind, x, y) {
    const key = kind === 'pumpkin' ? 'pickup_pumpkin' : 'pickup_heart';
    const img = scene.add.image(x, y, tex(scene, key)).setOrigin(0.5, 0.8);
    img.setScale(cells(SIZE) / (imageInfo(key)?.w || img.width)).setDepth(y);
    scene.tweens.add({ targets: img, y: y - 18, duration: 160, yoyo: true, repeat: 1, ease: 'Quad.Out' });
    items.push({ kind, img, x, y });
  }

  listen(scene, EV.ENEMY_KILLED, (e) => {
    if (!e.drops) return;
    if (Math.random() * 100 < CONFIG.drops.pumpkin) spawn('pumpkin', e.x - 10, e.y);
    if (Math.random() * 100 < CONFIG.drops.heart) spawn('heart', e.x + 12, e.y + 4);
  });

  return {
    items,
    spawn,
    update(dt) {
      const p = scene.ctx.player;
      if (!p || p.dead) return;
      for (const it of items) {
        if (it.got) continue;
        const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy);
        if (d < cells(MAGNET_DIST) && d > 0) {
          it.x += (dx / d) * cells(MAGNET_SPEED) * dt;
          it.y += (dy / d) * cells(MAGNET_SPEED) * dt;
          it.img.setPosition(it.x, it.y).setDepth(it.y);
        }
        if (d < p.radius + 10) {
          it.got = true;
          it.img.destroy();
          if (it.kind === 'pumpkin') {
            run.addPumpkins(1);
            floatText(scene, p.x, p.y - 50, '+1', '#ff9a2e');
            bus.emit(EV.PICKUP, { kind: 'pumpkin', value: 1, x: it.x, y: it.y });
          } else {
            const healed = run.heal(CONFIG.drops.heal);
            floatText(scene, p.x, p.y - 50, '+' + Math.round(healed), '#7fd46b');
            bus.emit(EV.PICKUP, { kind: 'heart', value: healed, x: it.x, y: it.y });
          }
        }
      }
      for (let i = items.length - 1; i >= 0; i--) if (items[i].got) items.splice(i, 1);
    },
  };
}
