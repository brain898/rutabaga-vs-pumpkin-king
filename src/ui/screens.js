// 开始、死亡、通关画面。负责人：子 agent E。文字来自美术与故事设计 v1 第五节、v2 第九节。
import Phaser from 'phaser';
import { TUNER_STATUS } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, button, COLORS } from './style.js';
import { touchMode, touchHitArea, requestTouchFullscreen } from './touch.js';

/** 柔光贴图（中心白、边缘透明），标题画面的月光、灯光、火星、萤火虫都用它，按需上色 */
function glowTexture(scene) {
  const key = 'title_glow';
  if (scene.textures.exists(key)) return key;
  const c = scene.textures.createCanvas(key, 128, 128);
  const ctx = c.getContext();
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  c.refresh();
  return key;
}

/** 四周压暗、底部加深的暗角，让 logo 和按钮压得住背景 */
function vignetteTexture(scene) {
  const key = 'title_vignette';
  if (scene.textures.exists(key)) return key;
  const c = scene.textures.createCanvas(key, 480, 320);
  const ctx = c.getContext();
  const r = ctx.createRadialGradient(240, 150, 90, 240, 150, 300);
  r.addColorStop(0, 'rgba(10,6,16,0)');
  r.addColorStop(1, 'rgba(10,6,16,0.75)');
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, 480, 320);
  const b = ctx.createLinearGradient(0, 180, 0, 320);
  b.addColorStop(0, 'rgba(10,6,16,0)');
  b.addColorStop(1, 'rgba(10,6,16,0.85)');
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, 480, 320);
  c.refresh();
  return key;
}

