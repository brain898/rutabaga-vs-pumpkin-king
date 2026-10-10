// 结算界面（占位版）：卡牌三选一。负责人：子 agent E，补上重抽、老虎机、武器栏满时的替换选择，按美术文档第四节第 2 小节排版。
import { run } from '../core/run-state.js';
import { rollOffer, isRare, cardText } from '../core/cards.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, button, COLORS } from './style.js';

/**
 * 在 RewardScene 里搭结算界面。
 * @param {Phaser.Scene} scene
 * @param {{ onContinue: () => void }} o 选完点 Continue 时调用，由场景负责进下一个房间
 */
export function buildReward(scene, { onContinue }) {
  scene.add.rectangle(480, 320, 960, 640, 0x120d0a, 0.92);
  text(scene, 480, 70, 'ROOM CLEARED', 40, COLORS.gold);
  text(scene, 480, 112, 'Pick one card', 18, COLORS.dim);
  const pk = text(scene, 860, 40, '', 20, COLORS.orange);
  const showPk = () => pk.setText('Pumpkins × ' + run.pumpkins);
  showPk();

  let picked = -1;
  const offer = rollOffer(3);
  const cards = offer.map((card, i) => {
    const x = 270 + i * 210, y = 330;
    const key = isRare(card) ? 'card_rare' : 'card_common';
    const bg = scene.add.image(0, 0, tex(scene, key));
    bg.setScale(170 / (imageInfo(key)?.w || bg.width));
    const t = cardText(card);
    const icon = scene.add.image(0, -bg.displayHeight * 0.17, tex(scene, t.icon));
    icon.setScale(62 / (imageInfo(t.icon)?.w || icon.width));
    const title = text(scene, 0, bg.displayHeight * 0.2, t.title, 17, '#3a2412').setStroke('#f3e2c0', 3);
    const line = text(scene, 0, bg.displayHeight * 0.31, t.line, 15, '#5a3416').setStroke('#f3e2c0', 3);
    const c = scene.add.container(x, y, [bg, icon, title, line]).setSize(bg.displayWidth, bg.displayHeight).setInteractive({ useHandCursor: true });
    c.on('pointerover', () => { if (picked < 0) c.setScale(1.05); });
    c.on('pointerout', () => { if (picked < 0) c.setScale(1); });
    c.on('pointerdown', () => {
      if (picked >= 0) return;
      picked = i;
      run.applyCard(card);
      cards.forEach((o, j) => { o.setScale(j === i ? 1.08 : 0.95).setAlpha(j === i ? 1 : 0.4); });
      next.setEnabled(true);
    });
    return c;
  });

  const next = button(scene, 480, 560, 'Continue →', () => onContinue()).setEnabled(false);
  return { cards, next };
}
