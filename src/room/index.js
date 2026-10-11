// 房间：地面、可活动边界、障碍物、出口门、出生点、掉落物。负责人：子 agent D。
// RoomScene 只调用 buildRoom() 和返回对象上的方法，内部怎么摆、怎么画由 D 决定。
import Phaser from 'phaser';
import { CONFIG, GAME_W, GAME_H, RENDER_SCALE, cells } from '../config/index.js';
import { tex, imageInfo, hasImage } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { setupPickups } from './pickups.js';
import { Breakable } from './breakables.js';
import { BREAKABLE_DROPS } from '../config/room.js';

/**
 * 搭一个房间。
 * @param {Phaser.Scene} scene RoomScene（scene.ctx 已创建）
 * @param {object} info ROOMS[i]：{ index, level, room, boss, ground, spawns, levelName }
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

  // ---------- 地面 ----------
  // 把地面图里栅栏内侧那块拉伸对齐到可活动范围。第二、三关的图没出时退回 ground_level1，再叠一层色调区分
  const gi = R.groundInterior;
  const gw = (bounds.right - bounds.left) / (gi.x1 - gi.x0), gh = (bounds.bottom - bounds.top) / (gi.y1 - gi.y0);
  const hasOwnGround = hasImage(scene, info.ground);
  const ground = scene.add.image(bounds.left - gi.x0 * gw, bounds.top - gi.y0 * gh, tex(scene, info.ground, 'ground_level1'))
    .setOrigin(0, 0).setDisplaySize(gw, gh).setDepth(DEPTH.ground);
  if (!hasOwnGround && R.groundTint[info.ground] !== undefined) ground.setTint(R.groundTint[info.ground]);

  // 栅栏柱上的芜菁甘蓝灯：叠一圈暖色光晕，轻轻闪
  const lampKey = hasOwnGround ? info.ground : 'ground_level1';
  for (const [u, v] of R.lamps[lampKey] || []) {
    const lx = bounds.left + (u - gi.x0) * gw, ly = bounds.top + (v - gi.y0) * gh;
    const glow = softGlow(scene, lx, ly, cells(R.lampGlow.radius) * 2, R.lampGlow.color, R.lampGlow.alpha).setDepth(DEPTH.ground + 1);
    scene.tweens.add({
      targets: glow, alpha: R.lampGlow.alpha * 0.6, scale: glow.scaleX * 0.92, duration: 700 + Math.random() * 600,
      yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: Math.random() * 800,
    });
  }

  const pickups = setupPickups(scene);

  // ---------- 障碍物 ----------
  // 打不碎的：画面是一张图，碰撞是脚下一块看不见的矩形。打得碎的：Breakable（hits 下碎，可能掉心或南瓜）
  const obstacles = [];
  const layout = info.boss ? CONFIG.bossLayout : CONFIG.layouts[info.index % CONFIG.layouts.length];
  const drops = BREAKABLE_DROPS;
  for (const o of layout) {
    const def = CONFIG.obstacles[o.key];
    const x = cells(o.x), y = cells(o.y);
    if (!def.solid) {
      const b = new Breakable(scene, { key: o.key, x, y }, {
        onBreak: (br) => {
          if (Math.random() * 100 < drops.pumpkin) pickups.spawn('pumpkin', br.x - 12, br.y + 8, br.x, br.y - br.h);
          if (Math.random() * 100 < drops.heart) pickups.spawn('heart', br.x + 14, br.y + 10, br.x, br.y - br.h);
        },
      });
      obstacles.push({ key: o.key, breakable: b });
      continue;
    }
    const img = scene.add.image(x, y, tex(scene, o.key)).setOrigin(0.5, 0.95);
    img.setScale(cells(def.width) / (imageInfo(o.key)?.w || img.width)).setDepth(y);
    const bw = cells(def.body[0]), bh = cells(def.body[1]);
    const zone = scene.add.zone(x, y - bh / 2, bw, bh);
    ctx.groups.solids.add(zone);
    obstacles.push({ key: o.key, x, y, w: bw, h: bh, img, zone });
  }
  /** 当前所有挡路的东西（打碎的不算）的碰撞矩形，中心坐标 */
  const blockers = () => obstacles
    .filter((o) => !o.breakable || o.breakable.hittable)
    .map((o) => (o.breakable ? { x: o.breakable.x, y: o.breakable.y, w: o.breakable.w, h: o.breakable.h } : { x: o.x, y: o.y - o.h / 2, w: o.w, h: o.h }));

  // ---------- 出口门：上边正中 ----------
  const gx = cells(R.gate.x), gy = bounds.top + 8;
  const gate = scene.add.image(gx, gy, tex(scene, 'gate_closed')).setOrigin(0.5, 1);
  const gateScale = cells(R.gate.width) / (imageInfo('gate_closed')?.w || gate.width);
  gate.setScale(gateScale).setDepth(bounds.top);
  let gateOpen = false;

  function openGateFx() {
    // 开门图叠在关门图上渐显，关门图（藤蔓、锁）渐隐
    const opened = scene.add.image(gx, gy, tex(scene, 'gate_open', 'gate_closed')).setOrigin(0.5, 1)
      .setScale(gateScale).setDepth(bounds.top + 1).setAlpha(0);
    scene.tweens.add({ targets: gate, alpha: 0, scaleX: gateScale * 1.04, duration: 260 });
    scene.tweens.add({ targets: opened, alpha: 1, duration: 260, onComplete: () => gate.destroy() });
    scene.tweens.add({ targets: opened, scaleX: gateScale * 1.06, scaleY: gateScale * 1.06, duration: 140, yoyo: true });

    // 藤蔓碎叶：绿叶和紫刺从门上掉下来
    for (let i = 0; i < 16; i++) {
      const leaf = Math.random() < 0.7;
      const px = gx + Phaser.Math.Between(-cells(R.gate.width) / 2, cells(R.gate.width) / 2), py = gy - Phaser.Math.Between(10, 70);
      const p = scene.add.ellipse(px, py, leaf ? 9 : 5, leaf ? 5 : 9, leaf ? 0x4f9a3a : 0x7a3a8f).setDepth(bounds.top + 2).setAngle(Math.random() * 180);
      scene.tweens.add({
        targets: p, x: px + Phaser.Math.Between(-30, 30), y: py + Phaser.Math.Between(40, 90), angle: p.angle + Phaser.Math.Between(-200, 200),
        alpha: 0, duration: 600 + Math.random() * 400, ease: 'Quad.In', onComplete: () => p.destroy(),
      });
    }
    // 光晕：门后透出暖光，一直轻轻呼吸
    const glow = softGlow(scene, gx, gy - 30, cells(R.gate.width) * 1.5, 0xffc050, 0).setDepth(bounds.top + 2);
    scene.tweens.add({ targets: glow, alpha: 0.55, duration: 300 });
    scene.tweens.add({ targets: glow, scale: glow.scaleX * 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 300 });

    // 提示：门口一对向上的箭头，上下晃，往门里指
    const H = R.gateHint, hy = gy + cells(H.offsetY);
    const arrows = [0, 26].map((dy, i) => scene.add.triangle(gx, hy + dy, 0, 14, 16, 14, 8, 0, H.color, i === 0 ? 1 : 0.55)
      .setStrokeStyle(3, 0x1a1020).setScale(1.6).setDepth(DEPTH.hud - 10));
    scene.tweens.add({ targets: arrows, y: `-=${cells(H.bob)}`, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    arrows.forEach((a) => { a.setAlpha(0); scene.tweens.add({ targets: a, alpha: a.fillAlpha, duration: 300, delay: 250 }); });
  }

  // ---------- 进入新一关时的关卡名 ----------
  if (info.room === 1 && info.levelName) showLevelBanner(scene, info);

  return {
    bounds,
    obstacles,
    pickups,
    playerStart: { x: cells(R.playerStart.x), y: cells(R.playerStart.y) },

    openGate() {
      if (gateOpen) return;
      gateOpen = true;
      openGateFx();
    },

    isAtExit(player) {
      if (!gateOpen) return false;
      return player.y - player.radius <= bounds.top + 6 && Math.abs(player.x - gx) < cells(R.gate.width) * 0.35;
    },

    spawnPoint(from, minDist) {
      const rects = blockers();
      let best = null;
      for (let i = 0; i < 60; i++) {
        const x = Phaser.Math.Between(bounds.left + 50, bounds.right - 50);
        const y = Phaser.Math.Between(bounds.top + 50, bounds.bottom - 50);
        if (rects.some((o) => Math.abs(x - o.x) < o.w / 2 + 40 && Math.abs(y - o.y) < o.h / 2 + 40)) continue;
        best = { x, y };
        if (Phaser.Math.Distance.Between(x, y, from.x, from.y) >= minDist) return best;
      }
      return best || { x: (bounds.left + bounds.right) / 2, y: bounds.top + 80 };
    },

    update(dt) { pickups.update(dt); },
  };
}

/** 柔边光晕：径向渐变贴图（只生成一次）+ 叠加混合 */
function softGlow(scene, x, y, size, color, alpha) {
  if (!scene.textures.exists('room_glow')) {
    const c = scene.textures.createCanvas('room_glow', 128, 128), g = c.context.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.context.fillStyle = g; c.context.fillRect(0, 0, 128, 128); c.refresh();
  }
  return scene.add.image(x, y, 'room_glow').setDisplaySize(size, size).setTint(color).setAlpha(alpha).setBlendMode(Phaser.BlendModes.ADD);
}

/** 屏幕中间短暂显示关卡名（每关第 1 间） */
function showLevelBanner(scene, info) {
  const hold = CONFIG.room.levelBanner.hold;
  const font = 'Trebuchet MS, Verdana, sans-serif';
  const mk = (y, str, size, color, stroke) => scene.add.text(GAME_W / 2, y, str, {
    fontFamily: font, fontSize: size + 'px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: stroke, resolution: RENDER_SCALE,
  }).setOrigin(0.5).setDepth(DEPTH.hud + 500).setAlpha(0);
  const sub = mk(GAME_H / 2 - 54, `LEVEL ${info.level}`, 22, '#ff9a2e', 5);
  const name = mk(GAME_H / 2 - 12, info.levelName, 44, '#f3e9dc', 8);
  const bar = scene.add.rectangle(GAME_W / 2, GAME_H / 2 - 24, GAME_W, 130, 0x120c10, 0).setDepth(DEPTH.hud + 499);
  scene.tweens.add({ targets: bar, fillAlpha: 0.55, duration: 350 });
  scene.tweens.add({ targets: [sub, name], alpha: 1, duration: 350 });
  name.y += 10; scene.tweens.add({ targets: name, y: name.y - 10, duration: 450, ease: 'Cubic.Out' });
  scene.time.delayedCall(350 + hold * 1000, () => {
    scene.tweens.add({ targets: [sub, name], alpha: 0, duration: 500 });
    scene.tweens.add({ targets: bar, fillAlpha: 0, duration: 500, onComplete: () => { sub.destroy(); name.destroy(); bar.destroy(); } });
  });
}
