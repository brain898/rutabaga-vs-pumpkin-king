// 主角死亡演出（11/05 美术精修）：顿帧 → 受击 → 倒地 → 灯火摇曳、熄灭、冒烟 → 四周收黑，演完回调（RoomScene 去 GameOver）。
// 画面用 hero_death 四帧（受击、倒下、躺地、灯灭）；没有这套图时退回旧的原地躺倒，演出照常。
// 演出期间房间冻结（RoomScene.dying）：怪物和弹幕停住、物理暂停；HUD 淡出，镜头推近主角，画面褪色压暗，只留主角身边一圈光。
// 躺倒之后按任意键或点一下可以跳过，直接收黑。
import Phaser from 'phaser';
import { GAME_W, GAME_H, RENDER_SCALE, cells } from '../config/index.js';
import { DEPTH } from './actor-view.js';
import { softGlow } from '../room/scenery.js';
import { sfx } from './sfx.js';

/** 各段开始的时刻（毫秒）：受击、倒下、躺地、熄灭、开始收黑、结束 */
const T = { struck: 90, fall: 300, down: 520, out: 1550, iris: 2050, end: 2950 };
const ZOOM = 1.28;
/** 遮罩画布按半分辨率画，铺满房间 */
const MW = GAME_W / 2, MH = GAME_H / 2;

export function playPlayerDeath(scene, player, onDone) {
  const view = player.view, cam = scene.cameras.main;
  const px = player.x, py = player.y + player.radius; // 脚底
  const body = view.canvasPx;
  let done = false, skipped = false, canSkip = false;
  const timers = [];
  const at = (ms, fn) => timers.push(scene.time.delayedCall(ms, fn));

  // ---------- 冻结房间、淡出 HUD ----------
  scene.dying = true;
  scene.physics.world.pause();
  for (const e of scene.ctx.enemies) e.view?.sprite?.anims?.pause();
  const hud = scene.children.list.filter((o) => o.depth >= DEPTH.hud && o.depth < DEPTH.overlay && o.alpha > 0);
  scene.tweens.add({ targets: hud, alpha: 0, duration: 350 });

  // ---------- 遮罩：压暗 + 主角身边一圈光，半径和浓度每帧重画 ----------
  const key = 'death_vignette';
  const canvas = scene.textures.exists(key) ? scene.textures.get(key) : scene.textures.createCanvas(key, MW, MH);
  const ctx = canvas.getContext();
  const mask = scene.add.image(GAME_W / 2, GAME_H / 2, key).setDisplaySize(GAME_W + 4, GAME_H + 4).setDepth(DEPTH.hud - 150);
  const m = { a: 0, r: cells(2.6) };
  const cy = py - body * 0.3;
  const drawMask = () => {
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, MW, MH);
    ctx.fillStyle = `rgba(6,3,8,${m.a})`;
    ctx.fillRect(0, 0, MW, MH);
    if (m.r > 0.5) {
      ctx.globalCompositeOperation = 'destination-out';
      const g = ctx.createRadialGradient(px / 2, cy / 2, 0, px / 2, cy / 2, m.r / 2);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.85)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, MW, MH);
    }
    canvas.refresh();
  };
  drawMask();
  scene.tweens.add({ targets: m, a: 0.72, duration: 900, ease: 'Sine.Out' });

  // ---------- 镜头：推近主角（不推出房间），WebGL 下画面慢慢褪色 ----------
  const vw = GAME_W / ZOOM / 2, vh = GAME_H / ZOOM / 2;
  cam.pan(Phaser.Math.Clamp(px, vw, GAME_W - vw), Phaser.Math.Clamp(cy, vh, GAME_H - vh), 1100, 'Sine.easeInOut');
  cam.zoomTo(RENDER_SCALE * ZOOM, 1100, 'Sine.easeInOut');
  const grade = { k: 0 };
  const cm = scene.renderer.type === Phaser.WEBGL ? cam.postFX?.addColorMatrix() : null;
  if (cm) scene.tweens.add({ targets: grade, k: 1, duration: 1400, ease: 'Sine.Out' });

  // ---------- 主角身上的灯火：倒地后摇曳，熄灭时最后一亮 ----------
  const glow = softGlow(scene, px, cy, body * 1.5, 0xffa040, 0).setDepth(DEPTH.hud - 140);

  const tick = () => {
    if (cm) { cm.reset(); cm.saturate(-0.7 * grade.k); cm.brightness(1 - 0.18 * grade.k, true); }
    drawMask();
  };
  scene.events.on('update', tick);

  // ---------- 动作 ----------
  const pose = (f) => view.deathPose(f);
  const hasFrames = pose(0);
  if (!hasFrames) view.lieDown();
  view.flash(120);
  view.squash(1.22, 0.82, 180);
  const back = -view.facing; // 受击往后仰，倒向前方（死亡帧倒向画面右边，朝左时镜像）
  cam.shake(140, 0.006);

  at(T.struck, () => {
    scene.tweens.add({ targets: view, fxOffX: back * cells(0.12), fxOffY: -cells(0.18), duration: 200, ease: 'Quad.Out' });
  });
  at(T.fall, () => {
    if (hasFrames) pose(1);
    scene.tweens.add({ targets: view, fxOffX: 0, fxOffY: 0, duration: 220, ease: 'Quad.In' });
  });
  at(T.down, () => {
    canSkip = true;
    if (hasFrames) pose(2);
    view.squash(1.18, 0.8, 220);
    cam.shake(120, 0.008);
    sfx.land();
    for (const dir of [-1, 1]) view.puff(px + dir * body * 0.28, py);
    glow.setAlpha(0.42);
    flicker();
  });
  // 倒地后灯火越闪越弱
  let flick = null;
  function flicker() {
    const t0 = scene.time.now, span = T.out - T.down;
    flick = scene.time.addEvent({
      delay: 70, loop: true, callback: () => {
        const left = 1 - Phaser.Math.Clamp((scene.time.now - t0) / span, 0, 1);
        glow.setAlpha((0.12 + Math.random() * 0.32) * (0.35 + 0.65 * left));
      },
    });
  }
  at(T.out, () => {
    flick?.remove();
    // 最后一亮，然后灭
    scene.tweens.add({
      targets: glow, alpha: { from: 0.75, to: 0 }, duration: 260, ease: 'Quad.In',
      onComplete: () => glow.destroy(),
    });
    if (hasFrames) pose(3);
    sfx.puff?.();
    smoke(scene, px + view.facing * body * 0.12, py - body * 0.34, body);
    embers(scene, px, py - body * 0.25, body);
  });
  at(T.iris, () => close(900));
  at(T.end + 40, finish);

  // ---------- 跳过：倒地之后任意键或点一下 ----------
  const skip = (e) => {
    if (e?.repeat || skipped || done || !canSkip) return;
    skipped = true;
    timers.forEach((t) => t.remove());
    if (hasFrames) pose(3);
    glow.destroy();
    close(300);
    scene.time.delayedCall(340, finish);
  };
  scene.input.keyboard?.on('keydown', skip);
  scene.input.on('pointerdown', skip);

  function close(ms) {
    scene.tweens.add({ targets: m, r: 0, a: 1, duration: ms, ease: 'Cubic.In' });
  }
  function finish() {
    if (done) return;
    done = true;
    scene.events.off('update', tick);
    scene.input.keyboard?.off('keydown', skip);
    scene.input.off('pointerdown', skip);
    onDone?.();
  }
}

