// 结算界面：卡牌三选一 + 重抽 + 老虎机 + 武器栏满时的替换选择。负责人：子 agent E。
import Phaser from 'phaser';
// 改版 v3：叠在房间上面（房间暂停、半透明能看见），分两种模式：
//   mode 'cards'：清完战斗房，三张卡居中 + 重抽，选一张点 Continue；
//   mode 'slots'：老虎机房里按 E 打开，只有老虎机，Leave 关掉。'both' = 旧的一页全放（调试用）。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { EV, listen } from '../core/events.js';
import { rollOffer, isRare, cardText } from '../core/cards.js';
import { tex, imageInfo } from '../core/assets.js';
import { save } from '../core/save.js';
import { text, button, COLORS } from './style.js';
import { slotSfx } from './slot-sfx.js';
import { touchHitArea } from './touch.js';

// 卡面模板上各部分的位置（占卡面高度的比例，从上往下量）：圆框中心、标题行、效果行
const CARD_LAYOUT = {
  card_common: { iconY: 0.388, titleY: 0.715, lineY: 0.81 },
  card_rare: { iconY: 0.396, titleY: 0.715, lineY: 0.81 },
};

// 卡牌和老虎机的位置
const CARD_W = 160;
const CARD_XS = [115, 290, 465];
const CARD_Y = 265;
const MACHINE0 = { x: 760, y: 300, h: 420 };
// 老虎机贴图（542×768）里三个卷轴窗口的中心和大小（量出来的像素）
const WIN = { xs: [116, 245, 380], y: 423, w: 100, h: 156 };
const LEVER = { x: 493, y: 262 };

const wname = (id) => (CONFIG.weapons[id]?.name || id).toUpperCase();
const wkey = (scene, id, enh) => tex(scene, enh ? `weapon_${id}_plus` : `weapon_${id}`, `weapon_${id}`);

/**
 * 在 RewardScene 里搭结算界面。
 * @param {Phaser.Scene} scene
 * @param {{ onContinue: () => void }} o 选完点 Continue 时调用，由场景负责进下一个房间
 */
