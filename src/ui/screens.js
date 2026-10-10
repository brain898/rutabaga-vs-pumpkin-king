// 开始、死亡、通关画面。负责人：子 agent E。文字来自美术与故事设计 v1 第五节、v2 第九节。
import { TUNER_STATUS } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, button, COLORS } from './style.js';

/** 标题画面。onStart 时由场景开始新的一局 */
export function buildTitle(scene, { onStart }) {
  scene.add.image(480, 320, tex(scene, 'ground_level1')).setDisplaySize(960, 640).setTint(0x7a6a80);
  scene.add.rectangle(480, 320, 960, 640, 0x120d0a, 0.45);
  const heroKey = tex(scene, 'hero_big', 'hero');
  const hero = scene.add.image(480, 300, heroKey);
  hero.setScale(200 / (imageInfo(heroKey)?.h || hero.height));
  scene.tweens.add({ targets: hero, y: 290, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  text(scene, 480, 80, 'RUTABAGA', 64, COLORS.gold);
  text(scene, 480, 135, 'vs. the Pumpkin King', 28, COLORS.orange);
  text(scene, 480, 440,
    'Long before pumpkins, Halloween lanterns were carved from rutabagas.\nThen the Pumpkin King stole the holiday. Tonight, one rutabaga takes it back.',
    16, COLORS.text, { wrap: 760 });
  button(scene, 480, 520, 'Start', onStart);
  text(scene, 480, 600, 'WASD move · Mouse aim · Left click attack · Right click throw · Wheel / 1 2 switch weapon', 14, COLORS.dim);
  if (TUNER_STATUS.source) text(scene, 8, 630, `Tuner values loaded (${TUNER_STATUS.applied.length} changes)`, 12, COLORS.dim, { ox: 0, oy: 1 });
  if (TUNER_STATUS.error) text(scene, 8, 630, 'Tuner code could not be read', 12, COLORS.red, { ox: 0, oy: 1 });
  scene.input.keyboard.once('keydown-ENTER', onStart);
}

/** 死亡画面 */
export function buildGameOver(scene, { onBack, stats }) {
  scene.add.rectangle(480, 320, 960, 640, 0x0b0606, 0.9);
  text(scene, 480, 220, 'GAME OVER', 64, COLORS.red);
  text(scene, 480, 290, "You've been carved.", 24, COLORS.text);
  if (stats) text(scene, 480, 340, `Reached room ${stats.room} · ${stats.kills} pumpkins smashed`, 16, COLORS.dim);
  button(scene, 480, 430, 'Return to Title', onBack, 260);
}

/** 通关画面：先显示 VICTORY，再黑屏白字 */
export function buildVictory(scene, { onBack }) {
  const shade = scene.add.rectangle(480, 320, 960, 640, 0x000000, 0.6);
  const big = text(scene, 480, 300, 'VICTORY', 80, COLORS.gold);
  scene.time.delayedCall(1600, () => {
    scene.tweens.add({ targets: shade, fillAlpha: 1, duration: 800 });
    scene.tweens.add({ targets: big, alpha: 0, duration: 600 });
    scene.time.delayedCall(900, () => {
      text(scene, 480, 260, 'The Rutabaga defeated the Pumpkin King and took back everything.', 22, '#ffffff', { wrap: 760 }).setStroke('#000000', 0);
      text(scene, 480, 310, 'This Halloween, the first lantern shines again.', 18, '#d8d8d8').setStroke('#000000', 0);
      button(scene, 480, 420, 'Play Again', onBack);
    });
  });
}
