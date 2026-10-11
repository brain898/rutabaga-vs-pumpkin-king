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
  text(scene, 480, 588, 'WASD move · Mouse aim · Left click attack (hold for a 3-hit combo) · SPACE roll', 14, COLORS.dim);
  text(scene, 480, 610, 'Right click throw axe · Wheel / 1 2 switch weapon · E use · M mute', 13, COLORS.dim);
  // 数值导入的自检提示（左下角）。有错就只显示错，不要和「已导入」叠在同一行
  const tn = [];
  if (TUNER_STATUS.error) tn.push(['Tuner: ' + TUNER_STATUS.error, COLORS.red]);
  else if (TUNER_STATUS.source) {
    tn.push([`Tuner values loaded from ${TUNER_STATUS.source} (${TUNER_STATUS.applied.length} changes)`, COLORS.dim]);
    if (TUNER_STATUS.skipped?.length) tn.push([`${TUNER_STATUS.skipped.length} field(s) ignored — see console (__dev.tuner())`, COLORS.red]);
  }
  tn.forEach(([msg, color], i) => text(scene, 8, 630 - i * 16, msg, 12, color, { ox: 0, oy: 1, wrap: 700 }));
  // 背景里飘几颗南瓜
  for (let k = 0; k < 6; k++) {
    const p = scene.add.image(60 + k * 168, 650, tex(scene, 'pickup_pumpkin')).setAlpha(0.35);
    p.setScale((30 + (k % 3) * 14) / (imageInfo('pickup_pumpkin')?.w || p.width));
    scene.tweens.add({ targets: p, y: -40, angle: (k % 2 ? 1 : -1) * 90, duration: 9000 + k * 1200, delay: k * 900, repeat: -1 });
  }
  scene.cameras.main.fadeIn(400, 18, 13, 10);
  scene.input.keyboard.once('keydown-ENTER', onStart);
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
    const lines = [`Field ${stats.level} · Room ${stats.room} / ${stats.total ?? 12}`, `Monsters defeated: ${stats.kills}`];
    const st = text(scene, 480, 342, lines.join('\n'), 18, COLORS.dim).setAlpha(0).setLineSpacing(8);
    scene.tweens.add({ targets: st, alpha: 1, duration: 400, delay: 800 });
  }
  const retry = button(scene, 480, 420, 'Try Again (R)', () => onRetry?.(), 260).setAlpha(0);
  const btn = button(scene, 480, 484, 'Return to Title', onBack, 260).setAlpha(0);
  scene.tweens.add({ targets: [retry, btn], alpha: 1, duration: 300, delay: 1000 });
  scene.input.keyboard.once('keydown-ENTER', onBack);
  if (onRetry) scene.input.keyboard.once('keydown-R', onRetry);
}

/** 通关画面：先显示 VICTORY，再黑屏白字 */
export function buildVictory(scene, { onBack }) {
  const shade = scene.add.rectangle(480, 320, 960, 640, 0x000000, 0.6);
  const big = text(scene, 480, 300, 'VICTORY', 84, COLORS.gold).setScale(0.3);
  scene.tweens.add({ targets: big, scale: 1, duration: 600, ease: 'Back.Out' });
  scene.time.delayedCall(1600, () => {
    scene.tweens.add({ targets: shade, fillAlpha: 1, duration: 800 });
    scene.tweens.add({ targets: big, alpha: 0, duration: 600 });
    scene.time.delayedCall(900, () => {
      const l1 = text(scene, 480, 250, 'The Rutabaga defeated the Pumpkin King and took back everything.', 22, '#ffffff', { wrap: 900 }).setStroke('#000000', 0).setAlpha(0);
      const l2 = text(scene, 480, 320, 'This Halloween, the first lantern shines again.', 18, '#d8d8d8').setStroke('#000000', 0).setAlpha(0);
      scene.tweens.add({ targets: l1, alpha: 1, duration: 900 });
      scene.tweens.add({ targets: l2, alpha: 1, duration: 900, delay: 900 });
      const btn = button(scene, 480, 430, 'Return to Title', onBack, 260).setAlpha(0);
      scene.tweens.add({ targets: btn, alpha: 1, duration: 500, delay: 1800 });
    });
  });
}