export function buildReward(scene, { onContinue, mode = 'cards' }) {
  const D = CONFIG.drops;
  const ids = CONFIG.weaponIds;
  // 'perks'：挑战房过关的奖励，只出行为卡
  const showCards = mode !== 'slots', showSlots = mode === 'slots' || mode === 'both';
  const XS = showSlots ? CARD_XS : [300, 480, 660];
  const MACHINE = { ...MACHINE0, x: showCards ? MACHINE0.x : 480 };
  scene.add.rectangle(480, 320, 960, 640, 0x120d0a, showSlots ? 0.9 : 0.8);
  text(scene, 480, 38, showCards ? 'ROOM CLEARED' : 'LUCKY SLOTS', 36, COLORS.gold);
  const hint = text(scene, showSlots && showCards ? 290 : 480, showCards ? 112 : 76, showCards ? 'Pick one card (1 / 2 / 3)' : 'Two of a kind wins that weapon. Three wins it enhanced.', 16, COLORS.dim);

  // ---------- 南瓜数（右上，花了实时更新）----------
  const pkIcon = scene.add.image(850, 36, tex(scene, 'pickup_pumpkin'));
  pkIcon.setScale(34 / (imageInfo('pickup_pumpkin')?.w || pkIcon.width));
  const pk = text(scene, 872, 37, '', 22, COLORS.orange, { ox: 0 });
  const showPk = () => pk.setText('× ' + run.pumpkins);
  showPk();
  // 叠在房间上面时，房间的 HUD 里已经有南瓜数（会实时更新），这里不再重复显示
  pkIcon.setVisible(false);
  pk.setVisible(false);
  const sc0 = pkIcon.scaleX;

  let picked = -1;
  let offer = [];
  let cardObjs = [];
  let spinning = false;
  let pending = null; // 武器栏满了，等玩家选替换哪一栏
  let done = false;

  // ---------- 卡牌 ----------
  function makeCard(card, i) {
    const { kids, W, H } = cardFace(scene, card, CARD_W);
    const num = text(scene, -W / 2 + 14, -H / 2 + 12, String(i + 1), 14, COLORS.dim).setAlpha(0.9);
    kids.push(num);
    const c = scene.add.container(XS[i], CARD_Y, kids).setSize(W, H).setInteractive({ useHandCursor: true });
    c.card = card;
    c.on('pointerover', () => { if (picked !== i && !blocked()) scene.tweens.add({ targets: c, scale: 1.06, duration: 90 }); });
    c.on('pointerout', () => { if (picked !== i) scene.tweens.add({ targets: c, scale: c.restScale ?? 1, duration: 90 }); });
    // 点卡只是选中，可以改选；点 Continue 才真正生效
    c.on('pointerdown', () => select(i));
    return c;
  }

  function dealCards(flip = true) {
    cardObjs.forEach((c) => c.destroy());
    picked = -1;
    offer = rollOffer(3, mode === 'perks');
    cardObjs = offer.map((card, i) => {
      const c = makeCard(card, i);
      if (flip) {
        c.setScale(0, 1);
        scene.tweens.add({ targets: c, scaleX: 1, duration: 260, delay: 60 + i * 110, ease: 'Back.Out', onComplete: () => { c.scaleY = 1; } });
      }
      return c;
    });
    refresh();
  }

  function select(i) {
    if (blocked() || !offer[i]) return;
    picked = i;
    cardObjs.forEach((o, j) => {
      o.restScale = j === i ? 1.08 : 0.95;
      scene.tweens.add({ targets: o, scale: o.restScale, alpha: j === i ? 1 : 0.55, duration: 110 });
    });
    refresh();
  }

  const blocked = () => !!pending || done;

  // ---------- 重抽 ----------
  // 营地升级 Lucky Charm：每间房第一次重抽免费
  const rerollCost = () => (save.level('reroll') && run.rerollCount === 0 ? 0 : D.rerollBase + D.rerollInc * run.rerollCount);
  const reroll = !showCards ? null : priceButton(scene, XS[1], 425, 'Reroll', () => {
    const cost = rerollCost();
    if (blocked() || spinning || run.pumpkins < cost) return;
    if (!run.spendPumpkins(cost)) return;
    run.rerollCount++;
    dealCards(true);
  });

  let spin = null, msg = null;
  if (showSlots) {
    // ---------- 老虎机 ----------
    slotSfx.warm();
    const mS = MACHINE.h / (imageInfo('slot_machine')?.h || 768);
    const mW = (imageInfo('slot_machine')?.w || 542) * mS;
    const mLeft = MACHINE.x - mW / 2, mTop = MACHINE.y - MACHINE.h / 2;
    const mx = (px) => mLeft + px * mS, my = (py) => mTop + py * mS;
    const machine = scene.add.image(MACHINE.x, MACHINE.y, tex(scene, 'slot_machine')).setScale(mS);
    const winW = WIN.w * mS, winH = WIN.h * mS, GAP = 54, ICON = 44;

    const reels = WIN.xs.map((px, i) => {
      const cx = mx(px), cy = my(WIN.y);
      const mg = scene.make.graphics({ x: 0, y: 0, add: false });
      mg.fillStyle(0xffffff).fillRect(cx - winW / 2, cy - winH / 2, winW, winH);
      const mask = mg.createGeometryMask();
      const strip = [0, 1, 2, 3].map(() => scene.add.image(cx, cy, '__DEFAULT').setVisible(false));
      strip.forEach((s) => s.setMask(mask));
      const result = scene.add.image(cx, cy, '__DEFAULT').setVisible(false);
      result.setMask(mask);
      const q = text(scene, cx, cy, '?', 34, '#6b3f22').setStroke('#f3e2c0', 4);
      const glow = scene.add.rectangle(cx, cy, winW, winH, 0xffd36b, 0).setStrokeStyle(0);
      return { cx, cy, strip, result, q, glow, phase: Math.random() * 100, spinning: false, order: ids.slice().sort(() => Math.random() - 0.5) };
    });

    function fitIcon(img, key) {
      img.setTexture(key).setRotation(-Math.PI / 4);
      const info = imageInfo(key);
      const size = Math.max(info?.w || img.width, info?.h || img.height);
      img.setScale(ICON / size * 1.1);
    }
    function tickReels(dt) {
      reels.forEach((r, i) => {
        if (!r.spinning) return;
        r.phase += dt * 1100;
        const base = Math.floor(r.phase / GAP), off = r.phase % GAP;
        // 每转过两个图标咔哒一声：一个卷轴约 10 次/秒，停下时咔哒自然变稀
        const beat = Math.floor(base / 2);
        if (beat !== r.beat) { r.beat = beat; slotSfx.tick(i); }
        r.strip.forEach((s, k) => {
          const id = r.order[(base + k) % r.order.length];
          fitIcon(s, wkey(scene, id, false));
          s.setVisible(true).setPosition(r.cx, r.cy + (k - 1.5) * GAP + off - GAP / 2);
        });
      });
    }
    const onUpdate = (_t, dtMs) => tickReels(dtMs / 1000);
    scene.events.on('update', onUpdate);
    scene.events.once('shutdown', () => scene.events.off('update', onUpdate));

    const leverZone = scene.add.zone(mx(LEVER.x), my(LEVER.y + 70), 56, 200).setInteractive({ useHandCursor: true });
    touchHitArea(leverZone);

    const slotCost = () => D.slotBase + D.slotInc * run.slotCount;
    msg = text(scene, MACHINE.x, showCards ? 531 : 538, '', 16, COLORS.text, { wrap: 300 });
    spin = priceButton(scene, showCards ? MACHINE.x : 370, showCards ? 566 : 588, 'Spin', () => doSpin());
    leverZone.on('pointerdown', () => doSpin());

    function puff() {
      // 没中：机器冒一股烟
      for (let k = 0; k < 7; k++) {
        const c = scene.add.circle(MACHINE.x - 40 + Math.random() * 80, mTop + 60, 10 + Math.random() * 8, 0xb8b0a8, 0.8);
        scene.tweens.add({ targets: c, y: mTop - 40 - Math.random() * 40, x: c.x + (Math.random() - 0.5) * 50, scale: 2.6, alpha: 0, duration: 900 + Math.random() * 400, delay: k * 70, ease: 'Sine.Out', onComplete: () => c.destroy() });
      }
    }
    function popText(str, color, size = 30, dy = 0) {
      const t = text(scene, MACHINE.x, my(WIN.y) - 70 + dy, str, size, color).setDepth(30).setScale(0.2);
      scene.tweens.add({ targets: t, scale: 1, duration: 280, ease: 'Back.Out' });
      scene.tweens.add({ targets: t, y: t.y - 36, alpha: 0, delay: 1100, duration: 500, onComplete: () => t.destroy() });
    }
    function popWeapon(id, enh) {
      const img = scene.add.image(MACHINE.x, my(WIN.y) + 10, wkey(scene, id, enh)).setDepth(29).setRotation(-Math.PI / 4);
      const info = imageInfo(wkey(scene, id, enh));
      const s = 110 / Math.max(info?.w || img.width, info?.h || img.height);
      img.setScale(s * 0.2);
      scene.tweens.add({ targets: img, scale: s, y: my(WIN.y) - 30, duration: 380, ease: 'Back.Out' });
      scene.tweens.add({ targets: img, alpha: 0, y: img.y - 60, delay: 1200, duration: 450, onComplete: () => img.destroy() });
    }
    function goldFlash() {
      const f = scene.add.rectangle(480, 320, 960, 640, 0xffd36b, 0.7).setDepth(25);
      scene.tweens.add({ targets: f, alpha: 0, duration: 800, onComplete: () => f.destroy() });
      for (let k = 0; k < 16; k++) {
        const s = scene.add.star(MACHINE.x, my(WIN.y), 5, 3, 9, 0xffe28a).setDepth(26);
        const a = (k / 16) * Math.PI * 2;
        scene.tweens.add({ targets: s, x: MACHINE.x + Math.cos(a) * 150, y: my(WIN.y) + Math.sin(a) * 120, alpha: 0, angle: 180, duration: 800, ease: 'Cubic.Out', onComplete: () => s.destroy() });
      }
      scene.tweens.add({ targets: machine, scale: { from: mS * 1.06, to: mS }, duration: 400 });
    }

    function doSpin() {
      const cost = slotCost();
      if (blocked() || spinning || run.pumpkins < cost) return;
      if (!run.spendPumpkins(cost)) return;
      run.slotCount++;
      spinning = true;
      msg.setText('');
      refresh();
      slotSfx.lever();
      const forced = scene.rewardForce; // 调试用：scene.rewardForce = ['axe','axe','bow'] 指定下一次结果
      scene.rewardForce = null;
      const res = forced || [0, 1, 2].map(() => ids[Math.floor(Math.random() * ids.length)]);
      scene.tweens.add({ targets: machine, scaleY: { from: mS * 0.97, to: mS }, duration: 160 });
      const stops = D.slotStopMs || [650, 1000, 1350];
      reels.forEach((r, i) => {
        r.result.setVisible(false);
        r.q.setVisible(false);
        r.spinning = true;
        scene.time.delayedCall(stops[i], () => {
          r.spinning = false;
          slotSfx.reelStop(i);
          r.strip.forEach((s) => s.setVisible(false));
          fitIcon(r.result, wkey(scene, res[i], false));
          r.result.setVisible(true).setY(r.cy - 26);
          scene.tweens.add({ targets: r.result, y: r.cy, duration: 160, ease: 'Bounce.Out' });
        });
      });
      scene.time.delayedCall(stops[2] + 220, () => { spinning = false; resolveSlot(res, cost); });
    }

    function resolveSlot(res, cost) {
      const cnt = {};
      res.forEach((id) => { cnt[id] = (cnt[id] || 0) + 1; });
      let best = null, n = 0;
      for (const id in cnt) if (cnt[id] > n) { n = cnt[id]; best = id; }
      reels.forEach((r, i) => {
        if (n >= 2 && res[i] === best) {
          r.glow.setFillStyle(0xffd36b, 0.5);
          scene.tweens.add({ targets: r.glow, fillAlpha: 0, duration: 900 });
        }
      });
      if (n < 2) {
        slotSfx.lose();
        puff();
        popText('No luck', '#bfae98', 26);
        msg.setText('No luck. Three different.');
        refresh();
        return;
      }
      const enh = n === 3;
      if (enh) slotSfx.jackpot(); else slotSfx.win();
      const r = run.giveWeapon(best, enh);
      if (enh) { goldFlash(); popText('JACKPOT', COLORS.gold, 44); }
      if (r.result === 'full') {
        if (CONFIG.rules.fullSlotsPolicy === 'ask') {
          popWeapon(best, enh);
          openReplace(best, enh);
        } else {
          msg.setText(`Slots full. ${wname(best)} lost.`);
        }
      } else if (r.result === 'duplicate') {
        if (D.refund) {
          run.addPumpkins(cost);
          msg.setText(`You already have ${wname(best)}. Refunded ${cost}.`);
          if (!enh) popText(`${wname(best)} again`, COLORS.dim, 22);
        } else {
          msg.setText(`You already have ${wname(best)}. Wasted.`);
        }
      } else {
        popWeapon(best, enh);
        const label = r.result === 'upgraded' ? `${wname(best)} UPGRADED` : `+ ${wname(best)}`;
        if (!enh) popText(label, COLORS.gold, 32);
        msg.setText(enh ? `JACKPOT! ${wname(best)} (enhanced)` : `+ ${wname(best)}`);
      }
      showPk();
      refresh();
    }
  }

  // ---------- 武器栏满了：替换哪一把或放弃 ----------
  const modal = [];
  function openReplace(id, enh) {
    pending = { id, enh };
    refresh();
    const D2 = 40;
    const dim = scene.add.rectangle(480, 320, 960, 640, 0x000000, 0.65).setDepth(D2).setInteractive();
    const panel = scene.add.rectangle(480, 320, 520, 330, 0x2a1b12).setStrokeStyle(5, 0x1a1020).setDepth(D2 + 1);
    const head = text(scene, 480, 190, 'Weapon slots full', 26, COLORS.gold).setDepth(D2 + 2);
    const key = wkey(scene, id, enh);
    const ic = scene.add.image(380, 240, key).setDepth(D2 + 2).setRotation(-Math.PI / 4);
    const info = imageInfo(key);
    ic.setScale(52 / Math.max(info?.w || ic.width, info?.h || ic.height) * 1.2);
    const sub = text(scene, 420, 240, `New: ${wname(id)}${enh ? ' (enhanced)' : ''}`, 20, COLORS.text, { ox: 0 }).setDepth(D2 + 2);
    modal.push(dim, panel, head, ic, sub);
    const choose = (slot) => {
      if (slot >= 0) run.replaceWeapon(slot, id, enh);
      msg?.setText(slot >= 0 ? `Slot ${slot + 1} replaced with ${wname(id)}` : `Left ${wname(id)} behind`);
      modal.splice(0).forEach((o) => o.destroy());
      pending = null;
      refresh();
    };
    [0, 1].forEach((s) => {
      const w = run.weapons[s];
      const b = button(scene, 480, 300 + s * 56, `Replace slot ${s + 1}${w ? ': ' + wname(w.id) + (w.enh ? '+' : '') : ''}`, () => choose(s), 360, 46).setDepth(D2 + 2);
      modal.push(b);
    });
    modal.push(button(scene, 480, 420, 'Give up', () => choose(-1), 360, 46).setDepth(D2 + 2));
  }

  // ---------- Continue ----------
  const next = button(scene, showCards ? 480 : 600, showCards ? 580 : 588, showCards ? 'Continue →' : 'Leave', () => doContinue(), showCards ? 220 : 200, showCards ? 52 : 46).setEnabled(!showCards);
  function doContinue() {
    if ((showCards && picked < 0) || spinning || pending || done) return;
    done = true;
    if (showCards) run.applyCard(offer[picked]);
    onContinue();
  }

  // ---------- 刷新按钮状态 ----------
  function refresh() {
    const rc = rerollCost();
    reroll?.setPrice(rc);
    reroll?.setEnabled(!blocked() && !spinning && run.pumpkins >= rc);
    if (spin) {
      const sc = D.slotBase + D.slotInc * run.slotCount;
      spin.setPrice(sc);
      spin.setEnabled(!blocked() && !spinning && run.pumpkins >= sc);
    }
    next?.setEnabled((!showCards || picked >= 0) && !spinning && !pending && !done);
    if (showCards) hint.setText(picked >= 0 ? 'Press Continue (Enter) when ready' : 'Pick one card (1 / 2 / 3)');
  }

  // 南瓜数变化：实时更新，图标弹一下
  listen(scene, EV.PUMPKINS_CHANGED, () => {
    showPk();
    scene.tweens.add({ targets: pkIcon, scale: { from: sc0 * 1.4, to: sc0 }, duration: 220, ease: 'Back.Out' });
    refresh();
  });

  // ---------- 键盘：1 2 3 选卡，Enter = Continue ----------
  const kb = scene.input.keyboard;
  const onKey = (e) => {
    if (e.key === '1' || e.key === '2' || e.key === '3') select(Number(e.key) - 1);
    else if (e.key === 'Enter' || (!showCards && e.key === 'Escape')) doContinue();
  };
  kb.on('keydown', onKey);
  scene.events.once('shutdown', () => kb.off('keydown', onKey));

  if (showCards) dealCards(true);
  else refresh();
  const api = { get cards() { return cardObjs; }, get picked() { return picked; }, get pending() { return !!pending; }, get spinning() { return spinning; }, next, reroll, spin };
  scene.rewardUI = api; // 调试和冒烟测试用
  return api;
}

