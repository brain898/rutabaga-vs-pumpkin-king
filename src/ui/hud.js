// 战斗 HUD。负责人：子 agent E。
// 布局：主要放在画面最上面 1 格高的条带里（这条是栅栏和天空，不可走），不挡战斗区域。
//   左上：血条 + 「80/100」；右上：房间编号、南瓜数；上方正中：Boss 血条（只在 Boss 房，盖在出口门上）。
//   左下：两个武器格（美术文档第四节），压在下边栅栏上，只盖住可活动范围左下角约 0.3 格。
// 动效：血条低于 30% 闪烁、受伤抖一下；南瓜图标弹一下；当前武器格放大高亮、强化版金边；斧头扔出去格子变灰；Boss 狂暴变色。
// 大改造第一期：武器格上叠特技冷却的扇形；武器格右边是灯笼大招的灯火圈（满了发光、写 Q）；Boss 血条下面的名字跟着 BOSS_INFO 换。
import { CONFIG, GAME_W } from '../config/index.js';
import { run } from '../core/run-state.js';
import { EV, listen } from '../core/events.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { touchMode } from './touch.js';
import { text, button, COLORS } from './style.js';

// 血条框里面空白区域在图上的位置（量出来的比例）
const HP_IN = { x0: 0.222, x1: 0.868, y0: 0.59, y1: 0.845 };
const BOSS_IN = { x0: 0.197, x1: 0.93, y0: 0.43, y1: 0.745 };
const LOW_HP = 0.3;

