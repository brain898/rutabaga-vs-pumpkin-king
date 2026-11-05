// 大改造第一期的特殊房间：篝火、商店、救援笼子，以及战斗房清完后冒出来的刻字石。
// 都用现有素材拼（树桩、火焰特效、主角图换色当伙伴、柱子当石头），第二期出了新图再换。
// 交互统一走 interactables：走近显示提示，按 E（触屏点 Use）触发；同一时间只认最近的一个。
import Phaser from 'phaser';
import { CONFIG, GAME_W, RENDER_SCALE, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { save } from '../core/save.js';
import { tex, imageInfo } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';
import { floatText, burst } from '../core/fx.js';
import { sfx } from '../core/sfx.js';
import { softGlow } from './scenery.js';

const FONT = 'Trebuchet MS, Verdana, sans-serif';
const label = (scene, x, y, str, size, color) => scene.add.text(x, y, str, {
  fontFamily: FONT, fontSize: size + 'px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: 4,
  resolution: RENDER_SCALE, align: 'center',
}).setDepth(DEPTH.hud - 40);

/**
 * 交互点管理：add({ x, y, r, prompt: () => string, onUse, enabled?: () => boolean })。
 * update() 每帧找离主角最近、在范围内、可用的一个，显示提示；按 E / 触屏 Use 时调用它的 onUse。
 */
export function setupInteract(scene) {
  const list = [];
  const prompt = label(scene, 0, 0, '', 14, '#ffd36b').setOrigin(0.5, 1).setVisible(false);
  let pressed = false;
  scene.input.keyboard.addKey('E').on('down', () => { pressed = true; });
  return {
    add(o) { list.push(o); return o; },
    remove(o) { const i = list.indexOf(o); if (i >= 0) list.splice(i, 1); },
    get size() { return list.length; },
    update() {
      const p = scene.ctx.player;
      let best = null, bd = Infinity;
      if (p && !p.dead && !scene.overlay) {
        for (const o of list) {
          if (o.enabled && !o.enabled()) continue;
          const d = Math.hypot(p.x - o.x, p.y - o.y);
          if (d < o.r && d < bd) { best = o; bd = d; }
        }
      }
      if (list.length) scene.touchInput?.setUse(!!best);
      const used = scene.touchInput?.consume('use');
      if (best) {
        prompt.setVisible(true).setPosition(best.x, best.y - (best.h ?? cells(1.4)))
          .setText(`${scene.touchInput ? 'Use' : 'E'}: ${best.prompt()}`);
        if (pressed || used) best.onUse();
      } else prompt.setVisible(false);
      pressed = false;
    },
  };
}

/** 一个树桩台子 + 上面浮着的图标 + 下面一行字。返回 { base, item, glow, text, setItem(key, size), clear() } */
function stand(scene, x, y, glowColor) {
  const base = scene.add.image(x, y, tex(scene, 'obs_stump')).setOrigin(0.5, 0.95);
  base.setScale(cells(1.05) / (imageInfo('obs_stump')?.w || base.width)).setDepth(y);
  const glow = softGlow(scene, x, y - cells(1.05), cells(1.7), glowColor, 0.45).setDepth(y + 1);
  const item = scene.add.image(x, y - cells(1.05), '__DEFAULT').setDepth(y + 2);
  const text = label(scene, x, y + 8, '', 13, '#ffd36b').setOrigin(0.5, 0);
  scene.tweens.add({ targets: item, y: item.y - 7, duration: 820, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  scene.tweens.add({ targets: glow, alpha: 0.25, duration: 900, yoyo: true, repeat: -1 });
  return {
    base, item, glow, text,
    setItem(key, size, rot = 0, tint = null) {
      const k = tex(scene, key, 'pickup_pumpkin');
      item.setTexture(k).setVisible(true).setRotation(rot);
      const ii = imageInfo(k) || { w: item.width, h: item.height };
      item.setScale(cells(size) / Math.max(ii.w, ii.h));
      if (tint != null) item.setTint(tint); else item.clearTint();
    },
    clear() { item.setVisible(false); glow.setVisible(false); text.setText(''); },
  };
}

/** 还有没雕刻过的武器吗 */
const canCarve = () => run.weapons.some((w) => w && !w.carve);

/** 篝火房：中间一堆篝火，按 E 二选一（休息回血 / 雕刻武器），用过就灭成小火 */
export function setupRest(scene, interact) {
  const x = cells(7.5), y = cells(4.9);
  const logs = scene.add.image(x, y, tex(scene, 'obs_pile_logs')).setOrigin(0.5, 0.95);
  logs.setScale(cells(1.6) / (imageInfo('obs_pile_logs')?.w || logs.width)).setDepth(y - 2);
  const fk = tex(scene, 'fx_ember');
  const fire = scene.add.image(x, y - cells(0.25), fk).setOrigin(0.5, 0.95).setDepth(y);
  const fs = cells(1.5) / (imageInfo(fk)?.w || fire.width);
  fire.setScale(fs);
  scene.tweens.add({ targets: fire, scaleY: fs * 1.12, scaleX: fs * 0.94, duration: 220, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  const glow = softGlow(scene, x, y - cells(0.6), cells(5), 0xffa040, 0.55).setDepth(DEPTH.ground + 3);
  scene.tweens.add({ targets: glow, alpha: 0.35, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  const zone = scene.add.zone(x, y - cells(0.25), cells(1.3), cells(0.5));
  scene.ctx.groups.solids.add(zone);
  label(scene, GAME_W / 2, cells(2.2), 'A campfire. Rest a while, or carve your weapon.', 15, '#ffb35a').setOrigin(0.5).setAlpha(0.85);
  let used = false;
  const sparks = scene.time.addEvent({
    delay: 140, loop: true, callback: () => {
      const s = scene.add.circle(x + Phaser.Math.Between(-16, 16), y - cells(0.8), 2 + Math.random() * 2, Math.random() < 0.5 ? 0xffd36b : 0xff8a3a).setDepth(y + 1);
      scene.tweens.add({ targets: s, y: s.y - 50 - Math.random() * 40, x: s.x + Phaser.Math.Between(-20, 20), alpha: 0, duration: 900, onComplete: () => s.destroy() });
    },
  });
  interact.add({
    x, y: y - cells(0.3), r: cells(1.9), h: cells(1.8),
    enabled: () => !used,
    prompt: () => 'sit by the fire',
    onUse: () => scene.openChoice?.('rest', { canCarve: canCarve() }, (picked) => {
      if (!picked) return;
      used = true;
      sparks.remove();
      scene.tweens.add({ targets: fire, alpha: 0.45, duration: 600 });
      scene.tweens.add({ targets: glow, alpha: 0.15, duration: 600 });
    }),
  });
  return { update() {} };
}

/** 商店：四个台子（回血、卡牌、武器、雕刻），站上去按 E 花南瓜买 */
export function setupShop(scene, interact) {
  const S = CONFIG.shop, P = S.prices, ctx = scene.ctx;
  label(scene, GAME_W / 2, cells(1.9), "MANGEL'S STALL", 22, '#ffd36b').setOrigin(0.5);
  label(scene, GAME_W / 2, cells(2.45), 'Pumpkins for goods. No refunds. Probably no curses.', 13, '#bfae98').setOrigin(0.5);
  const owned = new Set(run.weapons.filter(Boolean).map((w) => w.id));
  const pool = save.unlockedWeapons().filter((id) => !owned.has(id));
  const wid = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  const wEnh = Math.random() < 0.3;
  const goods = [
    { kind: 'heart', price: P.heart, name: `Heal ${S.heartHeal}`, icon: 'pickup_heart', size: 0.8 },
    { kind: 'card', price: P.card, name: 'Pick a card', icon: 'card_rare', size: 0.95 },
    wid ? { kind: 'weapon', price: P.weapon + (wEnh ? 3 : 0), name: `${CONFIG.weapons[wid].name}${wEnh ? ' (carved)' : ''}`, icon: wEnh ? `weapon_${wid}_plus` : `weapon_${wid}`, size: 1.0, rot: -Math.PI / 4 } : null,
    { kind: 'carve', price: P.carve, name: 'Carve a weapon', icon: 'weapon_sword_plus', size: 1.0, rot: -Math.PI / 4 },
  ].filter(Boolean);
  const xs = goods.map((_, i) => 7.5 + (i - (goods.length - 1) / 2) * 2.3);
  goods.forEach((g, i) => {
    const x = cells(xs[i]), y = cells(5.0);
    const st = stand(scene, x, y, 0xffc060);
    st.setItem(g.icon, g.size, g.rot || 0);
    st.text.setText(`${g.name}\n${g.price} pumpkins`);
    g.sold = false;
    interact.add({
      x, y: y - cells(0.2), r: cells(0.95), h: cells(2.1),
      enabled: () => !g.sold,
      prompt: () => (g.kind === 'carve' && !canCarve() ? 'nothing left to carve' : run.pumpkins >= g.price ? `buy (${g.price})` : `need ${g.price} pumpkins`),
      onUse: () => buy(g, st),
    });
  });
  function buy(g, st) {
    const p = ctx.player;
    if (g.kind === 'carve' && !canCarve()) return;
    if (run.pumpkins < g.price) { floatText(scene, p.x, p.y - 60, 'Not enough pumpkins', '#bfae98'); return; }
    const finish = () => {
      run.spendPumpkins(g.price);
      g.sold = true;
      st.clear();
      st.text.setText('SOLD');
      sfx.weaponGet?.();
      p.view.squash(1.15, 0.9);
    };
    if (g.kind === 'heart') {
      finish();
      const h = run.heal(S.heartHeal);
      floatText(scene, p.x, p.y - 60, '+' + Math.round(h), '#7fd46b');
    } else if (g.kind === 'card') {
      finish();
      scene.openOverlay?.('cards');
    } else if (g.kind === 'weapon') {
      const r = run.giveWeapon(wid, wEnh);
      if (r.result === 'full') run.replaceWeapon(run.activeSlot, wid, wEnh);
      else if (r.slot >= 0) run.setActiveSlot(r.slot);
      finish();
      floatText(scene, p.x, p.y - 60, `+ ${CONFIG.weapons[wid].name}`, '#ffd36b');
    } else if (g.kind === 'carve') {
      scene.openChoice?.('carve', {}, (picked) => { if (picked) finish(); });
    }
  }
  return { update() {} };
}

/**
 * 救援房：房间中间一个笼子，里面关着这一关的伙伴（CAST 的立绘）。打完所有波次后 RoomScene 调 openCage、friendLeaves。
 * 笼子是实心的，主角和怪都进不去。
 */
export function setupRescue(scene) {
  const r = CONFIG.story.RESCUES[scene.ctx.info.level - 1];
  const cast = r ? CONFIG.story.CAST[r.friend] : null;
  const x = cells(7.5), y = cells(4.4);
  const key = tex(scene, cast?.portrait, 'hero');
  const friend = scene.add.image(x, y - 2, key).setOrigin(0.5, 0.97).setDepth(y - 1);
  friend.setScale((cells(1.25) * (cast?.scale || 1)) / (imageInfo(key)?.h || friend.height));
  if (cast?.tint) friend.setTint(cast.tint);
  const glow = softGlow(scene, x, y - cells(0.6), cells(2.4), 0xfff0b0, 0.35).setDepth(y - 2);
  scene.tweens.add({ targets: friend, y: friend.y - 4, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
  // 笼子：底座 + 竖条 + 顶盖（代码画）
  const w = cells(1.6), h = cells(1.9);
  const cage = scene.add.graphics().setDepth(y + 1);
  cage.fillStyle(0x2a1a14, 1).fillRoundedRect(x - w / 2 - 6, y - 8, w + 12, 16, 6);
  cage.lineStyle(5, 0x3a2a24, 1);
  for (let i = 0; i <= 6; i++) { const bx = x - w / 2 + (w * i) / 6; cage.lineBetween(bx, y - 4, bx, y - h); }
  cage.fillStyle(0x3a2a24, 1).fillRoundedRect(x - w / 2 - 8, y - h - 10, w + 16, 14, 7);
  cage.lineStyle(2, 0x8a6a4a, 1).strokeRoundedRect(x - w / 2 - 8, y - h - 10, w + 16, 14, 7);
  const zone = scene.add.zone(x, y - cells(0.3), w + 8, cells(0.7));
  scene.ctx.groups.solids.add(zone);
  const name = label(scene, x, y + 12, cast ? `${cast.name} is trapped!` : '', 14, '#9be29b').setOrigin(0.5, 0);
  return {
    openCage() {
      scene.tweens.add({ targets: cage, y: -h * 1.2, alpha: 0, duration: 600, ease: 'Back.In' });
      zone.destroy();
      name.setText(cast ? cast.name : '');
      burst(scene, x, y - cells(0.8), 0xfff0b0, 14);
      scene.tweens.add({ targets: glow, alpha: 0.7, duration: 400 });
    },
    friendLeaves() {
      scene.tweens.add({ targets: [friend, glow], alpha: 0, y: '-=40', duration: 900, ease: 'Quad.In' });
      name.setText('');
    },
    update() {},
  };
}

/** 刻字石：清场后在空地冒出一根发光的柱子，按 E 读一段刻字（onRead） */
export function spawnLoreStone(scene, interact, pos, onRead) {
  const { x, y } = pos;
  const key = tex(scene, 'obs_pillar');
  const img = scene.add.image(x, y, key).setOrigin(0.5, 0.95).setDepth(y).setAlpha(0);
  img.setScale(cells(0.9) / (imageInfo('obs_pillar')?.w || img.width)).setTint(0xd8c8ff);
  const glow = softGlow(scene, x, y - cells(0.8), cells(2), 0xb8a0ff, 0).setDepth(y + 1);
  scene.tweens.add({ targets: img, alpha: 1, duration: 500 });
  scene.tweens.add({ targets: glow, alpha: 0.6, duration: 500, onComplete: () => scene.tweens.add({ targets: glow, alpha: 0.3, duration: 900, yoyo: true, repeat: -1 }) });
  burst(scene, x, y - cells(0.5), 0xc8b0ff, 10);
  floatText(scene, x, y - cells(1.8), 'Something is carved here...', '#c8b0ff');
  let read = false;
  interact.add({
    x, y: y - cells(0.2), r: cells(1.3), h: cells(2.2),
    enabled: () => !read,
    prompt: () => 'read the carving',
    onUse: () => {
      read = true;
      scene.tweens.add({ targets: glow, alpha: 0.08, duration: 400 });
      img.clearTint();
      onRead();
    },
  });
}
