// 结算界面（占位版）：卡牌三选一。负责人：子 agent E，补上重抽、老虎机、武器栏满时的替换选择，按美术文档第四节第 2 小节排版。
import { run } from '../core/run-state.js';
import { rollOffer, isRare, cardText } from '../core/cards.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, button, COLORS } from './style.js';

// 卡面模板上各部分的位置（占卡面高度的比例，从上往下量）：圆框中心、标题行、效果行
const CARD_LAYOUT = {
  card_common: { iconY: 0.388, titleY: 0.715, lineY: 0.81 },
  card_rare: { iconY: 0.396, titleY: 0.715, lineY: 0.81 },
};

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
    // 位置按卡面模板实测：圆框中心、文字框里的两行（比例相对卡面左上角）
    const L = CARD_LAYOUT[key] || CARD_LAYOUT.card_common;
    const W = bg.displayWidth, H = bg.displayHeight, at = (fy) => (fy - 0.5) * H;
    const icon = scene.add.image(0, at(L.iconY), tex(scene, t.icon));
    const ii = imageInfo(t.icon) || { w: icon.width, h: icon.height };
    icon.setScale((W * 0.4) / Math.max(ii.w, ii.h));
    const title = text(scene, 0, at(L.titleY), t.title, 17, '#3a2412').setStroke('#f3e2c0', 3);
    const line = text(scene, 0, at(L.lineY), t.line, 15, '#5a3416').setStroke('#f3e2c0', 3);
    const c = scene.add.container(x, y, [bg, icon, title, line]).setSize(bg.displayWidth, bg.displayHeight).setInteractive({ useHandCursor: true });
    c.on('pointerover', () => { if (picked !== i) c.setScale(1.05); });
    c.on('pointerout', () => { if (picked !== i) c.setScale(1); });
    // 点卡只是选中，可以改选；点 Continue 才真正生效
    c.on('pointerdown', () => {
      picked = i;
      cards.forEach((o, j) => { o.setScale(j === i ? 1.08 : 0.95).setAlpha(j === i ? 1 : 0.55); });
      next.setEnabled(true);
    });
    return c;
  });

  const next = button(scene, 480, 560, 'Continue →', () => {
    if (picked < 0) return;
    run.applyCard(offer[picked]);
    onContinue();
  }).setEnabled(false);
  return { cards, next };
}
