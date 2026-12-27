// 房间：地面、可活动边界、障碍物、分岔门、出生点、掉落物、宝箱房和老虎机房。负责人：子 agent D（改版 v3 由主 agent 改）。
// RoomScene 只调用 buildRoom() 和返回对象上的方法，内部怎么摆、怎么画由这里决定。
import Phaser from 'phaser';
import { CONFIG, GAME_W, GAME_H, RENDER_SCALE, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { tex, imageInfo, hasImage } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { DOOR_INFO, doorKind } from '../core/route.js';
import { floatText } from '../core/fx.js';
import { setupPickups } from './pickups.js';
import { Breakable } from './breakables.js';
import { setupObstacleFx } from './obstacle-fx.js';
import { softGlow, groundShadow, scatterDecals, setupNight } from './scenery.js';
import { BREAKABLE_DROPS } from '../config/room.js';
import { touchMode } from '../ui/touch.js';
import { setupInteract, setupRest, setupShop, setupRescue, spawnLoreStone } from './specials.js';

/** 三面墙，门按这个顺序分配 */
const WALLS = ['top', 'left', 'right'];
/** 从某面墙的门出去，下一间从哪一边进来 */
export const ENTRY_OF = { top: 'bottom', left: 'right', right: 'left' };

/**
 * 搭一个房间。
 * @param {Phaser.Scene} scene RoomScene（scene.ctx 已创建）
 * @param {object} info 当前房间节点（run.roomInfo，见 core/route.js）
 * @returns {RoomApi}
 *
 * @typedef {object} RoomApi
 * @property {{left:number,top:number,right:number,bottom:number}} bounds 可活动范围（像素）
 * @property {{x:number,y:number}} playerStart 主角出生点（像素，按进门方向）
 * @property {string[]} freeWalls 这间房能开门的墙（入口那面不开）
 * @property {(options: object[]) => void} setDoors 摆门（下一间的节点数组，最多 freeWalls.length 个），门先锁着，门上标着通向哪
 * @property {() => void} openGate 清场后由 RoomScene 调用，打开所有门
 * @property {(player: object) => number} isAtExit 主角走进了第几扇门（门开着才算），没有返回 -1
 * @property {(minDistFrom: {x:number,y:number}, minDist: number) => {x:number,y:number}} spawnPoint 随机出生点
 * @property {(dt: number) => void} update 每帧调用（掉落物、障碍物效果、宝箱台、老虎机提示）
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
  const hasOwnGround = hasImage(scene, info.ground);
  const groundInfo = imageInfo(hasOwnGround ? info.ground : 'ground_level1');
  const threeSided = groundInfo?.source?.includes('three-sided');
  const integratedGates = groundInfo?.source?.includes('three-sided-gates');
  const gi = (threeSided && R.groundInteriorBy?.[info.ground]) || R.groundInterior;
  let gw = (bounds.right - bounds.left) / (gi.x1 - gi.x0);
  const gh = threeSided ? Math.max(gw * groundInfo.h / groundInfo.w, (GAME_H - bounds.top) / (1 - gi.y0)) : (bounds.bottom - bounds.top) / (gi.y1 - gi.y0);
  if (threeSided) gw = gh * groundInfo.w / groundInfo.h;
  const groundX = threeSided ? (bounds.left + bounds.right - (gi.x0 + gi.x1) * gw) / 2 : bounds.left - gi.x0 * gw;
  const groundY = bounds.top - gi.y0 * gh;
  const ground = scene.add.image(groundX, groundY, tex(scene, info.ground, 'ground_level1'))
    .setOrigin(0, 0).setDisplaySize(gw, gh).setDepth(DEPTH.ground);
  if (!hasOwnGround && R.groundTint[info.ground] !== undefined) ground.setTint(R.groundTint[info.ground]);

  // 栅栏柱上的芜菁甘蓝灯：叠一圈暖色光晕，轻轻闪
  // lights：夜色层上要点亮的光源（美术 v4，见 scenery.js 的 setupNight）
  const lights = [];
  const lampKey = hasOwnGround ? info.ground : 'ground_level1';
  for (const [u, v] of R.lamps[lampKey] || []) {
    const lx = groundX + u * gw, ly = groundY + v * gh;
    lights.push({ x: lx, y: ly, r: cells(R.lampGlow.radius) * 1.15 });
    const glow = softGlow(scene, lx, ly, cells(R.lampGlow.radius) * 2, R.lampGlow.color, R.lampGlow.alpha).setDepth(DEPTH.ground + 1);
    scene.tweens.add({
      targets: glow, alpha: R.lampGlow.alpha * 0.6, scale: glow.scaleX * 0.92, duration: 700 + Math.random() * 600,
      yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: Math.random() * 800,
    });
  }

  const pickups = setupPickups(scene);
  const fx = setupObstacleFx(scene, pickups);

  // ---------- 障碍物 ----------
  // 打不碎的：画面是一张图，碰撞是脚下一块看不见的矩形。打得碎的：Breakable（hits 下碎，kind 决定碎了干什么）
  const obstacles = [];
  const layout = info.boss ? CONFIG.bossLayout : info.type === 'secret' ? [] : pickTemplate(info).obstacles;
  for (const o of layout) {
    const def = CONFIG.obstacles[o.key];
    const x = cells(o.x), y = cells(o.y);
    if (!def.solid) {
      const b = new Breakable(scene, { key: o.key, x, y }, {
        onBreak: (br) => {
          if (fx.onBreak(br)) return; // loot、hay、bomb 等自己处理掉落
          if (Math.random() * 100 < BREAKABLE_DROPS.pumpkin) pickups.spawn('pumpkin', br.x - 12, br.y + 8, br.x, br.y - br.h);
          if (Math.random() * 100 < BREAKABLE_DROPS.heart) pickups.spawn('heart', br.x + 14, br.y + 10, br.x, br.y - br.h);
        },
        onHit: (br) => fx.onHit(br),
      });
      obstacles.push({ key: o.key, breakable: b });
      continue;
    }
    const img = scene.add.image(x, y, tex(scene, o.key)).setOrigin(0.5, 0.95);
    img.setScale(cells(def.width) / (imageInfo(o.key)?.w || img.width)).setDepth(y);
    const bw = cells(def.body[0]), bh = cells(def.body[1]);
    const zone = scene.add.zone(x, y - bh / 2, bw, bh);
    ctx.groups.solids.add(zone);
    const shadow = groundShadow(scene, x, y, bw, bh);
    if (def.light) lights.push({ x: x + cells(def.light[0]), y: y + cells(def.light[1]), r: cells(def.light[2]) });
    obstacles.push({ key: o.key, x, y, w: bw, h: bh, img, zone, shadow });
  }
  /** 当前所有挡路的东西（打碎的不算）的碰撞矩形，中心坐标 */
  const blockers = () => obstacles
    .filter((o) => !o.breakable || o.breakable.hittable)
    .map((o) => (o.breakable ? { x: o.breakable.x, y: o.breakable.y, w: o.breakable.w, h: o.breakable.h } : { x: o.x, y: o.y - o.h / 2, w: o.w, h: o.h }));

  // ---------- 地面贴花、夜色 ----------
  const decals = scatterDecals(scene, bounds, blockers(), [
    ...Object.values(R.doors).map((d) => ({ x: cells(d.x), y: cells(d.y) })),
    ...Object.values(R.entries).map((e) => ({ x: cells(e.x), y: cells(e.y) })),
  ], info);
  const night = setupNight(scene, info, lights);

  // ---------- 门 ----------
  const entry = info.entry || 'bottom';
  const freeWalls = WALLS.filter((w) => w !== entry);
  const gateTop = { x: cells(R.doors.top.x), y: bounds.top + 8 };
  const gateScale = cells(R.gate.width) / (imageInfo('gate_closed')?.w || 384);
  const sideScale = cells(R.sideDoorWidth) / (imageInfo('gate_closed')?.w || 384);
  const sideH = (imageInfo('gate_closed')?.h || 237) * sideScale;
  const groundSideGate = integratedGates && R.groundSideGates?.[info.ground];
  const doorY = groundSideGate ? groundY + groundSideGate.y * gh : cells(R.doors.left.y);
  // 有专门的侧门图（左墙，右墙镜像）就用它；没有就把上门的图转 90°
  const SG = R.sideGate, sideArt = hasImage(scene, 'gate_side_closed') && hasImage(scene, 'gate_side_open');
  const sgScale = cells(SG.height) / (imageInfo('gate_side_closed')?.h || 384);
  const sideGeom = (wall) => sideArt
    ? { x: wall === 'left' ? bounds.left - 4 : bounds.right + 4, y: doorY, rot: 0, ox: wall === 'left' ? SG.postX : 1 - SG.postX, oy: SG.gapY, scale: sgScale, flip: wall === 'right', arrow: wall === 'left' ? Math.PI : 0, art: true }
    : wall === 'left'
      ? { x: bounds.left + sideH / 2 - 4, y: doorY, rot: -Math.PI / 2, ox: 0.5, oy: 0.5, scale: sideScale, arrow: Math.PI }
      : { x: bounds.right - sideH / 2 + 4, y: doorY, rot: Math.PI / 2, ox: 0.5, oy: 0.5, scale: sideScale, arrow: 0 };
  /** 主角在门洞多大范围内碰到侧墙算进门（像素，离门中心） */
  const sideReach = groundSideGate ? groundSideGate.gap * gh / 2 : sideArt ? cells(SG.gap) / 2 : cells(R.sideDoorWidth) * 0.35;
  /** 每面墙的门：画在哪、怎么转、主角走到哪算进门 */
  const doorGeom = {
    top: { x: gateTop.x, y: gateTop.y, rot: 0, ox: 0.5, oy: 1, scale: gateScale, arrow: -Math.PI / 2 },
    left: sideGeom('left'),
    right: sideGeom('right'),
  };
  /** @type {{ wall: string, node: object, img: Phaser.GameObjects.Image, badge: any }[]} */
  const doors = [];
  let gateOpen = false;

  function drawGate(wall, closed) {
    const g = doorGeom[wall];
    const key = g.art ? (closed ? 'gate_side_closed' : 'gate_side_open') : closed ? 'gate_closed' : 'gate_open';
    // 侧门图按下面那根柱子的底排深度，主角站在门前能挡住它
    const depth = wall === 'top' ? bounds.top : g.art ? g.y + cells(SG.height) * (1 - SG.gapY) : g.y - 40;
    // 新背景自带完整门柱和贯通地面，开门后直接露出门洞，避免旧贴图重复叠柱子。
    if (integratedGates && !closed) return scene.add.rectangle(g.x, g.y, 1, 1, 0x000000, 0).setDepth(depth);
    return scene.add.image(g.x, g.y, tex(scene, key, 'gate_closed'))
      .setOrigin(g.ox, g.oy).setScale(g.scale).setRotation(g.rot).setFlipX(!!g.flip).setDepth(depth);
  }

  // 上方地面图里本来就有一个缺口：没有上门时用一扇锁死的门盖住
  let topSeal = null;
  function sealTop() {
    if (topSeal || doors.some((d) => d.wall === 'top')) return;
    topSeal = drawGate('top', true).setTint(0x8a7a80);
  }

  function setDoors(options) {
    const walls = options.length === 1 && freeWalls.includes('top') ? ['top'] : freeWalls.slice(0, options.length);
    // 两扇门且有上门时，用上 + 一侧，看起来更像岔路
    if (options.length === 2 && freeWalls.length === 3) walls.splice(0, 2, 'left', 'right');
    options.forEach((node, i) => {
      const wall = walls[i];
      if (!wall) return;
      const img = drawGate(wall, true);
      const badge = doorBadge(scene, wall, doorGeom[wall], node, bounds);
      doors.push({ wall, node, img, badge });
    });
    sealTop();
  }

  function openDoorFx(d) {
    const g = doorGeom[d.wall];
    // 侧门：先用泥地色盖住门洞里那段栅栏，看起来真的打开了
    if (g.art && !integratedGates) {
      // 只盖栅栏那一窄条（柱子中线左右各 15 像素），外面的草地不动
      const gap = cells(SG.gap), w = 30;
      const patch = scene.add.graphics().setDepth(DEPTH.ground + 2).setAlpha(0);
      patch.fillStyle(SG.dirt, 1).fillRoundedRect(g.x - w / 2 + (d.wall === 'left' ? 4 : -4), g.y - gap / 2, w, gap, 8);
      scene.tweens.add({ targets: patch, alpha: 1, duration: 260 });
    }
    const opened = drawGate(d.wall, false).setAlpha(0), old = d.img;
    opened.setDepth(old.depth + 1);
    scene.tweens.add({ targets: old, alpha: 0, duration: 260, onComplete: () => old.destroy() });
    scene.tweens.add({ targets: opened, alpha: 1, duration: 260 });
    scene.tweens.add({ targets: opened, scaleX: g.scale * 1.06, scaleY: g.scale * 1.06, duration: 140, yoyo: true, onComplete: () => opened.setScale(g.scale) });
    d.img = opened;

    // 藤蔓碎叶：绿叶和紫刺从门上掉下来
    const span = cells(d.wall === 'top' ? R.gate.width : R.sideDoorWidth) / 2;
    for (let i = 0; i < 14; i++) {
      const leaf = Math.random() < 0.7;
      const along = Phaser.Math.Between(-span, span);
      const px = d.wall === 'top' ? g.x + along : g.x, py = d.wall === 'top' ? g.y - Phaser.Math.Between(10, 70) : g.y + along;
      const p = scene.add.ellipse(px, py, leaf ? 9 : 5, leaf ? 5 : 9, leaf ? 0x4f9a3a : 0x7a3a8f).setDepth(DEPTH.hud - 30).setAngle(Math.random() * 180);
      scene.tweens.add({
        targets: p, x: px + Phaser.Math.Between(-30, 30), y: py + Phaser.Math.Between(40, 90), angle: p.angle + Phaser.Math.Between(-200, 200),
        alpha: 0, duration: 600 + Math.random() * 400, ease: 'Quad.In', onComplete: () => p.destroy(),
      });
    }
    // 光晕：门后透出暖光，一直轻轻呼吸
    const gx = d.wall === 'top' ? g.x : g.x, gy = d.wall === 'top' ? g.y - 30 : g.y;
    const glow = softGlow(scene, gx, gy, cells(R.gate.width) * 1.5, 0xffc050, 0).setDepth(DEPTH.hud - 31);
    scene.tweens.add({ targets: glow, alpha: 0.55, duration: 300 });
    scene.tweens.add({ targets: glow, scale: glow.scaleX * 1.12, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: 300 });

    // 提示：门口一对指向门的箭头，前后晃
    const H = R.gateHint, dir = g.arrow, back = cells(H.offsetY);
    const ax = d.wall === 'top' ? g.x : d.wall === 'left' ? bounds.left + back + 10 : bounds.right - back - 10;
    const ay = d.wall === 'top' ? g.y + back : g.y + cells(0.95);
    const arrows = [0, 26].map((k, i) => scene.add.triangle(ax - Math.cos(dir) * k, ay - Math.sin(dir) * k, 0, 14, 16, 14, 8, 0, H.color, i === 0 ? 1 : 0.55)
      .setStrokeStyle(3, 0x1a1020).setScale(1.6).setRotation(dir + Math.PI / 2).setDepth(DEPTH.hud - 10).setAlpha(0));
    scene.tweens.add({ targets: arrows, x: `+=${Math.cos(dir) * cells(H.bob)}`, y: `+=${Math.sin(dir) * cells(H.bob)}`, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    arrows.forEach((a, i) => scene.tweens.add({ targets: a, alpha: i === 0 ? 1 : 0.55, duration: 300, delay: 250 }));
    d.badge?.light();
  }

  // ---------- 宝箱房、老虎机房、篝火、商店、救援 ----------
  const interact = setupInteract(scene);
  const special = info.type === 'treasure' ? setupTreasure(scene, bounds)
    : info.type === 'slots' ? setupSlots(scene, ctx)
    : info.type === 'rest' ? setupRest(scene, interact)
    : info.type === 'shop' ? setupShop(scene, interact)
    : info.type === 'rescue' ? setupRescue(scene)
    : info.type === 'secret' ? setupArmory(scene, ctx, bounds) : null;

  // ---------- 教学提示（每局第一间） ----------
  const hint = info.layout === 'tutorial' && info.level === 1 && !run.clockVisible ? floorHints(scene) : null;

  const entryPos = R.entries[entry] || R.entries.bottom;

  return {
    bounds,
    obstacles,
    decals,
    night,
    pickups,
    freeWalls,
    special,
    playerStart: { x: cells(entryPos.x), y: groundSideGate && (entry === 'left' || entry === 'right') ? doorY : cells(entryPos.y) },

    setDoors,

    openGate() {
      if (gateOpen) return;
      gateOpen = true;
      doors.forEach(openDoorFx);
    },

    isAtExit(player) {
      if (!gateOpen) return -1;
      const r = player.radius;
      return doors.findIndex((d) => {
        if (d.wall === 'top') return player.y - r <= bounds.top + 6 && Math.abs(player.x - gateTop.x) < cells(R.gate.width) * 0.35;
        if (Math.abs(player.y - doorY) > sideReach) return false;
        return d.wall === 'left' ? player.x - r <= bounds.left + 6 : player.x + r >= bounds.right - 6;
      });
    },

    /** 第 i 扇门通向哪、在哪面墙 */
    door(i) { return doors[i]; },
    /** 门开了没有 */
    get isOpen() { return gateOpen; },

    /** 清场后冒出一块刻字石（第 idx 段刻字），读的时候调 onRead */
    spawnLore(idx, onRead) {
      const p = ctx.player;
      const pos = this.spawnPoint({ x: p.x, y: p.y }, cells(2));
      spawnLoreStone(scene, interact, pos, onRead);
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

    update(dt) {
      hint?.(dt);
      pickups.update(dt);
      fx.update(dt);
      special?.update(dt);
      if (interact.size) interact.update();
      night.update(dt);
    },
  };
}

/** 按这间刷的怪抽一个房间模板（见 config/room.js 的 TEMPLATES），不和上一间重复 */
let lastTemplate = null;
function pickTemplate(info) {
  const T = CONFIG.templates;
  if (info.layout && T[info.layout]) return (lastTemplate = info.layout, T[info.layout]);
  if (!info.fight) return T.calm;
  // 救援房中间放笼子，守门首领体型大：都只在四个角摆东西
  if (info.type === 'rescue' || info.type === 'guard') return T.open;
  const s = info.spawns || {}, n = Object.values(s).reduce((a, b) => a + b, 0);
  const want = new Set();
  if (s.zomb) want.add('zomb');
  if (s.witch || s.skel) want.add('ranged');
  if ((s.vamp || 0) >= 3 || n >= 5) want.add('swarm');
  const names = Object.keys(T).filter((k) => k !== lastTemplate && T[k].tags.some((t) => want.has(t)));
  const pool = names.length ? names : Object.keys(T).filter((k) => k !== lastTemplate && T[k].tags.includes('any'));
  // 匹配的模板和通用模板混着抽，匹配的权重 2
  const weighted = [...pool.flatMap((k) => [k, k]), ...Object.keys(T).filter((k) => k !== lastTemplate && T[k].tags.includes('any') && !pool.includes(k))];
  lastTemplate = weighted[Math.floor(Math.random() * weighted.length)];
  return T[lastTemplate];
}

/** 门上的牌子：图标 + 文字，告诉玩家这扇门通向什么房间 */
function doorBadge(scene, wall, g, node, bounds) {
  const k = doorKind(node), d = DOOR_INFO[k] || DOOR_INFO.combat;
  // 上门的牌子放在门右边（门正下方要留给箭头），侧门的牌子放在门上方
  const x = wall === 'top' ? g.x + cells(2.1) : wall === 'left' ? bounds.left + 64 : bounds.right - 64;
  const y = wall === 'top' ? bounds.top + 22 : g.art ? g.y - cells(CONFIG.room.sideGate.height) * CONFIG.room.sideGate.gapY - 26 : g.y - cells(1.55);
  const label = k === 'descend' ? `NEXT: ${node.levelName}` : d.label;
  const t = scene.add.text(0, 14, label, {
    fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '12px', fontStyle: 'bold', color: d.color,
    stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE, align: 'center', wordWrap: { width: 120 },
  }).setOrigin(0.5, 0);
  // 救援门的图标用这一关伙伴的立绘
  const friend = k === 'rescue' ? CONFIG.story.CAST[CONFIG.story.RESCUES[node.level - 1]?.friend] : null;
  const key = tex(scene, friend?.portrait || d.icon, d.icon, 'pickup_pumpkin');
  const ic = scene.add.image(0, 0, key);
  const info = imageInfo(key) || { w: ic.width, h: ic.height };
  ic.setScale(30 / Math.max(info.w, info.h));
  if (k === 'elite' || k === 'guard') ic.setTint(0xff8a8a);
  const w = Math.max(54, t.width + 14), h = 34 + t.height;
  // 木牌（美术 v4）：宝箱、老虎机挂金钉木牌，精英、守卫、Boss 挂裂开的荆棘木牌，其余挂普通木牌。
  // 木牌图上方 SIGN_ROPE 是挂绳，下面是板子；板子盖住图标和文字那一块。没有图时退回深色圆角框
  const signKey = k === 'treasure' || k === 'slots' ? 'sign_treasure' : k === 'elite' || k === 'guard' || k === 'boss' ? 'sign_elite' : 'sign_plain';
  let bg;
  if (hasImage(scene, signKey)) {
    const SIGN_ROPE = 0.24, bw = w + 30, bh = h + 14;
    bg = scene.add.image(0, -20 + h / 2, signKey).setOrigin(0.5, SIGN_ROPE + (1 - SIGN_ROPE) / 2)
      .setDisplaySize(bw, bh / (1 - SIGN_ROPE));
  } else {
    bg = scene.add.graphics();
    bg.fillStyle(0x1d140f, 0.78).fillRoundedRect(-w / 2, -20, w, h, 8).lineStyle(2, 0x6b3f22, 1).strokeRoundedRect(-w / 2, -20, w, h, 8);
  }
  const c = scene.add.container(x, y, [bg, ic, t]).setDepth(DEPTH.hud - 40).setAlpha(0.92);
  scene.tweens.add({ targets: ic, y: -3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  return {
    container: c,
    light() {
      c.setAlpha(1);
      scene.tweens.add({ targets: c, scale: { from: 1.25, to: 1 }, duration: 300, ease: 'Back.Out' });
    },
  };
}

/** 宝箱房：两个树桩台子，各放一把武器，碰一下拿走，另一把消失；武器栏满了就和手上那把交换 */
function setupTreasure(scene, bounds) {
  const ctx = scene.ctx;
  const owned = new Set(run.weapons.filter(Boolean).map((w) => w.id));
  let ids = CONFIG.weaponIds.filter((id) => !owned.has(id)).sort(() => Math.random() - 0.5).slice(0, 2);
  // 没有没拿过的武器了：给已有武器的强化版
  while (ids.length < 2) ids.push(CONFIG.weaponIds[Math.floor(Math.random() * CONFIG.weaponIds.length)]);
  const enhIdx = Math.random() * 100 < CONFIG.route.treasureEnhChance ? Math.floor(Math.random() * 2) : -1;
  const spots = [{ x: 5.8, y: 5.3 }, { x: 9.2, y: 5.3 }];
  let taken = false;
  const stands = ids.map((id, i) => {
    const enh = i === enhIdx || owned.has(id);
    const x = cells(spots[i].x), y = cells(spots[i].y);
    const base = scene.add.image(x, y, tex(scene, 'obs_stump')).setOrigin(0.5, 0.95);
    base.setScale(cells(1.1) / (imageInfo('obs_stump')?.w || base.width)).setDepth(y);
    const glow = softGlow(scene, x, y - cells(1.1), cells(1.8), enh ? 0xffd36b : 0xffb060, 0.5).setDepth(y + 1);
    const item = scene.add.image(x, y - cells(1.1), '__DEFAULT').setDepth(y + 2);
    const label = scene.add.text(x, y + 10, '', {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '13px', fontStyle: 'bold', color: '#ffd36b',
      stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE, align: 'center',
    }).setOrigin(0.5, 0).setDepth(DEPTH.hud - 40);
    const st = { x, y, base, glow, item, label, w: { id, enh }, cool: 0, inside: false };
    show(st);
    scene.tweens.add({ targets: item, y: item.y - 8, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    scene.tweens.add({ targets: glow, alpha: 0.3, duration: 900, yoyo: true, repeat: -1 });
    return st;
  });
  function show(st) {
    if (!st.w) { st.item.setVisible(false); st.label.setText(''); st.glow.setVisible(false); return; }
    const key = tex(scene, st.w.enh ? `weapon_${st.w.id}_plus` : `weapon_${st.w.id}`, `weapon_${st.w.id}`);
    st.item.setTexture(key).setVisible(true).setRotation(-Math.PI / 4);
    const ii = imageInfo(key) || { w: st.item.width, h: st.item.height };
    st.item.setScale(cells(1.05) / Math.max(ii.w, ii.h));
    st.label.setText(`${CONFIG.weapons[st.w.id].name.toUpperCase()}${st.w.enh ? '\n(enhanced)' : ''}`);
    st.glow.setVisible(true);
  }
  const title = scene.add.text(GAME_W / 2, bounds.top + cells(1.6), 'Take one weapon', {
    fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '18px', fontStyle: 'bold', color: '#ffd36b',
    stroke: '#1a1020', strokeThickness: 5, resolution: RENDER_SCALE,
  }).setOrigin(0.5).setDepth(DEPTH.hud - 40);
  return {
    stands,
    update(dt) {
      const p = ctx.player;
      if (!p || p.dead) return;
      for (const st of stands) {
        st.cool -= dt;
        const near = Math.hypot(p.x - st.x, p.y - (st.y - 8)) < cells(0.7);
        if (near && !st.inside && st.cool <= 0 && st.w) take(st);
        st.inside = near;
      }
    },
  };
  function take(st) {
    const w = st.w, r = run.giveWeapon(w.id, w.enh);
    const p = ctx.player;
    if (r.result === 'duplicate') { floatText(scene, p.x, p.y - 60, 'Already yours', '#bfae98'); st.cool = 1; return; }
    if (r.result === 'full') {
      const slot = run.activeSlot, old = run.weapons[slot];
      run.replaceWeapon(slot, w.id, w.enh);
      st.w = old ? { ...old } : null;
      floatText(scene, p.x, p.y - 60, `Swapped for ${CONFIG.weapons[w.id].name}`, '#ffd36b');
    } else {
      st.w = null;
      if (r.slot >= 0) run.setActiveSlot(r.slot);
      floatText(scene, p.x, p.y - 60, `+ ${CONFIG.weapons[w.id].name}`, '#ffd36b');
    }
    st.cool = 0.8;
    show(st);
    p.view.squash(1.2, 0.85);
    if (!taken) {
      taken = true;
      title.setText('');
      // 另一把消失
      for (const o of stands) if (o !== st && o.w) {
        o.w = null;
        scene.tweens.add({ targets: [o.item, o.glow, o.label], alpha: 0, duration: 400, onComplete: () => show(o) });
      }
    }
  }
}

/** 老虎机房：房间中间一台老虎机，走过去按 E 打开（RoomScene.openSlots） */
function setupSlots(scene, ctx) {
  const x = cells(7.5), y = cells(5.2);
  const key = tex(scene, 'slot_machine');
  const m = scene.add.image(x, y, key).setOrigin(0.5, 0.95);
  m.setScale(cells(2.0) / (imageInfo('slot_machine')?.h || m.height)).setDepth(y);
  const glow = softGlow(scene, x, y - cells(1), cells(3), 0xffb040, 0.35).setDepth(y - 1);
  scene.tweens.add({ targets: glow, alpha: 0.15, duration: 700, yoyo: true, repeat: -1 });
  const zone = scene.add.zone(x, y - cells(0.25), cells(1.3), cells(0.5));
  ctx.groups.solids.add(zone);
  const hint = scene.add.text(x, y + 14, 'E: spin (2 pumpkins)', {
    fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '14px', fontStyle: 'bold', color: '#ff9a2e',
    stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE,
  }).setOrigin(0.5, 0).setDepth(DEPTH.hud - 40).setAlpha(0.6);
  let pressed = false;
  scene.input.keyboard.addKey('E').on('down', () => { pressed = true; });
  return {
    update() {
      const p = ctx.player;
      const near = p && !p.dead && Math.hypot(p.x - x, p.y - y) < cells(1.7);
      scene.touchInput?.setUse(near);
      hint.setAlpha(near ? 1 : 0.55).setText(`${scene.touchInput ? 'Tap Use' : 'E'}: spin (${CONFIG.drops.slotBase + CONFIG.drops.slotInc * run.slotCount} pumpkins)`);
      const used = scene.touchInput?.consume('use');
      if (near && (pressed || used)) scene.openSlots?.();
      pressed = false;
    },
  };
}

/**
 * 隐藏房间（?secret=1）：上排 5 个台子放普通版武器，下排放强化版，碰一下就换进这把武器的那一栏并切过去，
 * 台子不消失，可以反复换；中下方一个卡牌祭坛，走过去按 E 打开全部卡牌（RoomScene.openDeck）。
 */
function setupArmory(scene, ctx, bounds) {
  const ids = CONFIG.weaponIds;
  const font = 'Trebuchet MS, Verdana, sans-serif';
  const label = (x, y, str, size, color) => scene.add.text(x, y, str, {
    fontFamily: font, fontSize: size + 'px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE, align: 'center',
  }).setDepth(DEPTH.hud - 40);

  label(GAME_W / 2, bounds.top + cells(0.5), 'SECRET ARMORY', 22, '#ffd36b').setOrigin(0.5);
  label(GAME_W / 2, GAME_H - 14, touchMode.enabled ? 'Touch a stand to equip  ·  Tap Switch to change weapon' : 'Touch a stand to equip  ·  1-5 / Q / wheel to switch', 12, '#bfae98').setOrigin(0.5);

  // 两排台子：x 间隔 2 格，上排普通版、下排强化版。左右门在 y≈5.3，台子都在门洞上方，不挡去门的路
  const xs = ids.map((_, i) => 7.5 + (i - (ids.length - 1) / 2) * 2);
  const rows = [{ enh: false, y: 3.3 }, { enh: true, y: 4.95 }];
  const stands = [];
  for (const row of rows) {
    ids.forEach((id, i) => {
      const x = cells(xs[i]), y = cells(row.y);
      const base = scene.add.image(x, y, tex(scene, 'obs_stump')).setOrigin(0.5, 0.95);
      base.setScale(cells(0.95) / (imageInfo('obs_stump')?.w || base.width)).setDepth(y);
      const glow = softGlow(scene, x, y - cells(0.9), cells(1.4), row.enh ? 0xffd36b : 0xffb060, 0.35).setDepth(y + 1);
      const key = tex(scene, row.enh ? `weapon_${id}_plus` : `weapon_${id}`, `weapon_${id}`);
      const item = scene.add.image(x, y - cells(0.95), key).setRotation(-Math.PI / 4).setDepth(y + 2);
      const ii = imageInfo(key) || { w: item.width, h: item.height };
      item.setScale(cells(0.85) / Math.max(ii.w, ii.h));
      const name = label(x, y + 6, `${CONFIG.weapons[id].name}${row.enh ? '+' : ''}`, 12, row.enh ? '#ffd36b' : '#f3e9dc').setOrigin(0.5, 0);
      scene.tweens.add({ targets: item, y: item.y - 6, duration: 800 + i * 60, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      stands.push({ x, y, id, enh: row.enh, glow, item, name, inside: false });
    });
  }

  // 卡牌祭坛：树桩上立一张高档卡，圆框里放一个图标
  const ax = cells(7.5), ay = cells(7.3);
  const altar = scene.add.image(ax, ay, tex(scene, 'obs_stump')).setOrigin(0.5, 0.95);
  altar.setScale(cells(1.2) / (imageInfo('obs_stump')?.w || altar.width)).setDepth(ay);
  const aglow = softGlow(scene, ax, ay - cells(1.1), cells(2.2), 0xffd36b, 0.45).setDepth(ay + 1);
  const card = scene.add.image(ax, ay - cells(1.15), tex(scene, 'card_rare')).setDepth(ay + 2);
  card.setScale(cells(1.0) / (imageInfo('card_rare')?.h || card.height));
  const icon = scene.add.image(ax, card.y + (0.396 - 0.5) * card.displayHeight, tex(scene, 'icon_aspd')).setDepth(ay + 3);
  icon.setScale(card.displayWidth * 0.4 / Math.max(imageInfo('icon_aspd')?.w || icon.width, imageInfo('icon_aspd')?.h || icon.height));
  scene.tweens.add({ targets: [card, icon], y: '-=7', duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  scene.tweens.add({ targets: aglow, alpha: 0.2, duration: 900, yoyo: true, repeat: -1 });
  const hint = label(ax, ay + 6, 'E: choose cards', 14, '#ffd36b').setOrigin(0.5, 0).setAlpha(0.6);
  let pressed = false;
  scene.input.keyboard.addKey('E').on('down', () => { pressed = true; });

  /** 拿一把：已有这种武器就原地换成这个版本，没有就放进空栏，再没有就换掉手上那把 */
  function take(st) {
    const p = ctx.player;
    let slot = run.weapons.findIndex((w) => w && w.id === st.id);
    if (slot >= 0 && run.weapons[slot].enh === st.enh) {
      run.setActiveSlot(slot);
    } else {
      if (slot < 0) slot = run.weapons.indexOf(null);
      if (slot < 0) slot = run.activeSlot;
      run.replaceWeapon(slot, st.id, st.enh);
      run.setActiveSlot(slot);
    }
    floatText(scene, p.x, p.y - 60, `${CONFIG.weapons[st.id].name}${st.enh ? ' (enhanced)' : ''}`, st.enh ? '#ffd36b' : '#f3e9dc');
    p.view.squash(1.15, 0.9);
  }

  return {
    stands,
    altar: { x: ax, y: ay },
    update() {
      const p = ctx.player;
      if (!p || p.dead) { pressed = false; return; }
      for (const st of stands) {
        const near = Math.hypot(p.x - st.x, p.y - (st.y - 8)) < cells(0.6);
        if (near && !st.inside) take(st);
        st.inside = near;
        const w = run.activeWeapon;
        const on = !!w && w.id === st.id && w.enh === st.enh;
        st.name.setAlpha(on ? 1 : 0.7);
        st.glow.setScale(on ? 1.25 : 1);
      }
      const nearAltar = Math.hypot(p.x - ax, p.y - ay) < cells(1.5);
      scene.touchInput?.setUse(nearAltar);
      hint.setAlpha(nearAltar ? 1 : 0.55).setText(`${scene.touchInput ? 'Tap Use' : 'E'}: choose cards`);
      const used = scene.touchInput?.consume('use');
      if (nearAltar && (pressed || used)) scene.openDeck?.();
      pressed = false;
    },
  };
}

/** 第一间房围栏上的操作提示 */
function floorHints(scene) {
  // One contextual strip on the top fence. Keep the arena and telegraphs clear.
  const groups = touchMode.enabled
    ? [['Left stick', 'Right stick', 'Roll'], ['Roll on gold', 'Skill', 'Lantern']]
    : [['WASD move', 'Hold LMB', 'Space roll'], ['Roll on gold', 'RMB skill', 'Q lantern']];
  groups.push(['Perfect ×2', 'Skill ready'], ['Chain ×3', 'Extra fuel']);
  const labels = groups.map((row, i) => {
    const items = row.map(str => scene.add.text(0, 0, str, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '15px', fontStyle: 'bold',
      color: i >= 2 ? '#ffd36b' : '#fff1d6', resolution: RENDER_SCALE,
    }).setOrigin(0, 0.5));
    const width = items.reduce((n, label) => n + label.width + 26, 0);
    const bg = scene.add.graphics();
    bg.fillStyle(0x1b1018, 0.91).fillRoundedRect(-width / 2, -16, width, 32, 12);
    let left = -width / 2 + 13;
    items.forEach((label, j) => {
      label.x = left;
      if (j) bg.fillStyle(0xe9ad6a, 0.85).fillCircle(left - 13, 0, 2);
      left += label.width + 26;
    });
    return scene.add.container(480, 31, [bg, ...items]).setDepth(DEPTH.hud - 4).setAlpha(0);
  });
  let elapsed = 0, stage = 0;
  return dt => {
    if (!scene.started) return;
    elapsed += dt;
    const p = scene.ctx.player;
    if (stage < 2 && p.perfectChain) { stage = 2; elapsed = 0; }
    if (stage === 2 && p.perfectChain >= 2) { stage = 3; elapsed = 0; }
    const duration = stage === 0 ? 4 : 3.5;
    labels.forEach((item, i) => item.setAlpha(!scene.cleared && i === stage
      ? Math.max(0, Math.min(1, elapsed * 6, (duration - elapsed) * 4)) : 0));
    if (elapsed >= duration && stage < 3) { stage++; elapsed = 0; }
  };
}

export { softGlow };