export function createHud(scene) {
  const D = DEPTH.hud;
  const add = (o) => o.setDepth(D); // 摄像机不卷屏，不用 scrollFactor 0（摄像机放大时设 0 反而会错位）

  // ---------- 血条（框、填充、数字放在一个容器里，受伤时整体抖）----------
  const hpW = 250, hpX = 8, hpY = 2;
  const hpFrame = scene.add.image(0, 0, tex(scene, 'ui_hpbar')).setOrigin(0, 0);
  hpFrame.setScale(hpW / (imageInfo('ui_hpbar')?.w || hpFrame.width));
  const hpH = hpFrame.displayHeight;
  const hpRect = { x: HP_IN.x0 * hpW, y: HP_IN.y0 * hpH, w: (HP_IN.x1 - HP_IN.x0) * hpW, h: (HP_IN.y1 - HP_IN.y0) * hpH };
  const hpFill = scene.add.graphics();
  const hpText = text(scene, hpRect.x + hpRect.w + 14, hpRect.y + hpRect.h / 2, '', 16, COLORS.text, { ox: 0 });
  const hpBox = add(scene.add.container(hpX, hpY, [hpFrame, hpFill, hpText]));
  let hpShown = run.hp / run.maxHp(), hpTrail = hpShown, trailHold = 0, lastHp = run.hp;

  // ---------- 武器格 ----------
  const slots = run.weapons.map((_, i) => {
    const x = 34 + i * 54, y = 610;
    const frame = add(scene.add.image(x, y, tex(scene, 'ui_slot')));
    const frameBase = 44 / (imageInfo('ui_slot')?.w || frame.width);
    frame.setScale(frameBase);
    const gold = add(scene.add.graphics()).setDepth(D + 1); // 强化版金边
    const icon = add(scene.add.image(x, y, '__DEFAULT')).setVisible(false).setDepth(D + 1);
    const key = add(text(scene, x + 16, y + 17, String(i + 1), 12, COLORS.dim)).setDepth(D + 2);
    return { frame, frameBase, gold, icon, key, x, y };
  });

  // ---------- 南瓜、房间编号 ----------
  const pkIcon = add(scene.add.image(880, 32, tex(scene, 'pickup_pumpkin')));
  const pkBase = 36 / (imageInfo('pickup_pumpkin')?.w || pkIcon.width);
  pkIcon.setScale(pkBase);
  const pkText = add(text(scene, 902, 33, '', 20, COLORS.orange, { ox: 0 }));
  const info = run.roomInfo;
  if (info.type !== 'secret') {
    const map = add(button(scene, 710, 32, touchMode.enabled ? 'Map' : 'Map [Tab]', () => scene.openMap(), 110, 38));
    map.setName('route-button');
    map.on('pointerdown', (_pointer, _x, _y, event) => event.stopPropagation());
  }
  add(text(scene, 790, 33, `${info.level}-${info.room}`, 16, COLORS.dim));

  // ---------- 午夜时钟（改版 v3）：表盘 + 「10:42 PM」，最后 warn 秒变红闪；Boss 房不显示 ----------
  const clock = run.clockVisible ? makeClock(scene, GAME_W / 2, 36, D) : null;

  // ---------- 已拿的行为卡：血条下方，避开居中时钟及其弹跳范围 ----------
  const perkIcons = [];
  function drawPerks() {
    perkIcons.splice(0).forEach((o) => o.destroy());
    Object.keys(run.perks).forEach((id, i) => {
      const p = CONFIG.perks[id];
      if (!p) return;
      const k = tex(scene, p.icon, 'pickup_pumpkin');
      const bg = add(scene.add.circle(34 + i * 26, 82, 11, 0x1d140f, 0.85).setStrokeStyle(2, 0xffd36b));
      const ic = add(scene.add.image(34 + i * 26, 82, k)).setDepth(D + 1);
      const ii = imageInfo(k) || { w: ic.width, h: ic.height };
      ic.setScale(16 / Math.max(ii.w, ii.h));
      perkIcons.push(bg, ic);
    });
  }
  drawPerks();
  listen(scene, EV.CARD_PICKED, drawPerks);

  // ---------- Boss 血条（只在 Boss 房出现）----------
  const bossW = 340, bossY = 6;
  const bossFrame = add(scene.add.image(480, bossY, tex(scene, 'ui_bossbar')).setOrigin(0.5, 0)).setVisible(false);
  bossFrame.setScale(bossW / (imageInfo('ui_bossbar')?.w || bossFrame.width));
  const bossH = bossFrame.displayHeight;
  const bossInner = { x: 480 - bossW / 2 + BOSS_IN.x0 * bossW, y: bossY + BOSS_IN.y0 * bossH, w: (BOSS_IN.x1 - BOSS_IN.x0) * bossW, h: (BOSS_IN.y1 - BOSS_IN.y0) * bossH };
  const bossFill = add(scene.add.graphics()).setDepth(D + 1);
  const bossName = add(text(scene, 480, bossY + bossH + 4, 'THE PUMPKIN KING', 13, COLORS.gold)).setVisible(false);
  listen(scene, EV.BOSS_INFO, (e) => bossName.setText(e.name));
  const boss = { on: false, target: 1, shown: 1, trail: 1, enraged: false };
  if (run.roomInfo.boss) showBoss();

  function showBoss() {
    boss.on = true;
    bossFrame.setVisible(true); bossName.setVisible(true);
    drawBoss();
  }

  const grayed = {};

  // ---------- 特技冷却（武器格上的暗色扇形）、灯笼灯火圈 ----------
  const cdG = add(scene.add.graphics()).setDepth(D + 2);
  const LX = 34 + run.weapons.length * 54 + 14, LY = 610;
  const lanGlow = add(scene.add.circle(LX, LY, 26, 0xffd36b, 0)).setDepth(D);
  const lanG = add(scene.add.graphics()).setDepth(D + 1);
  const lamp = add(scene.add.image(LX, LY, 'lantern_icon')).setDepth(D + 2);
  lamp.setScale(39 / lamp.width);
  const lanKey = add(text(scene, LX + 17, LY + 15, touchMode.enabled ? '' : 'Q', 13, COLORS.dim)).setDepth(D + 3);
  const chain = add(text(scene, LX + 57, LY, '', 16, COLORS.gold)).setDepth(D + 2);
  const windows = scene.add.graphics().setDepth(D - 2);
  function drawWindows() {
    const p = scene.ctx.player;
    windows.clear();
    const active = p && !p.dead && !scene.cleared;
    chain.setVisible(active && p.perfectChain > 0);
    if (!active) return;
    if (p.perfectChain) chain.setText('×' + p.perfectChain);
    // A short blue arc refills at the feet. Gold drains during the guaranteed crit.
    const arc = (r, ratio, color) => {
      const a = Math.PI * 0.21, b = Math.PI * 0.79;
      windows.lineStyle(5, 0x24141a, 0.82).beginPath().arc(p.x, p.y, r, a, b).strokePath();
      windows.lineStyle(3, color, 1).beginPath().arc(p.x, p.y, r, a, a + (b - a) * ratio).strokePath();
    };
    if (p.dodgeCd > 0) arc(p.radius + 10, Math.max(0.001, 1 - p.dodgeCd / CONFIG.dodge.cd), 0x99e5ff);
    if (p.critLeft > 0) arc(p.radius + 16, p.critLeft / CONFIG.perfect.crit, 0xffd36b);
  }
  listen(scene, EV.PERFECT_DODGE, ({ chain: n }) => {
    scene.tweens.add({ targets: chain, scale: { from: 1.5, to: 1 }, duration: 230, ease: 'Back.Out' });
    if (n >= 2) {
      const slot = slots[run.activeSlot];
      const flash = add(scene.add.circle(slot.x, slot.y, 24).setStrokeStyle(3, 0xffdf82)).setDepth(D + 3);
      scene.tweens.add({ targets: flash, radius: 36, alpha: 0, duration: 350, onComplete: () => flash.destroy() });
    }
  });
  function drawSpecials() {
    cdG.clear();
    const ws = scene.ctx?.player?.weapons || [];
    slots.forEach((s, i) => {
      const w = ws[i];
      if (!w || !(w.scd > 0) || !w.scdMax) return;
      const k = Math.min(1, w.scd / w.scdMax), r = i === run.activeSlot ? 27 : 22;
      cdG.fillStyle(0x000000, 0.55).slice(s.x, s.y, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2, false).fillPath();
    });
  }
  function drawLantern() {
    const max = CONFIG.lantern.max, k = Math.min(1, run.lantern / max), full = k >= 1;
    lanG.clear();
    lanG.fillStyle(0x1d140f, 0.9).fillCircle(LX, LY, 19);
    // 里面的火：按灯火多少从下往上涨（画成一组横条，圆内裁切）
    lamp.setAlpha(0.48 + k * 0.52);
    lanG.lineStyle(3, 0x75462d).strokeCircle(LX, LY, 22);
    if (k > 0) lanG.lineStyle(3, full ? 0xffef9e : 0xffac42).beginPath()
      .arc(LX, LY, 22, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2).strokePath();
    lanKey.setColor(full ? COLORS.gold : COLORS.text);
    lanGlow.setFillStyle(0xffd36b, full ? 0.25 + 0.2 * Math.sin(scene.time.now / 160) : 0);
  }
  listen(scene, EV.LANTERN_CHANGED, (e) => {
    if (e.justFull) scene.tweens.add({ targets: [lanKey, lanGlow], scale: { from: 1.6, to: 1 }, duration: 300, ease: 'Back.Out' });
  });

  // ---------- 绘制 ----------
  function drawHp() {
    const max = run.maxHp(), k = Math.max(0, Math.min(1, hpShown));
    const low = run.hp / max < LOW_HP && run.hp > 0;
    const blink = low ? 0.55 + 0.45 * Math.sin(scene.time.now / 90) : 1;
    // 11/05 美术精修：凹槽底 + 掉血残影（浅橙，停一下再追上）+ 主体（上亮下暗两层）+ 顶部高光线 + 末端亮边
    const { x, y, w, h } = hpRect, fw = w * k;
    hpFill.clear().fillStyle(0x24070b, 1).fillRect(x, y, w, h);
    hpFill.fillStyle(0x000000, 0.35).fillRect(x, y, w, h * 0.3);
    if (hpTrail > k) hpFill.fillStyle(0xffc27a, 0.85).fillRect(x, y, w * Math.min(1, hpTrail), h);
    if (fw > 0) {
      hpFill.fillStyle(low ? 0xff4d5e : 0xd23545, blink).fillRect(x, y, fw, h);
      hpFill.fillStyle(low ? 0xff8a96 : 0xf0606c, blink).fillRect(x, y, fw, h * 0.45);
      hpFill.fillStyle(0x7a1420, 0.55 * blink).fillRect(x, y + h * 0.78, fw, h * 0.22);
      hpFill.fillStyle(0xffffff, 0.35 * blink).fillRect(x + 1, y + 1, Math.max(0, fw - 2), 1.2);
      if (k < 1) hpFill.fillStyle(0xffe0c0, 0.8).fillRect(x + fw - 1.5, y, 1.5, h);
    }
    if (low) hpFill.lineStyle(2, 0xffffff, 0.35 * (1 - blink) + 0.1).strokeRect(x, y, w, h);
    hpText.setText(`${Math.ceil(run.hp)}/${Math.round(max)}`);
    hpText.setColor(low ? '#ff9aa4' : COLORS.text);
  }
  function drawWeapons() {
    slots.forEach((s, i) => {
      const w = run.weapons[i];
      s.gold.clear();
      if (!w) { s.icon.setVisible(false); s.frame.setAlpha(0.5).setScale(s.frameBase).clearTint(); return; }
      const key = tex(scene, `weapon_${w.id}${w.enh ? '_plus' : ''}`, `weapon_${w.id}`);
      s.icon.setTexture(key).setVisible(true).setRotation(-Math.PI / 4);
      const info = imageInfo(key);
      const size = Math.max(info?.w || s.icon.width, info?.h || s.icon.height);
      const active = i === run.activeSlot;
      const mul = active ? 1.22 : 1;
      s.icon.setScale((40 / size) * mul);
      s.frame.setScale(s.frameBase * mul);
      s.frame.setAlpha(active ? 1 : 0.6).setTint(active ? 0xffe08a : 0xffffff);
      const gray = !!grayed[i];
      s.icon.setAlpha(gray ? 0.3 : active ? 1 : 0.6);
      if (gray) s.icon.setTint(0x888888); else s.icon.clearTint();
      if (w.enh) {
        const sz = 44 * mul;
        s.gold.lineStyle(3, 0xffd36b, active ? 1 : 0.7).strokeRoundedRect(s.x - sz / 2, s.y - sz / 2, sz, sz, 6);
      }
    });
  }
  function drawPumpkins(bounce) {
    pkText.setText('× ' + run.pumpkins);
    if (bounce) scene.tweens.add({ targets: pkIcon, scale: { from: pkBase * 1.45, to: pkBase }, duration: 240, ease: 'Back.Out' });
  }
  function drawBoss() {
    if (!boss.on) return;
    const { x, y, w, h } = bossInner;
    const col = boss.enraged ? 0xd02a4a : 0xff8a1f;
    bossFill.clear().fillStyle(0x3a1a05, 1).fillRect(x, y, w, h);
    if (boss.trail > boss.shown) bossFill.fillStyle(0xffffff, 0.8).fillRect(x, y, w * boss.trail, h); // 掉血白条
    bossFill.fillStyle(col, 1).fillRect(x, y, w * boss.shown, h);
    if (boss.enraged) bossFill.fillStyle(0xffffff, 0.12 + 0.1 * Math.sin(scene.time.now / 110)).fillRect(x, y, w * boss.shown, h);
  }

  // ---------- 事件 ----------
  listen(scene, EV.HP_CHANGED, (e) => {
    const hp = e?.hp ?? run.hp;
    if (hp < lastHp - 0.01) {
      trailHold = 0.35;
      scene.tweens.add({ targets: hpBox, x: { from: hpX - 5, to: hpX }, duration: 260, ease: 'Elastic.Out' });
      scene.tweens.add({ targets: hpBox, y: { from: hpY + 3, to: hpY }, duration: 200 });
    }
    lastHp = hp;
    drawHp();
  });
  listen(scene, EV.PUMPKINS_CHANGED, () => drawPumpkins(true));
  listen(scene, EV.WEAPONS_CHANGED, drawWeapons);
  listen(scene, EV.WEAPON_STATE, (e) => { grayed[e.slot] = e.grayed; drawWeapons(); });
  listen(scene, EV.BOSS_HP, (e) => {
    if (!boss.on) showBoss();
    boss.target = Math.max(0, e.hp / e.maxHp);
  });
  listen(scene, EV.BOSS_PHASE, (e) => {
    boss.enraged = e.phase >= 2;
    bossName.setColor(boss.enraged ? '#ff6a7e' : COLORS.gold);
    bossFrame.setTint(boss.enraged ? 0xff9a9a : 0xffffff);
    if (boss.enraged) scene.tweens.add({ targets: bossFrame, scaleX: { from: bossFrame.scaleX * 1.06, to: bossFrame.scaleX }, scaleY: { from: bossFrame.scaleY * 1.15, to: bossFrame.scaleY }, duration: 300 });
  });

  // 每帧：血条平滑、低血闪烁、Boss 血条平滑
  const onUpdate = (_t, dtMs) => {
    const dt = dtMs / 1000;
    const goal = Math.max(0, Math.min(1, run.hp / run.maxHp()));
    hpShown += (goal - hpShown) * Math.min(1, dt * 12);
    if (Math.abs(goal - hpShown) < 0.002) hpShown = goal;
    // 掉血残影：先停 0.35 秒，再追上；回血时直接跟上
    if (hpTrail > hpShown) { if ((trailHold -= dt) <= 0) hpTrail = Math.max(hpShown, hpTrail - dt * 0.6); } else hpTrail = hpShown;
    drawHp();
    drawSpecials();
    drawLantern();
    drawWindows();
    clock?.draw();
    if (boss.on) {
      boss.shown += (boss.target - boss.shown) * Math.min(1, dt * 14);
      if (boss.trail > boss.shown) boss.trail = Math.max(boss.shown, boss.trail - dt * 0.35); else boss.trail = boss.shown;
      drawBoss();
    }
  };
  scene.events.on('update', onUpdate);
  scene.events.once('shutdown', () => scene.events.off('update', onUpdate));

  drawHp();
  drawWeapons();
  drawPumpkins(false);
  return { clock, redraw() { hpShown = run.hp / run.maxHp(); drawHp(); drawWeapons(); drawPumpkins(false); } };
}

