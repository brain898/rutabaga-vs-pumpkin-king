// 篝火和雕刻的选择界面（大改造第一期）。叠在暂停的房间上面，选完 onDone(true)，取消 onDone(false)。
//   mode 'rest'：两块牌子二选一，休息（回 REST.heal% 最大血量）或雕刻（进 carve）
//   mode 'carve'：上面一排是手上还没雕过的武器，选一把后下面出两条雕刻路线，选一条生效
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { tex, imageInfo } from '../core/assets.js';
import { sfx } from '../core/sfx.js';
import { text, button, COLORS } from './style.js';

/** 一块可点的牌子：深色圆角板 + 图标 + 标题 + 说明 */
function panel(scene, x, y, w, h, { icon, title, desc, tint, rot = 0 }, onClick) {
  const g = scene.add.graphics();
  const draw = (hover) => {
    g.clear().fillStyle(hover ? 0x3a2618 : 0x2a1c14, 0.97).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    g.lineStyle(4, hover ? 0xffd36b : 0x8a5a32, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 14);
  };
  draw(false);
  const key = tex(scene, icon, 'pickup_pumpkin');
  const ic = scene.add.image(0, -h * 0.17, key).setRotation(rot);
  const ii = imageInfo(key) || { w: ic.width, h: ic.height };
  ic.setScale((Math.min(w, h) * 0.42) / Math.max(ii.w, ii.h));
  if (tint != null) ic.setTint(tint);
  const t = text(scene, 0, h * 0.17, title, 20, COLORS.gold);
  const d = text(scene, 0, h * 0.32, desc, 14, COLORS.text, { wrap: w - 24, bold: false });
  const c = scene.add.container(x, y, [g, ic, t, d]).setSize(w, h).setInteractive({ useHandCursor: true });
  c.on('pointerover', () => { draw(true); scene.tweens.add({ targets: c, scale: 1.04, duration: 90 }); });
  c.on('pointerout', () => { draw(false); scene.tweens.add({ targets: c, scale: 1, duration: 90 }); });
  c.on('pointerdown', () => onClick());
  c.setScale(0.6).setAlpha(0);
  scene.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 260, ease: 'Back.Out' });
  return c;
}

export function buildChoice(scene, { mode, canCarve, onDone }) {
  scene.add.rectangle(480, 320, 960, 640, 0x120d0a, 0.86).setInteractive();
  let done = false;
  const finish = (v) => { if (done) return; done = true; onDone?.(v); };
  let objs = [];
  const clear = () => { objs.forEach((o) => o.destroy()); objs = []; };

  function rest() {
    clear();
    objs.push(text(scene, 480, 90, 'THE CAMPFIRE', 36, COLORS.gold));
    objs.push(text(scene, 480, 132, 'Choose one. The fire will not last the night.', 16, COLORS.dim));
    const heal = Math.round(run.maxHp() * CONFIG.rest.heal / 100);
    objs.push(panel(scene, 330, 330, 260, 300, { icon: 'pickup_heart', title: 'Rest', desc: `Recover ${heal} HP` }, () => {
      run.heal(heal);
      sfx.heart?.();
      finish(true);
    }));
    const carve = panel(scene, 630, 330, 260, 300, { icon: 'weapon_sword_plus', title: 'Carve', desc: canCarve ? 'Carve a weapon: new power, +15% damage' : 'All your weapons are already carved', rot: -Math.PI / 4 }, () => { if (canCarve) pickWeapon(true); });
    if (!canCarve) carve.setAlpha(0.4);
    objs.push(carve);
  }

  function pickWeapon(fromRest) {
    clear();
    const list = run.weapons.map((w, slot) => ({ w, slot })).filter((x) => x.w && !x.w.carve);
    objs.push(text(scene, 480, 90, 'CARVE A WEAPON', 36, COLORS.gold));
    objs.push(text(scene, 480, 132, 'Pick the weapon to carve', 16, COLORS.dim));
    const xs = list.length === 1 ? [480] : [330, 630];
    list.forEach(({ w, slot }, i) => {
      objs.push(panel(scene, xs[i], 320, 240, 260, { icon: `weapon_${w.id}`, title: CONFIG.weapons[w.id].name, desc: 'Choose a carving next', rot: -Math.PI / 4 }, () => pickCarve(slot, fromRest)));
    });
    objs.push(button(scene, 480, 560, fromRest ? 'Back' : 'Cancel', () => (fromRest ? rest() : finish(false)), 180, 46));
  }

  function pickCarve(slot, fromRest) {
    clear();
    const w = run.weapons[slot], C = CONFIG.carvings[w.id];
    objs.push(text(scene, 480, 90, `CARVE THE ${CONFIG.weapons[w.id].name.toUpperCase()}`, 34, COLORS.gold));
    objs.push(text(scene, 480, 132, 'One path only. Choose well.', 16, COLORS.dim));
    ['a', 'b'].forEach((k, i) => {
      objs.push(panel(scene, 330 + i * 300, 330, 260, 300, { icon: `weapon_${w.id}_plus`, title: C[k].label, desc: C[k].desc, rot: -Math.PI / 4 }, () => {
        run.carveWeapon(slot, k);
        sfx.weaponGet?.();
        finish(true);
      }));
    });
    objs.push(button(scene, 480, 560, 'Back', () => pickWeapon(fromRest), 180, 46));
  }

  if (mode === 'rest') rest(); else pickWeapon(false);
  scene.input.keyboard.on('keydown-ESC', () => finish(false));
}
