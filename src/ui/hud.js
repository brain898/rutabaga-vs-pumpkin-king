// 战斗 HUD。负责人：子 agent E。
// 布局：主要放在画面最上面 1 格高的条带里（这条是栅栏和天空，不可走），不挡战斗区域。
//   左上：血条 + 「80/100」；右上：房间编号、南瓜数；上方正中：Boss 血条（只在 Boss 房，盖在出口门上）。
//   左下：两个武器格（美术文档第四节），压在下边栅栏上，只盖住可活动范围左下角约 0.3 格。
// 动效：血条低于 30% 闪烁、受伤抖一下；南瓜图标弹一下；当前武器格放大高亮、强化版金边；斧头扔出去格子变灰；Boss 狂暴变色。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { EV, listen } from '../core/events.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { text, COLORS } from './style.js';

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
  let hpShown = run.hp / run.maxHp(), lastHp = run.hp;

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
  add(text(scene, 790, 33, `${info.level}-${info.room}`, 16, COLORS.dim));

  // ---------- Boss 血条（只在 Boss 房出现）----------
  const bossW = 340, bossY = 6;
  const bossFrame = add(scene.add.image(480, bossY, tex(scene, 'ui_bossbar')).setOrigin(0.5, 0)).setVisible(false);
  bossFrame.setScale(bossW / (imageInfo('ui_bossbar')?.w || bossFrame.width));
  const bossH = bossFrame.displayHeight;
  const bossInner = { x: 480 - bossW / 2 + BOSS_IN.x0 * bossW, y: bossY + BOSS_IN.y0 * bossH, w: (BOSS_IN.x1 - BOSS_IN.x0) * bossW, h: (BOSS_IN.y1 - BOSS_IN.y0) * bossH };
  const bossFill = add(scene.add.graphics()).setDepth(D + 1);
  const bossName = add(text(scene, 480, bossY + bossH + 4, 'THE PUMPKIN KING', 13, COLORS.gold)).setVisible(false);
  const boss = { on: false, target: 1, shown: 1, trail: 1, enraged: false };
  if (run.roomInfo.boss) showBoss();

  function showBoss() {
    boss.on = true;
    bossFrame.setVisible(true); bossName.setVisible(true);
    drawBoss();
  }

  const grayed = {};

  // ---------- 绘制 ----------
  function drawHp() {
    const max = run.maxHp(), k = Math.max(0, Math.min(1, hpShown));
    const low = run.hp / max < LOW_HP && run.hp > 0;
    const blink = low ? 0.55 + 0.45 * Math.sin(scene.time.now / 90) : 1;
    hpFill.clear().fillStyle(0x3a0d12, 1).fillRect(hpRect.x, hpRect.y, hpRect.w, hpRect.h);
    hpFill.fillStyle(low ? 0xff4d5e : 0xd93a4a, blink).fillRect(hpRect.x, hpRect.y, hpRect.w * k, hpRect.h);
    if (low) hpFill.lineStyle(2, 0xffffff, 0.35 * (1 - blink) + 0.1).strokeRect(hpRect.x, hpRect.y, hpRect.w, hpRect.h);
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
      const iw = imageInfo(key)?.w || s.icon.width;
      const active = i === run.activeSlot;
      const mul = active ? 1.22 : 1;
      s.icon.setScale((40 / iw) * mul);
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
    drawHp();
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
  return { redraw() { hpShown = run.hp / run.maxHp(); drawHp(); drawWeapons(); drawPumpkins(false); } };
}
