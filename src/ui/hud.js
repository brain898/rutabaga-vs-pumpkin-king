// 战斗 HUD。负责人：子 agent E。
// 布局：主要放在画面最上面 1 格高的条带里（这条是栅栏和天空，不可走），不挡战斗区域。
//   左上：血条 + 「80/100」；右上：房间编号、南瓜数；上方正中：Boss 血条（只在 Boss 房，盖在出口门上）。
//   左下：两个武器格（美术文档第四节），压在下边栅栏上，只盖住可活动范围左下角约 0.3 格。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { EV, listen } from '../core/events.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { text, COLORS } from './style.js';

// 血条框里面空白区域在图上的位置（量出来的比例）
const HP_IN = { x0: 0.222, x1: 0.868, y0: 0.59, y1: 0.845 };
const BOSS_IN = { x0: 0.197, x1: 0.93, y0: 0.43, y1: 0.745 };

export function createHud(scene) {
  const D = DEPTH.hud;
  const add = (o) => o.setDepth(D); // 摄像机不卷屏，不用 scrollFactor 0（摄像机放大时设 0 反而会错位）

  // 血条
  const hpW = 250;
  const hpFrame = add(scene.add.image(8, 2, tex(scene, 'ui_hpbar')).setOrigin(0, 0));
  hpFrame.setScale(hpW / (imageInfo('ui_hpbar')?.w || hpFrame.width));
  const hpH = hpFrame.displayHeight;
  const hpRect = { x: 8 + HP_IN.x0 * hpW, y: 2 + HP_IN.y0 * hpH, w: (HP_IN.x1 - HP_IN.x0) * hpW, h: (HP_IN.y1 - HP_IN.y0) * hpH };
  const hpFill = add(scene.add.graphics()).setDepth(D + 1);
  const hpText = add(text(scene, hpRect.x + hpRect.w + 14, hpRect.y + hpRect.h / 2, '', 16, COLORS.text, { ox: 0 }));

  // 武器格
  const slots = run.weapons.map((_, i) => {
    const x = 34 + i * 54, y = 610;
    const frame = add(scene.add.image(x, y, tex(scene, 'ui_slot')));
    frame.setScale(44 / (imageInfo('ui_slot')?.w || frame.width));
    const icon = add(scene.add.image(x, y, '__DEFAULT')).setVisible(false);
    const key = add(text(scene, x + 16, y + 17, String(i + 1), 12, COLORS.dim));
    return { frame, icon, key, x, y };
  });

  // 南瓜
  const pkIcon = add(scene.add.image(880, 32, tex(scene, 'pickup_pumpkin')));
  pkIcon.setScale(36 / (imageInfo('pickup_pumpkin')?.w || pkIcon.width));
  const pkText = add(text(scene, 902, 33, '', 20, COLORS.orange, { ox: 0 }));

  // 房间编号
  const info = run.roomInfo;
  add(text(scene, 790, 33, `${info.level}-${info.room}`, 16, COLORS.dim));

  // Boss 血条（有 Boss 时才显示）
  const bossW = 340;
  const bossFrame = add(scene.add.image(480, 6, tex(scene, 'ui_bossbar')).setOrigin(0.5, 0)).setVisible(false);
  bossFrame.setScale(bossW / (imageInfo('ui_bossbar')?.w || bossFrame.width));
  const bossFill = add(scene.add.graphics()).setDepth(D + 1);
  const bossName = add(text(scene, 480, 58, CONFIG.boss.name.toUpperCase(), 14, COLORS.gold)).setVisible(false);

  const grayed = {};

  function drawHp() {
    const max = run.maxHp(), k = Math.max(0, Math.min(1, run.hp / max));
    hpFill.clear().fillStyle(0x3a0d12, 1).fillRect(hpRect.x, hpRect.y, hpRect.w, hpRect.h);
    hpFill.fillStyle(k < 0.3 ? 0xff4d5e : 0xd93a4a, 1).fillRect(hpRect.x, hpRect.y, hpRect.w * k, hpRect.h);
    hpText.setText(`${Math.ceil(run.hp)}/${Math.round(max)}`);
  }
  function drawWeapons() {
    slots.forEach((s, i) => {
      const w = run.weapons[i];
      if (!w) { s.icon.setVisible(false); s.frame.setAlpha(0.5); return; }
      const key = tex(scene, `weapon_${w.id}${w.enh ? '_plus' : ''}`, `weapon_${w.id}`);
      s.icon.setTexture(key).setVisible(true).setRotation(-Math.PI / 4);
      const iw = imageInfo(key)?.w || s.icon.width;
      s.icon.setScale(40 / iw);
      const active = i === run.activeSlot;
      s.frame.setAlpha(active ? 1 : 0.6).setTint(active ? 0xffe08a : 0xffffff);
      s.icon.setAlpha(grayed[i] ? 0.3 : active ? 1 : 0.6);
    });
  }
  function drawPumpkins() { pkText.setText('× ' + run.pumpkins); }
  function drawBoss(hp, max) {
    const inner = { x: 480 - bossW / 2 + BOSS_IN.x0 * bossW, y: 6 + BOSS_IN.y0 * bossFrame.displayHeight };
    const w = (BOSS_IN.x1 - BOSS_IN.x0) * bossW, h = (BOSS_IN.y1 - BOSS_IN.y0) * bossFrame.displayHeight;
    bossFrame.setVisible(true);
    bossName.setVisible(true);
    bossFill.clear().fillStyle(0x3a1a05, 1).fillRect(inner.x, inner.y, w, h);
    bossFill.fillStyle(0xff8a1f, 1).fillRect(inner.x, inner.y, w * Math.max(0, hp / max), h);
  }

  listen(scene, EV.HP_CHANGED, drawHp);
  listen(scene, EV.PUMPKINS_CHANGED, drawPumpkins);
  listen(scene, EV.WEAPONS_CHANGED, drawWeapons);
  listen(scene, EV.WEAPON_STATE, (e) => { grayed[e.slot] = e.grayed; drawWeapons(); });
  listen(scene, EV.BOSS_HP, (e) => drawBoss(e.hp, e.maxHp));
  drawHp();
  drawWeapons();
  drawPumpkins();
  return { redraw() { drawHp(); drawWeapons(); drawPumpkins(); } };
}