/** 午夜时钟：居中表盘（指针从 9 点走到 12 点）+ 下方文字时间 */
function makeClock(scene, x, y, D) {
  const g = scene.add.graphics();
  const dial = scene.add.container(x, y, [g]).setDepth(D);
  const label = text(scene, x, y + 43, '', 16, COLORS.text).setDepth(D);
  listen(scene, EV.CLOCK_HOUR, () => {
    scene.tweens.killTweensOf(dial);
    dial.setScale(1);
    scene.tweens.add({ targets: dial, scale: 1.3, duration: 180, ease: 'Back.Out', yoyo: true, hold: 60 });
  });
  const cfg = CONFIG.midnight;
  return {
    dial, label,
    draw() {
      const h = run.clockHour, left = run.clock.limit - run.clock.t, mid = run.clock.midnight;
      const warn = !mid && left <= cfg.warn;
      const blink = warn ? 0.5 + 0.5 * Math.sin(scene.time.now / 80) : 1;
      g.clear();
      g.fillStyle(mid ? 0x4a1030 : 0x1d140f, 0.9).fillCircle(0, 0, 26);
      g.lineStyle(3, mid ? 0xff6a5e : warn ? 0xff6a5e : 0xffd36b, mid ? 1 : warn ? blink : 1).strokeCircle(0, 0, 26);
      // 刻度：12、3、6、9
      for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; g.fillStyle(0xbfae98, 1).fillCircle(Math.cos(a) * 21, Math.sin(a) * 21, 2); }
      // 分针转得快、时针慢（时针 9 点 → 12 点）
      const ha = ((h % 12) / 12) * Math.PI * 2 - Math.PI / 2, ma = ((h % 1) * Math.PI * 2) - Math.PI / 2;
      g.lineStyle(3, 0xf3e9dc, 1).lineBetween(0, 0, Math.cos(ha) * 13, Math.sin(ha) * 13);
      g.lineStyle(2, 0xff9a2e, 1).lineBetween(0, 0, Math.cos(ma) * 21, Math.sin(ma) * 21);
      if (mid) { label.setText('MIDNIGHT').setColor('#ff6a5e').setAlpha(1); return; }
      const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
      label.setText(`${hh > 12 ? hh - 12 : hh}:${String(mm).padStart(2, '0')} PM`).setColor(warn ? '#ff9aa4' : COLORS.text).setAlpha(warn ? 0.6 + 0.4 * blink : 1);
    },
  };
}
