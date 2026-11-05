// 掉落物：怪物死亡时按概率掉南瓜和心，玩家靠近吸过来，碰到就捡（数值见 config/economy.js，吸附照搬测试机）。
// 南瓜：抛出落地后再弹两下；心：轻轻上下浮动。可破坏物碎掉时也走 spawn()。
// 负责人：子 agent D。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV, listen } from '../core/events.js';
import { tex, imageInfo } from '../core/assets.js';
import { floatText } from '../core/fx.js';
import { DEPTH } from '../core/actor-view.js';

const MAGNET_DIST = 1.3;   // 格，测试机同值（1.3 × 60px）
const MAGNET_SPEED = 6;    // 格/秒（测试机 360px/s ÷ 60）
const PICK_EXTRA = 10;     // 像素，拾取距离 = 主角半径 + 10（测试机同值）
const SIZE = 0.45;         // 显示大小（格）
const VACUUM_DELAY = 0.7;  // 清场后多少秒，剩下的掉落物自己飞向主角
const VACUUM_SPEED = 9;    // 格/秒
// 南瓜落地的三段弹跳：抛出（高 34px、0.34 秒）、第一下（14px、0.22 秒）、第二下（5px、0.14 秒）
const BOUNCES = [{ h: 34, t: 0.34 }, { h: 14, t: 0.22 }, { h: 5, t: 0.14 }];
const BOUNCE_END = BOUNCES.reduce((a, b) => a + b.t, 0) + 0.12;

export function setupPickups(scene) {
  const items = [];
  let vacuum = false;

  /** 在 (x, y) 掉一个东西。fromX、fromY 是起抛位置，缺省就是落点 */
  function spawn(kind, x, y, fromX = x, fromY = y) {
    const key = kind === 'pumpkin' ? 'pickup_pumpkin' : 'pickup_heart';
    const wb = scene.physics.world.bounds;
    x = Phaser.Math.Clamp(x, wb.x + 20, wb.right - 20);
    y = Phaser.Math.Clamp(y, wb.y + 20, wb.bottom - 14);
    const img = scene.add.image(fromX, fromY, tex(scene, key)).setOrigin(0.5, 0.8);
    const base = cells(SIZE) / (imageInfo(key)?.w || img.width);
    img.setScale(base);
    const shadow = scene.add.ellipse(x, y, cells(0.34), cells(0.11), 0x000000, 0.3).setDepth(DEPTH.shadow);
    const it = { kind, img, shadow, base, x, y, fromX, fromY, t: 0, z: 0 };
    if (kind === 'heart') img.setScale(base * 0.4);
    items.push(it);
    placeItem(it);
    return it;
  }

  /** 当前高度 z（像素，离地多高）：南瓜按三段弹跳算，心做缓慢的上下浮动 */
  function heightOf(it) {
    if (it.kind === 'heart') {
      const k = Math.min(1, it.t / 0.25);
      return 10 * Phaser.Math.Easing.Back.Out(k) + Math.sin(it.t * 3.2) * 4;
    }
    let t = it.t;
    for (const b of BOUNCES) {
      if (t < b.t) { const k = t / b.t; return b.h * 4 * k * (1 - k); }
      t -= b.t;
    }
    return 0;
  }

  /** 南瓜第一段是从死亡位置抛到落点，水平位置也跟着动 */
  function placeItem(it) {
    it.z = heightOf(it);
    let gx = it.x, gy = it.y;
    if (it.kind === 'pumpkin' && it.t < BOUNCES[0].t && !it.moved) {
      const k = it.t / BOUNCES[0].t;
      gx = it.fromX + (it.x - it.fromX) * k;
      gy = it.fromY + (it.y - it.fromY) * k;
    }
    it.img.setPosition(gx, gy - it.z).setDepth(gy);
    it.shadow.setPosition(it.x, it.y);
    const s = Phaser.Math.Clamp(1 - it.z / 80, 0.55, 1);
    it.shadow.setScale(s);
    if (it.kind === 'heart') {
      const k = Math.min(1, it.t / 0.25);
      it.img.setScale(it.base * (0.4 + 0.6 * Phaser.Math.Easing.Back.Out(k)));
    } else if (it.t > BOUNCES[0].t && it.t < BOUNCE_END && it.z < 2) {
      // 每次落地压扁一下
      it.img.setScale(it.base * 1.1, it.base * 0.9);
    } else it.img.setScale(it.base);
  }

  function collect(it, p) {
    it.got = true;
    it.img.destroy();
    it.shadow.destroy();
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

  listen(scene, EV.ENEMY_KILLED, (e) => {
    if (!e.drops) return;
    const r = () => Phaser.Math.Between(-10, 10);
    // 精英房南瓜掉率翻倍（超过 100% 的部分再多掉一个）
    const pc = CONFIG.drops.pumpkin * (run.node?.elite ? CONFIG.route.elitePumpkinMul : 1);
    const n = Math.floor(pc / 100) + (Math.random() * 100 < pc % 100 ? 1 : 0) + (e.enemy?.extraPumpkins || 0);
    for (let k = 0; k < n; k++) spawn('pumpkin', e.x - 20 + r() + k * 18, e.y + 6 + r() / 2, e.x, e.y);
    if (Math.random() * 100 < CONFIG.drops.heart) spawn('heart', e.x + 22 + r(), e.y + 8 + r() / 2, e.x, e.y);
  });
  // 清场后留在地上的掉落物自己飞过来，免得玩家为了捡东西绕路
  listen(scene, EV.ROOM_CLEARED, () => { scene.time.delayedCall(VACUUM_DELAY * 1000, () => { vacuum = true; }); });

  return {
    items,
    spawn,
    update(dt) {
      const p = scene.ctx.player;
      for (const it of items) {
        if (it.got) continue;
        it.t += dt;
        if (p && !p.dead) {
          const dx = p.x - it.x, dy = p.y - it.y, d = Math.hypot(dx, dy);
          if ((d < cells(MAGNET_DIST) || vacuum) && d > 0) {
            const v = cells(vacuum ? VACUUM_SPEED : MAGNET_SPEED) * dt;
            it.x += (dx / d) * Math.min(v, d); it.y += (dy / d) * Math.min(v, d);
            it.moved = true;
          }
          if (d < p.radius + PICK_EXTRA) { collect(it, p); continue; }
        }
        placeItem(it);
      }
      for (let i = items.length - 1; i >= 0; i--) if (items[i].got) items.splice(i, 1);
    },
  };
}