/**
 * 一张卡的卡面（模板 + 图标 + 两行字，高档卡加闪光），中心在 (0, 0)，由调用方放进容器。
 * @param {number} width 卡面显示宽度（像素）；minFont 缩小卡面时字号的下限
 * @returns {{ kids: Phaser.GameObjects.GameObject[], W: number, H: number }}
 */
export function cardFace(scene, card, width, minFont = 0) {
  const key = isRare(card) ? 'card_rare' : 'card_common';
  const bg = scene.add.image(0, 0, tex(scene, key));
  bg.setScale(width / (imageInfo(key)?.w || bg.width));
  const t = cardText(card);
  // 位置按卡面模板实测：圆框中心、文字框里的两行（比例相对卡面左上角）
  const L = CARD_LAYOUT[key] || CARD_LAYOUT.card_common;
  const W = bg.displayWidth, H = bg.displayHeight, at = (fy) => (fy - 0.5) * H;
  const fs = (n) => Math.max(minFont, Math.round(n * width / CARD_W));
  const icon = scene.add.image(0, at(L.iconY), tex(scene, t.icon));
  const ii = imageInfo(t.icon) || { w: icon.width, h: icon.height };
  icon.setScale((W * 0.4) / Math.max(ii.w, ii.h));
  const title = text(scene, 0, at(L.titleY), t.title, fs(t.perk ? 14 : 16), '#3a2412').setStroke('#f3e2c0', 3);
  const line = text(scene, 0, at(L.lineY), t.line, fs(t.perk ? 12 : 14), '#5a3416').setStroke('#f3e2c0', 3);
  const kids = [bg, icon, title, line];
  if (t.family) {
    // 流派小标签：「FIRE 1/3」，拿满 3 张有套装效果
    const f = t.family, tag = `${f.label.toUpperCase()} ${Math.min(3, f.have + (run.perks[card.perk] ? 0 : 1))}/3`;
    const lbl = text(scene, 0, at(0.585), tag, fs(11), f.color).setStroke('#2a1608', 4);
    const pill = scene.add.rectangle(0, at(0.585), lbl.width + 14, lbl.height + 2, 0x2a1608, 0.85).setStrokeStyle(2, Phaser.Display.Color.HexStringToColor(f.color).color, 0.9);
    kids.push(pill, lbl);
  }
  if (key === 'card_rare') {
    // 高档卡：金边（卡面本身是金边模板）+ 闪光
    for (let k = 0; k < 3; k++) {
      const s = scene.add.star((Math.random() - 0.5) * W * 0.8, (Math.random() - 0.5) * H * 0.7, 4, 2, 7, 0xfff2b0);
      s.setAlpha(0);
      scene.tweens.add({ targets: s, alpha: { from: 0, to: 1 }, scale: { from: 0.3, to: 1.2 }, angle: 90, duration: 700, yoyo: true, repeat: -1, delay: k * 380 + Math.random() * 300 });
      kids.push(s);
    }
  }
  return { kids, W, H };
}

/** 带南瓜价格的按钮：左边文字，右边南瓜图标 + 价格 */
function priceButton(scene, x, y, label, onClick) {
  const b = button(scene, x, y, label, onClick, 200, 46);
  b.label.setX(-30);
  const ic = scene.add.image(34, 0, tex(scene, 'pickup_pumpkin'));
  ic.setScale(26 / (imageInfo('pickup_pumpkin')?.w || ic.width));
  const price = text(scene, 52, 1, '', 20, COLORS.orange, { ox: 0 });
  b.add([ic, price]);
  b.setPrice = (n) => price.setText(String(n));
  return b;
}
