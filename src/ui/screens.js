import { sfx } from '../core/sfx.js';
// 开始、死亡、通关画面。负责人：子 agent E。文字来自美术与故事设计 v1 第五节、v2 第九节。
import Phaser from 'phaser';
import { TUNER_STATUS } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, button, COLORS } from './style.js';
import { panel } from './kit.js';
import { touchMode, touchHitArea, requestTouchFullscreen } from './touch.js';
import { lang, setLang } from '../core/i18n.js';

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

/** 标题画面的「开始」按钮：深色描边的南瓜橙胶囊，外圈一层呼吸的光。sub：标签下面的一行小字（继续时显示存档在哪） */
function startButton(scene, x, y, onClick, labelStr = 'START', sub = null) {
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
  const label = text(scene, 0, sub ? -7 : 1, labelStr, sub ? 24 : 28, '#fff4dc').setStroke('#3a1406', 6);
  const parts = [glow, g, label];
  if (sub) parts.push(text(scene, 0, 16, sub, 12, '#ffe2b0').setStroke('#3a1406', 4));
  const c = scene.add.container(x, y, parts).setSize(w, h).setInteractive({ useHandCursor: true });
  touchHitArea(c);
  scene.tweens.add({ targets: glow, alpha: 0.7, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  c.on('pointerover', () => { draw(true); scene.tweens.add({ targets: c, scale: 1.06, duration: 120, ease: 'Quad.Out' }); });
  c.on('pointerout', () => { draw(false); scene.tweens.add({ targets: c, scale: 1, duration: 120, ease: 'Quad.Out' }); });
  c.on('pointerdown', () => { sfx.click(); onClick(); });
  return c;
}

/**
 * 标题画面。onStart 时由场景开始新的一局。
 * saved：有没打完的一局（core/run-save.js 的 peek()）时大按钮是「继续」（onContinue），下面多一个「重新开始」，点两下才放弃存档。
 * onLang：右上角切换语言后由场景重开标题画面。
 */
export function buildTitle(scene, { onStart, onStory, saved, onContinue, onLang }) {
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
  const go = (fn = onStart) => {
    if (started) return;
    requestTouchFullscreen(scene);
    started = true;
    scene.cameras.main.flash(180, 255, 170, 80);
    scene.cameras.main.fadeOut(260, 18, 13, 10);
    scene.cameras.main.once('camerafadeoutcomplete', fn);
  };
  const resume = saved && onContinue;
  const main = resume ? () => go(onContinue) : () => go();
  const btn = startButton(scene, LX, 522, main, resume ? 'CONTINUE' : 'START', resume ? `Saved: Chapter ${saved.level} · Room ${saved.room}` : null).setAlpha(0);
  scene.tweens.add({ targets: btn, alpha: 1, duration: 400, delay: 800 });
  // 有存档时：「重新开始」第一下只提示，第二下才开新局（开新局会清掉存档）
  const links = [];
  if (resume) {
    let armed = false;
    const fresh = text(scene, LX - 100, 582, 'NEW RUN', 14, COLORS.dim).setInteractive({ useHandCursor: true });
    touchHitArea(fresh);
    fresh.on('pointerover', () => !armed && fresh.setColor(COLORS.gold));
    fresh.on('pointerout', () => !armed && fresh.setColor(COLORS.dim));
    fresh.on('pointerdown', () => {
      if (!armed) { armed = true; fresh.setText('Abandon the saved run? Click again').setColor(COLORS.red); return; }
      go();
    });
    links.push(fresh);
  }
  // 重看开场故事（第一次点 START 会自动放）
  const story = text(scene, resume ? LX + 100 : LX, 582, 'WATCH THE STORY', 14, COLORS.dim).setInteractive({ useHandCursor: true });
  links.push(story);
  touchHitArea(story);
  story.on('pointerover', () => story.setColor(COLORS.gold));
  story.on('pointerout', () => story.setColor(COLORS.dim));
  story.on('pointerdown', () => {
    if (started || !onStory) return;
    started = true;
    scene.cameras.main.fadeOut(260, 0, 0, 0);
    scene.cameras.main.once('camerafadeoutcomplete', onStory);
  });
  links.forEach((l) => l.setAlpha(0));
  scene.tweens.add({ targets: links, alpha: 1, duration: 600, delay: 1100 });

  // 右上角切换语言：当前语言亮，点另一个切过去，标题画面重开
  if (onLang) {
    const opts = [['en', 'English'], ['zh', '中文']];
    let x = 944;
    for (const [id, name] of opts.slice().reverse()) {
      const on = lang === id;
      const l = text(scene, x, 22, name, 15, on ? COLORS.gold : COLORS.dim, { ox: 1 });
      x -= l.width + 18;
      if (on) continue;
      l.setInteractive({ useHandCursor: true });
      touchHitArea(l);
      l.on('pointerover', () => l.setColor(COLORS.text));
      l.on('pointerout', () => l.setColor(COLORS.dim));
      l.on('pointerdown', () => { if (started) return; started = true; setLang(id); onLang(); });
    }
  }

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
  scene.input.keyboard.once('keydown-ENTER', main);
}

/**
 * 死亡画面（11/05 美术精修重做）：房间里的死亡演出收黑之后接这里。
 * 底是本章的章节图，压暗、褪色、慢慢推近，四周暗角；中间是熄灭的主角（hero_death 最后一帧）躺在一小圈冷光里，偶尔冒一缕烟；
 * 上面红字标题带一层暗红光晕，本局数据放在木框面板里，下面两个按钮。灰烬从下往上慢慢飘。
 */
export function buildGameOver(scene, { onBack, onRetry, stats }) {
  const cam = scene.cameras.main;
  cam.fadeIn(700, 0, 0, 0);
  // ---------- 底图 ----------
  const bgKey = tex(scene, `chapter_${stats?.level || 1}`, 'chapter_1', 'title_bg', 'ground_level1');
  const bi = imageInfo(bgKey) || { w: 960, h: 640 };
  const cover = Math.max(960 / bi.w, 640 / bi.h);
  const bg = scene.add.image(480, 320, bgKey).setScale(cover * 1.08).setTint(0x4a3a44).setAlpha(0.85);
  scene.tweens.add({ targets: bg, scale: cover * 1.16, duration: 14000, ease: 'Sine.Out' });
  scene.add.image(480, 320, overVignette(scene)).setDisplaySize(980, 660);
  const glowKey = glowTexture(scene);

  // ---------- 灰烬 ----------
  for (let i = 0; i < 26; i++) {
    const a = scene.add.image(Math.random() * 960, 660, glowKey).setScale(0.04 + Math.random() * 0.05)
      .setTint(Math.random() < 0.7 ? 0xff9a4a : 0x9a8a90).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    const loop = (first) => {
      a.setPosition(Math.random() * 960, 650 + Math.random() * 40).setAlpha(0);
      scene.tweens.add({
        targets: a, y: 120 + Math.random() * 300, x: a.x + (Math.random() - 0.5) * 160,
        alpha: { from: 0, to: 0.25 + Math.random() * 0.45 }, duration: 6000 + Math.random() * 5000,
        delay: first ? Math.random() * 6000 : 0, ease: 'Sine.InOut', yoyo: false, onComplete: () => loop(false),
      });
    };
    loop(true);
  }

  // ---------- 熄灭的主角 ----------
  const heroY = 300;
  const pool = scene.add.image(480, heroY - 6, glowKey).setDisplaySize(300, 110).setTint(0x7a90c0).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  scene.tweens.add({ targets: pool, alpha: 0.32, duration: 1200, delay: 300 });
  scene.add.ellipse(480, heroY, 150, 26, 0x000000, 0.45);
  const dk = scene.anims.exists('hero_death') || scene.textures.exists('hero_death') ? 'hero_death' : null;
  const hero = dk ? scene.add.image(480, heroY + 4, dk, 3) : scene.add.image(480, heroY, tex(scene, 'hero')).setAngle(90);
  hero.setOrigin(0.5, dk ? 0.97 : 0.5).setScale(150 / hero.height).setAlpha(0);
  scene.tweens.add({ targets: hero, alpha: 1, duration: 900, delay: 200 });
  // 偶尔冒一缕烟
  scene.time.addEvent({
    delay: 1600, loop: true, startAt: 900, callback: () => {
      for (let i = 0; i < 4; i++) {
        const sm = scene.add.image(480 + 10, heroY - 52, glowKey).setScale(0.12).setTint(0x8a8090).setAlpha(0);
        scene.tweens.add({
          targets: sm, delay: i * 160, y: heroY - 120 - Math.random() * 30, x: sm.x + (Math.random() - 0.5) * 30,
          scale: 0.32 + Math.random() * 0.12, alpha: { from: 0.35, to: 0 }, duration: 1600, ease: 'Sine.Out', onComplete: () => sm.destroy(),
        });
      }
    },
  });

  // ---------- 标题 ----------
  const halo = scene.add.image(480, 112, glowKey).setDisplaySize(560, 170).setTint(0xb0202e).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
  scene.tweens.add({ targets: halo, alpha: 0.45, duration: 800, delay: 150 });
  scene.tweens.add({ targets: halo, alpha: 0.28, duration: 1800, delay: 950, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  const title = text(scene, 480, 112, 'GAME OVER', 68, '#ff5d6c').setAlpha(0).setScale(1.25).setShadow(0, 4, '#000000', 8, true, true);
  scene.tweens.add({ targets: title, alpha: 1, scale: 1, duration: 500, delay: 150, ease: 'Cubic.Out' });
  const sub = text(scene, 480, 178, "You've been carved.", 24, COLORS.text).setAlpha(0);
  scene.tweens.add({ targets: sub, alpha: 0.9, duration: 500, delay: 600 });

  // ---------- 本局数据 ----------
  if (stats) {
    const box = [panel(scene, 480, 402, 480, 124, { frame: 9 })];
    const where = text(scene, 480, 384, `Chapter ${stats.level} · Room ${stats.room}`, 18, COLORS.gold);
    const kills = text(scene, 480, 414, `Monsters defeated: ${stats.kills}`, 16, COLORS.dim);
    box.push(where, kills);
    if (stats.embers != null) {
      where.setY(372);
      kills.setY(400);
      box.push(text(scene, 480, 430, `+${stats.embers} embers brought home`, 17, COLORS.orange));
    }
    box.forEach((o, i) => { o.setAlpha(0); scene.tweens.add({ targets: o, alpha: 1, y: { from: o.y + 10, to: o.y }, duration: 420, delay: 850 + i * 90, ease: 'Cubic.Out' }); });
  }
  const retry = button(scene, onRetry ? 340 : 480, 520, 'Try Again (R)', () => onRetry?.(), 250).setAlpha(0);
  const btn = button(scene, onRetry ? 620 : 480, 520, 'Back to the Cellar', onBack, 250).setAlpha(0);
  if (!onRetry) retry.setVisible(false);
  scene.tweens.add({ targets: [retry, btn], alpha: 1, duration: 350, delay: 1200 });
  scene.input.keyboard.once('keydown-ENTER', onBack);
  if (onRetry) scene.input.keyboard.once('keydown-R', onRetry);
}

/** 死亡画面的四周暗角：中心半透明，越往外越黑 */
function overVignette(scene) {
  const key = 'over_vignette';
  if (scene.textures.exists(key)) return key;
  const c = scene.textures.createCanvas(key, 480, 320);
  const ctx = c.getContext();
  const g = ctx.createRadialGradient(240, 150, 60, 240, 160, 300);
  g.addColorStop(0, 'rgba(6,3,8,0.15)');
  g.addColorStop(0.6, 'rgba(6,3,8,0.6)');
  g.addColorStop(1, 'rgba(6,3,8,0.97)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 480, 320);
  c.refresh();
  return key;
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