/** 标题画面的「开始」按钮：深色描边的南瓜橙胶囊，外圈一层呼吸的光 */
function startButton(scene, x, y, onClick) {
  const w = 236, h = 58;
  const glow = scene.add.image(0, 2, glowTexture(scene)).setDisplaySize(w + 140, h + 90).setTint(0xff8a1e).setBlendMode('ADD').setAlpha(0.35);
  const g = scene.add.graphics();
  const draw = (hover) => {
    g.clear();
    g.fillStyle(0x1a1020, 1).fillRoundedRect(-w / 2 - 4, -h / 2, w + 8, h + 8, h / 2 + 4);       // 底下的厚影
    g.fillStyle(0x1a1020, 1).fillRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, h / 2 + 4);   // 描边
    g.fillStyle(hover ? 0xd8641a : 0xb8501a, 1).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);   // 主体
    g.fillStyle(hover ? 0xffa040 : 0xf08a2e, 1).fillRoundedRect(-w / 2 + 6, -h / 2 + 4, w - 12, h * 0.42, h * 0.21); // 上半高光
    g.fillStyle(0xffffff, hover ? 0.35 : 0.22).fillRoundedRect(-w / 2 + 22, -h / 2 + 7, w * 0.4, 6, 3);
  };
  draw(false);
  const label = text(scene, 0, 1, 'START', 28, '#fff4dc').setStroke('#3a1406', 6);
  const c = scene.add.container(x, y, [glow, g, label]).setSize(w, h).setInteractive({ useHandCursor: true });
  touchHitArea(c);
  scene.tweens.add({ targets: glow, alpha: 0.7, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  c.on('pointerover', () => { draw(true); scene.tweens.add({ targets: c, scale: 1.06, duration: 120, ease: 'Quad.Out' }); });
  c.on('pointerout', () => { draw(false); scene.tweens.add({ targets: c, scale: 1, duration: 120, ease: 'Quad.Out' }); });
  c.on('pointerdown', onClick);
  return c;
}

/** 标题画面。onStart 时由场景开始新的一局 */
export function buildTitle(scene, { onStart, onStory }) {
  const glow = glowTexture(scene);
  const hasArt = scene.textures.exists('title_bg');
  // 主视觉：慢慢推近的整张背景（主角在左下，南瓜王在右上的南瓜堆上）。缺图时退回第 1 关地面
  // 背景和上面会呼吸的光放进同一个容器（原点在画面中心），一起推镜，光不会和画面错开
  const art = scene.add.container(480, 320);
  const bg = scene.add.image(0, 0, tex(scene, 'title_bg', 'ground_level1')).setDisplaySize(960, 640);
  art.add(bg);
  if (hasArt) {
    // 会动的光：月光、南瓜王脸上的火、主角脸上的灯（坐标按主视觉 960×640 量的）
    const light = (x, y, size, tint, a0, a1, dur) => {
      const l = scene.add.image(x - 480, y - 320, glow).setDisplaySize(size, size).setTint(tint).setBlendMode('ADD').setAlpha(a0);
      scene.tweens.add({ targets: l, alpha: a1, duration: dur, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      art.add(l);
    };
    light(410, 90, 300, 0xfff0b0, 0.18, 0.32, 3200);
    light(662, 170, 170, 0xff7a10, 0.15, 0.45, 1400);
    light(230, 468, 150, 0xffb040, 0.2, 0.42, 900);
    art.setScale(1.03);
    scene.tweens.add({ targets: art, scale: 1.09, x: 470, duration: 22000, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  } else {
    bg.setTint(0x7a6a80);
  }
  // 地面雾：两团很淡的紫灰色光斑来回飘
  for (const [y, dx, dur] of [[430, 120, 14000], [560, -150, 17000]]) {
    const f = scene.add.image(480 - dx, y, glow).setDisplaySize(1100, 200).setTint(0x8a7aa8).setAlpha(0.16);
    scene.tweens.add({ targets: f, x: 480 + dx, duration: dur, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  }
  scene.add.image(480, 320, vignetteTexture(scene)).setDisplaySize(960, 640);
  // 火星从南瓜地里往上飘，萤火虫在中间慢慢游
  scene.add.particles(0, 0, glow, {
    x: { min: 0, max: 960 }, y: 660, lifespan: { min: 5000, max: 9000 },
    speedY: { min: -60, max: -25 }, speedX: { min: -12, max: 12 },
    scale: { start: 0.09, end: 0.01 }, alpha: { start: 0.9, end: 0 },
    tint: [0xff8a1e, 0xffb347, 0xff5a1a], blendMode: 'ADD', frequency: 180,
  });
  scene.add.particles(0, 0, glow, {
    x: { min: 40, max: 920 }, y: { min: 260, max: 600 }, lifespan: { min: 3000, max: 5000 },
    speed: { min: 4, max: 18 }, scale: { min: 0.05, max: 0.1 }, alpha: { values: [0, 1, 0.6, 1, 0] },
    tint: [0xd8ff7a, 0xfff27a], blendMode: 'ADD', frequency: 420,
  });

  // logo：从上方落下来，之后轻轻浮动。放在主角和南瓜王之间那块土路上
  const LX = hasArt ? 572 : 480, LY = hasArt ? 384 : 150;
  const logoGlow = scene.add.image(LX, LY + 6, glow).setDisplaySize(620, 260).setTint(0xff7a1e).setBlendMode('ADD').setAlpha(0);
  let logo;
  if (scene.textures.exists('title_logo')) {
    logo = scene.add.image(LX, LY, 'title_logo');
    logo.setScale(450 / (imageInfo('title_logo')?.w || logo.width));
  } else {
    logo = scene.add.container(LX, LY, [text(scene, 0, -50, 'THE REVENGE OF', 28, COLORS.orange), text(scene, 0, 4, 'RUTABAGA', 64, COLORS.gold)]);
  }
  const ls = logo.scale;
  logo.setAlpha(0).setScale(ls * 1.25).setY(LY - 40);
  scene.tweens.add({ targets: logo, alpha: 1, scale: ls, y: LY, duration: 700, delay: 250, ease: 'Back.Out',
    onComplete: () => scene.tweens.add({ targets: logo, y: LY - 5, duration: 1800, yoyo: true, repeat: -1, ease: 'Sine.InOut' }) });
  scene.tweens.add({ targets: logoGlow, alpha: 0.22, duration: 900, delay: 600,
    onComplete: () => scene.tweens.add({ targets: logoGlow, alpha: 0.38, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.InOut' }) });

  // 开始：只触发一次，先闪一下橙光再淡出
  let started = false;
  const go = () => {
    if (started) return;
    requestTouchFullscreen(scene);
    started = true;
    scene.cameras.main.flash(180, 255, 170, 80);
    scene.cameras.main.fadeOut(260, 18, 13, 10);
    scene.cameras.main.once('camerafadeoutcomplete', onStart);
  };
  const btn = startButton(scene, LX, 522, go).setAlpha(0);
  scene.tweens.add({ targets: btn, alpha: 1, duration: 400, delay: 800 });
  // 重看开场故事（第一次点 START 会自动放）
  const story = text(scene, LX, 582, 'WATCH THE STORY', 14, COLORS.dim).setAlpha(0).setInteractive({ useHandCursor: true });
  touchHitArea(story);
  story.on('pointerover', () => story.setColor(COLORS.gold));
  story.on('pointerout', () => story.setColor(COLORS.dim));
  story.on('pointerdown', () => {
    if (started || !onStory) return;
    started = true;
    scene.cameras.main.fadeOut(260, 0, 0, 0);
    scene.cameras.main.once('camerafadeoutcomplete', onStory);
  });
  scene.tweens.add({ targets: story, alpha: 1, duration: 600, delay: 1100 });

  // 底部操作说明条
  scene.add.rectangle(480, 626, 960, 28, 0x0a0610, 0.72);
  text(scene, 480, 626,
    touchMode.enabled ? 'Left: move · Right: attack · Roll: dodge · Skill: weapon special · Lantern: burst · Switch: weapon · Use: interact' : 'WASD move · Mouse aim · LMB attack · RMB weapon special · SPACE roll · Q lantern · Wheel / 1 2 weapon · E use · Tab map',
    12, COLORS.dim, { bold: false });

  // 数值导入的自检提示（左下角，说明条上方）。有错就只显示错，不要和「已导入」叠在同一行
  const tn = [];
  if (TUNER_STATUS.error) tn.push(['Tuner: ' + TUNER_STATUS.error, COLORS.red]);
  else if (TUNER_STATUS.source && import.meta.env.DEV) { // 「已导入」只给本地调数值的人看，正式包不显示
    tn.push([`Tuner values loaded from ${TUNER_STATUS.source} (${TUNER_STATUS.applied.length} changes)`, COLORS.dim]);
    if (TUNER_STATUS.skipped?.length) tn.push([`${TUNER_STATUS.skipped.length} field(s) ignored — see console (__dev.tuner())`, COLORS.red]);
  }
  tn.forEach(([msg, color], i) => text(scene, 8, 606 - i * 16, msg, 12, color, { ox: 0, oy: 1, wrap: 700 }));

  scene.cameras.main.fadeIn(600, 10, 6, 16);
  scene.input.keyboard.once('keydown-ENTER', go);
}

/** 死亡画面：主角已在房间里躺下（RoomScene），这里叠一层 GAME OVER、本局数据和返回按钮 */
export function buildGameOver(scene, { onBack, onRetry, stats }) {
  const shade = scene.add.rectangle(480, 320, 960, 640, 0x0b0606, 0).setDepth(0);
  scene.tweens.add({ targets: shade, fillAlpha: 0.9, duration: 500 });
  const title = text(scene, 480, 200, 'GAME OVER', 68, COLORS.red).setAlpha(0).setScale(1.25);
  scene.tweens.add({ targets: title, alpha: 1, scale: 1, duration: 450, delay: 150, ease: 'Cubic.Out' });
  const sub = text(scene, 480, 272, "You've been carved.", 26, COLORS.text).setAlpha(0);
  scene.tweens.add({ targets: sub, alpha: 1, duration: 400, delay: 550 });
  if (stats) {
    const lines = [`Chapter ${stats.level} · Room ${stats.room}`, `Monsters defeated: ${stats.kills}`];
    const st = text(scene, 480, 330, lines.join('\n'), 18, COLORS.dim).setAlpha(0).setLineSpacing(8);
    scene.tweens.add({ targets: st, alpha: 1, duration: 400, delay: 800 });
    if (stats.embers != null) {
      const em = text(scene, 480, 384, `+${stats.embers} embers brought home`, 20, COLORS.orange).setAlpha(0);
      scene.tweens.add({ targets: em, alpha: 1, duration: 400, delay: 1000 });
    }
  }
  const retry = button(scene, 480, 440, 'Try Again (R)', () => onRetry?.(), 260).setAlpha(0);
  const btn = button(scene, 480, 504, 'Back to the Cellar', onBack, 260).setAlpha(0);
  scene.tweens.add({ targets: [retry, btn], alpha: 1, duration: 300, delay: 1000 });
  scene.input.keyboard.once('keydown-ENTER', onBack);
  if (onRetry) scene.input.keyboard.once('keydown-R', onRetry);
}

/** 结尾图底部压暗：字幕和本局数据压在上面 */
function endingShade(scene) {
  const key = 'ending_shade';
  if (scene.textures.exists(key)) return key;
  const c = scene.textures.createCanvas(key, 4, 256);
  const ctx = c.getContext();
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(8,5,12,0)');
  g.addColorStop(0.45, 'rgba(8,5,12,0.72)');
  g.addColorStop(1, 'rgba(8,5,12,0.94)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  c.refresh();
  return key;
}

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/**
 * 通关画面（10/12 重做）：VICTORY 金字迸出 → 结尾图（ending_1，缺图退回标题图）渐入、推镜、烟花和火星
 * → 两行结局字幕 → 本局数据逐项跳出 → Play Again / Return to Title。
 * stats：{ time 秒, kills, cards, damage }；onRetry 不传就只有返回按钮。
 */
export function buildVictory(scene, { onBack, onRetry, stats, ending }) {
  const glow = glowTexture(scene);
  const hasArt = scene.textures.exists('ending_1');
  let leaving = false;
  const leave = (fn) => { if (leaving || !fn) return; leaving = true; scene.cameras.main.fadeOut(350, 0, 0, 0); scene.cameras.main.once('camerafadeoutcomplete', fn); };

  // ---- 结尾图层（先藏着，VICTORY 之后渐入）
  const art = scene.add.container(480, 320).setAlpha(0);
  const bg = scene.add.image(0, 0, tex(scene, 'ending_1', 'title_bg', 'ground_level1')).setDisplaySize(960, 640);
  if (!hasArt) bg.setTint(0x8a7a90);
  art.add(bg);
  art.setScale(1.02);
  const shade = scene.add.image(480, 640, endingShade(scene)).setOrigin(0.5, 1).setDisplaySize(960, 250).setAlpha(0);
  // 灯笼火星往上飘
  const embers = scene.add.particles(0, 0, glow, {
    x: { min: 0, max: 960 }, y: 660, lifespan: { min: 4500, max: 8000 },
    speedY: { min: -70, max: -30 }, speedX: { min: -14, max: 14 },
    scale: { start: 0.08, end: 0.01 }, alpha: { start: 0.9, end: 0 },
    tint: [0xff8a1e, 0xffb347, 0xffd36b], blendMode: 'ADD', frequency: 140, emitting: false,
  });
  // 烟花：天上随机位置炸开一团
  const fw = scene.add.particles(0, 0, glow, {
    lifespan: { min: 900, max: 1500 }, speed: { min: 60, max: 190 }, gravityY: 70,
    scale: { start: 0.16, end: 0 }, alpha: { start: 1, end: 0 }, blendMode: 'ADD', emitting: false,
  });
  const FW_TINTS = [0xffd36b, 0xff9a2e, 0xc77dff, 0x9be29b, 0xff6a5e];
  const firework = (x, y) => {
    fw.setParticleTint(Phaser.Utils.Array.GetRandom(FW_TINTS));
    fw.explode(Phaser.Math.Between(40, 60), x, y);
    const flash = scene.add.image(x, y, glow).setDisplaySize(160, 160).setBlendMode('ADD').setAlpha(0.55);
    scene.tweens.add({ targets: flash, alpha: 0, scale: flash.scale * 1.6, duration: 500, onComplete: () => flash.destroy() });
  };

  // ---- 第一拍：VICTORY 金字
  const halo = scene.add.image(480, 300, glow).setDisplaySize(720, 300).setTint(0xffb347).setBlendMode('ADD').setAlpha(0);
  const big = text(scene, 480, 300, 'VICTORY', 84, COLORS.gold).setScale(0.3).setStroke('#3a1406', 12);
  scene.tweens.add({ targets: big, scale: 1, duration: 650, ease: 'Back.Out' });
  scene.tweens.add({ targets: halo, alpha: 0.6, duration: 500, yoyo: true, hold: 600 });
  scene.cameras.main.shake(260, 0.004);
  const sparks = scene.add.particles(0, 0, glow, {
    lifespan: { min: 700, max: 1300 }, speed: { min: 160, max: 420 }, gravityY: 240,
    scale: { start: 0.1, end: 0 }, alpha: { start: 1, end: 0 }, blendMode: 'ADD',
    tint: [0xffd36b, 0xff9a2e, 0xffffff], emitting: false,
  });
  sparks.explode(70, 480, 300);

  // ---- 第二拍：结尾图 + 字幕
  scene.time.delayedCall(1700, () => {
    scene.tweens.add({ targets: big, alpha: 0, scale: 1.15, duration: 600, ease: 'Quad.In' });
    scene.tweens.add({ targets: art, alpha: 1, duration: 1400 });
    scene.tweens.add({ targets: art, scale: 1.06, y: 312, duration: 26000, ease: 'Sine.Out' });
    scene.tweens.add({ targets: shade, alpha: 1, duration: 1400 });
    embers.start();
    // 烟花只放在天上那一条
    scene.time.addEvent({ delay: 900, startAt: 600, loop: true, callback: () => firework(Phaser.Math.Between(90, 870), Phaser.Math.Between(50, 200)) });
  });
  // 结局字幕：一行一行换（普通结局 / 真结局，见 config/story.js 的 ENDINGS）
  const end = ending || { title: 'HALLOWEEN RECLAIMED', lines: ['The Rutabaga defeated the Pumpkin King and took back Halloween.'] };
  const capY = 530, perLine = 3200, first = 2900;
  const cap = text(scene, 480, capY, '', 21, COLORS.text, { wrap: 860 }).setAlpha(0);
  end.lines.forEach((line, i) => {
    scene.time.delayedCall(first + i * perLine, () => {
      cap.setText(line).setColor(i === end.lines.length - 1 ? COLORS.gold : COLORS.text).setAlpha(0).setY(capY + 8);
      scene.tweens.add({ targets: cap, alpha: 1, y: capY, duration: 700 });
      scene.tweens.add({ targets: cap, alpha: 0, delay: perLine - 600, duration: 500 });
    });
  });

  // ---- 第三拍：本局数据 + 按钮
  scene.time.delayedCall(first + end.lines.length * perLine + 200, () => {
    const head = text(scene, 480, 476, end.title, 18, COLORS.orange).setAlpha(0);
    scene.tweens.add({ targets: head, alpha: 1, duration: 400, delay: 350 });
    const items = stats ? [
      ['TIME', stats.time ?? 0, fmtTime],
      ['MONSTERS DEFEATED', stats.kills ?? 0, (v) => String(Math.round(v))],
      ['FRIENDS RESCUED', stats.rescued ?? 0, (v) => `${Math.round(v)} / 3`],
      ['EMBERS EARNED', stats.embers ?? 0, (v) => String(Math.round(v))],
    ] : [];
    items.forEach(([label, val, fmt], i) => {
      const x = 480 + (i - (items.length - 1) / 2) * 200, d = 600 + i * 260;
      const v = text(scene, x, 518, fmt(0), 30, COLORS.gold).setAlpha(0).setScale(0.6);
      const l = text(scene, x, 546, label, 11, COLORS.dim).setAlpha(0);
      scene.tweens.add({ targets: [v, l], alpha: 1, duration: 300, delay: d });
      scene.tweens.add({ targets: v, scale: 1, duration: 420, delay: d, ease: 'Back.Out' });
      scene.tweens.addCounter({ from: 0, to: val, duration: 700, delay: d, ease: 'Cubic.Out', onUpdate: (tw) => v.setText(fmt(tw.getValue())) });
    });
    const btnY = 598, bd = 600 + items.length * 260 + 200;
    const btns = onRetry
      ? [button(scene, 375, btnY, 'Play Again (R)', () => leave(onRetry), 200, 46), button(scene, 585, btnY, 'Cellar (Enter)', () => leave(onBack), 200, 46)]
      : [button(scene, 480, btnY, 'Return to Title', () => leave(onBack), 240, 46)];
    btns.forEach((b) => { b.setAlpha(0); b.label.setFontSize(19); });
    scene.tweens.add({ targets: btns, alpha: 1, duration: 400, delay: bd });
    scene.time.delayedCall(bd, () => {
      scene.input.keyboard.once('keydown-ENTER', () => leave(onBack));
      if (onRetry) scene.input.keyboard.once('keydown-R', () => leave(onRetry));
    });
  });
}
