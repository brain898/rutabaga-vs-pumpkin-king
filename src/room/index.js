// 房间：地面、可活动边界、障碍物、出口门、出生点。负责人：子 agent D。
// RoomScene 只调用 buildRoom() 和返回对象上的方法，内部怎么摆、怎么画由 D 决定。
import Phaser from 'phaser';
import { CONFIG, GAME_W, GAME_H, cells } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { setupPickups } from './pickups.js';

/**
 * 搭一个房间。
 * @param {Phaser.Scene} scene RoomScene（scene.ctx 已创建）
 * @param {object} info ROOMS[i]：{ index, level, room, boss, ground, spawns }
 * @returns {RoomApi}
 *
 * @typedef {object} RoomApi
 * @property {{left:number,top:number,right:number,bottom:number}} bounds 可活动范围（像素）
 * @property {{x:number,y:number}} playerStart 主角出生点（像素）
 * @property {() => void} openGate 清场后由 RoomScene 调用
 * @property {(player: object) => boolean} isAtExit 门开着且主角走到门口
 * @property {(minDistFrom: {x:number,y:number}, minDist: number) => {x:number,y:number}} spawnPoint 随机出生点
 * @property {(dt: number) => void} update 每帧调用（掉落物吸附、拾取）
 */
export function buildRoom(scene, info) {
  const R = CONFIG.room, ctx = scene.ctx;
  const bounds = {
    left: cells(R.walls.left), top: cells(R.walls.top),
    right: GAME_W - cells(R.walls.right), bottom: GAME_H - cells(R.walls.bottom),
  };
  scene.physics.world.setBounds(bounds.left, bounds.top, bounds.right - bounds.left, bounds.bottom - bounds.top);

  // 地面：把地面图里栅栏内侧那块拉伸对齐到可活动范围
  const gi = R.groundInterior;
  const gw = (bounds.right - bounds.left) / (gi.x1 - gi.x0), gh = (bounds.bottom - bounds.top) / (gi.y1 - gi.y0);
  scene.add.image(bounds.left - gi.x0 * gw, bounds.top - gi.y0 * gh, tex(scene, info.ground, 'ground_level1'))
    .setOrigin(0, 0).setDisplaySize(gw, gh).setDepth(DEPTH.ground);

  // 障碍物：画面是一张图，碰撞是脚下一块看不见的矩形
  const obstacles = [];
  const layout = info.boss ? CONFIG.bossLayout : CONFIG.layouts[info.index % CONFIG.layouts.length];
  for (const o of layout) {
    const def = CONFIG.obstacles[o.key];
    const x = cells(o.x), y = cells(o.y);
    const img = scene.add.image(x, y, tex(scene, o.key)).setOrigin(0.5, 0.95);
    img.setScale(cells(def.width) / (imageInfo(o.key)?.w || img.width)).setDepth(y);
    const bw = cells(def.body[0]), bh = cells(def.body[1]);
    const zone = scene.add.zone(x, y - bh / 2, bw, bh);
    ctx.groups.solids.add(zone);
    obstacles.push({ key: o.key, x, y, w: bw, h: bh, img, zone });
  }

  // 出口门：上边正中
  const gate = scene.add.image(cells(R.gate.x), bounds.top + 8, tex(scene, 'gate_closed')).setOrigin(0.5, 1);
  const gateScale = cells(R.gate.width) / (imageInfo('gate_closed')?.w || gate.width);
  gate.setScale(gateScale).setDepth(bounds.top);
  let gateOpen = false;

  const pickups = setupPickups(scene);

  return {
    bounds,
    obstacles,
    playerStart: { x: cells(R.playerStart.x), y: cells(R.playerStart.y) },

    openGate() {
      if (gateOpen) return;
      gateOpen = true;
      gate.setTexture(tex(scene, 'gate_open', 'gate_closed'));
      scene.tweens.add({ targets: gate, scaleX: gateScale * 1.08, scaleY: gateScale * 1.08, duration: 120, yoyo: true });
    },

    isAtExit(player) {
      if (!gateOpen) return false;
      return player.y - player.radius <= bounds.top + 6 && Math.abs(player.x - gate.x) < cells(R.gate.width) * 0.35;
    },

    spawnPoint(from, minDist) {
      let best = null;
      for (let i = 0; i < 40; i++) {
        const x = Phaser.Math.Between(bounds.left + 50, bounds.right - 50);
        const y = Phaser.Math.Between(bounds.top + 50, bounds.bottom - 50);
        if (obstacles.some((o) => Math.abs(x - o.x) < o.w / 2 + 40 && Math.abs(y - (o.y - o.h / 2)) < o.h / 2 + 40)) continue;
        best = { x, y };
        if (Phaser.Math.Distance.Between(x, y, from.x, from.y) >= minDist) return best;
      }
      return best || { x: (bounds.left + bounds.right) / 2, y: bounds.top + 80 };
    },

    update(dt) { pickups.update(dt); },
  };
}