/** 熄灭后的一缕烟：几团灰色柔光往上飘、变大、变淡 */
function smoke(scene, x, y, body) {
  for (let i = 0; i < 9; i++) {
    const s = softGlow(scene, x + (Math.random() - 0.5) * body * 0.12, y, body * 0.22, 0x8a8090, 0)
      .setBlendMode(Phaser.BlendModes.NORMAL).setDepth(DEPTH.hud - 139);
    const drift = (Math.random() - 0.5) * body * 0.35;
    scene.tweens.add({
      targets: s, delay: i * 90, y: y - body * (0.55 + Math.random() * 0.35), x: s.x + drift,
      scale: s.scaleX * (2.4 + Math.random()), alpha: { from: 0.55, to: 0 }, duration: 1100 + Math.random() * 400, ease: 'Sine.Out',
      onComplete: () => s.destroy(),
    });
  }
}

/** 熄灭时从身体里飘出的几点火星 */
function embers(scene, x, y, body) {
  for (let i = 0; i < 10; i++) {
    const e = scene.add.circle(x + (Math.random() - 0.5) * body * 0.5, y + (Math.random() - 0.5) * body * 0.2, 1.5 + Math.random() * 1.8, i % 3 ? 0xffb347 : 0xffe08a, 1)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.hud - 138);
    scene.tweens.add({
      targets: e, y: e.y - body * (0.4 + Math.random() * 0.6), x: e.x + (Math.random() - 0.5) * body * 0.4,
      alpha: 0, scale: 0.3, duration: 700 + Math.random() * 600, delay: Math.random() * 200, ease: 'Sine.Out',
      onComplete: () => e.destroy(),
    });
  }
}
