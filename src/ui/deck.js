// 隐藏房间（?secret=1）的卡牌祭坛：一屏摆出全部卡牌，随便拿。叠在房间上面（RoomScene.openOverlay('deck')）。
//   左键：加一张（数值卡可以叠，行为卡再点一次就去掉）；右键：去掉一张；Clear all 全部清空；Done / Enter / Esc 关掉。
// 上两排是数值卡（低档、高档各一排），下两排是行为卡。卡面画法和三选一共用 reward.js 的 cardFace。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { cardFace } from './reward.js';
import { text, button, COLORS } from './style.js';
import { touchMode } from './touch.js';

const CARD_W = 84;
const ROW_YS = [150, 272, 394, 516];
const GAP_X = 112;

/** 同一张卡（数值卡按 stat + val，行为卡按 id） */
const same = (a, b) => (a.perk ? a.perk === b.perk : !b.perk && a.stat === b.stat && a.val === b.val);

/**
 * @param {Phaser.Scene} scene
 * @param {{ onContinue: () => void }} o 关掉时调用
 */
export function buildDeck(scene, { onContinue }) {
  scene.add.rectangle(480, 320, 960, 640, 0x120d0a, 0.86);
  text(scene, 480, 26, 'CARD ALTAR', 26, COLORS.gold);
  text(scene, 480, 54, touchMode.enabled ? 'Tap a card to take  ·  Tap an active perk to remove  ·  Tap Done to return' : 'Left click: take  ·  Right click: remove  ·  Enter / Esc: done', 14, COLORS.dim);
  const summary = text(scene, 480, 80, '', 14, COLORS.text);

  // 数值卡按档位分两排（每个属性取最低值那张放上排），行为卡一排
  const stats = CONFIG.cards.slice().sort((a, b) => Object.keys(CONFIG.cardStats).indexOf(a.stat) - Object.keys(CONFIG.cardStats).indexOf(b.stat) || a.val - b.val);
  const low = [], high = [];
  for (const c of stats) (low.some((l) => l.stat === c.stat) ? high : low).push({ stat: c.stat, val: c.val, w: 0 });
  const perks = Object.keys(CONFIG.perks || {}).map((id) => ({ perk: id, w: 0 }));
  // 行为卡多了（大改造第一期 14 张），分两排
  const half = Math.ceil(perks.length / 2);
  const rows = [low, high, perks.slice(0, half), perks.slice(half)];

  const objs = [];
  rows.forEach((row, r) => {
    row.forEach((card, i) => {
      const x = 480 + (i - (row.length - 1) / 2) * GAP_X, y = ROW_YS[r];
      const { kids, W, H } = cardFace(scene, card, CARD_W, 9);
      const badgeBg = scene.add.circle(W / 2 - 12, -H / 2 + 12, 15, 0x6b3f22).setStrokeStyle(3, 0x1a1020);
      const badge = text(scene, W / 2 - 12, -H / 2 + 12, '', 14, COLORS.gold);
      const c = scene.add.container(x, y, [...kids, badgeBg, badge]).setSize(W, H).setInteractive({ useHandCursor: true });
      c.on('pointerover', () => scene.tweens.add({ targets: c, scale: 1.07, duration: 90 }));
      c.on('pointerout', () => scene.tweens.add({ targets: c, scale: 1, duration: 90 }));
      c.on('pointerdown', (p) => {
        if (p.rightButtonDown()) run.removeCard(card);
        else if (card.perk && run.perks[card.perk]) run.removeCard(card);
        else run.applyCard({ ...card });
        scene.tweens.add({ targets: c, scale: { from: 0.94, to: 1.07 }, duration: 120 });
        refresh();
      });
      objs.push({ card, c, badge, badgeBg });
    });
  });

  scene.input.mouse?.disableContextMenu();

  const clear = button(scene, 380, 606, 'Clear all', () => { run.clearCards(); refresh(); }, 180, 44);
  const done = button(scene, 580, 606, 'Done', () => close(), 180, 44);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    onContinue();
  }

  function refresh() {
    for (const o of objs) {
      const n = run.cards.filter((c) => same(o.card, c)).length;
      o.badge.setText(o.card.perk ? (n ? 'ON' : '') : n ? '×' + n : '').setFontSize(o.card.perk ? 11 : 14);
      o.badge.setVisible(n > 0);
      o.badgeBg.setVisible(n > 0);
      o.c.setAlpha(n > 0 || !o.card.perk ? 1 : 0.75);
    }
    const b = run.buffs;
    summary.setText(`HP ${Math.round(run.maxHp())}  ·  Crit +${b.crit}%  ·  Speed +${b.spd}%  ·  Attack +${b.atk}%  ·  Atk speed +${b.aspd}%  ·  ${run.cards.length} cards`);
    clear.setEnabled(run.cards.length > 0);
  }

  const kb = scene.input.keyboard;
  const onKey = (e) => { if (e.key === 'Enter' || e.key === 'Escape') close(); };
  kb.on('keydown', onKey);
  scene.events.once('shutdown', () => kb.off('keydown', onKey));

  refresh();
  const api = { objs, clear, done };
  scene.deckUI = api; // 调试和冒烟测试用
  return api;
}
