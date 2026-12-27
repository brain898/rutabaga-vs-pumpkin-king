// 地窖营地（大改造第一期）：两局之间的据点。花灯火买永久升级，看救出来的伙伴，开关午夜模式，出发。
// 存档在 core/save.js，升级表在 config/meta.js。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { save } from '../core/save.js';
import { tex, imageInfo, idleAnim } from '../core/assets.js';
import { sfx } from '../core/sfx.js';
import { softGlow } from '../room/scenery.js';
import { text, button, COLORS } from './style.js';
import { panelTexture, kitImage } from './kit.js';
import { touchHitArea } from './touch.js';

const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function buildCellar(scene, { onStart, onTitle }) {
  // ---------- 底：地窖背景图（cellar_bg，第二期批次 3）轻压暗 + 火塘上一团火光；缺图时退回压暗的标题图 ----------
  const own = imageInfo('cellar_bg');
  const bgKey = tex(scene, 'cellar_bg', 'title_bg', 'ground_level1');
  const bg = scene.add.image(480, 320, bgKey);
  const bi = imageInfo(bgKey) || { w: 960, h: 640 };
  bg.setScale(Math.max(960 / bi.w, 640 / bi.h)).setTint(own ? 0xb8a8a0 : 0x4a3a40);
  scene.add.rectangle(480, 320, 960, 640, 0x0c0808, own ? 0.42 : 0.55);
  // 火光叠在背景图的火塘上（原图 865,450 → 屏幕约 540,282）
  const fire = own ? softGlow(scene, 540, 282, 520, 0xff8a2e, 0.26) : softGlow(scene, 480, 330, 700, 0xff8a2e, 0.28);
  scene.tweens.add({ targets: fire, alpha: 0.18, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

  text(scene, 480, 40, 'THE ROOT CELLAR', 38, COLORS.gold);
  const d = save.data;
  text(scene, 480, 76, `Nights: ${d.runs}   ·   Victories: ${d.wins}${d.best ? `   ·   Best: ${fmtTime(d.best)}` : ''}`, 14, COLORS.dim);

  // 灯火余额（右上）
  const emIcon = scene.add.image(838, 40, tex(scene, 'fx_ember', 'pickup_pumpkin'));
  const ei = imageInfo(emIcon.texture.key) || { w: 64, h: 64 };
  emIcon.setScale(34 / Math.max(ei.w, ei.h));
  const emText = text(scene, 860, 41, '', 24, COLORS.orange, { ox: 0 });
  const showEmbers = () => emText.setText(String(save.data.embers));
  showEmbers();

  // ---------- 伙伴：三个位置，救出来的点亮 ----------
  text(scene, 480, 112, 'FRIENDS BY THE FIRE', 14, COLORS.orange);
  const R = CONFIG.story.RESCUES;
  R.forEach((r, i) => {
    const x = 480 + (i - 1) * 210, y = 182, cast = CONFIG.story.CAST[r.friend], got = save.hasRescued(i + 1);
    const key = tex(scene, cast.portrait, 'hero');
    // 立绘的脚底在画布 97% 处：按脚底定位，矮个子（scale < 1）站在同一条地面上
    const ii = imageInfo(key) || { w: 100, h: 100 };
    const k = (78 / Math.max(ii.w, ii.h)) * (cast.scale || 1);
    const feet = y + 39;
    const img = scene.add.sprite(x, feet, key).setOrigin(0.5, 0.97).setScale(k);
    if (got) {
      if (cast.tint != null) img.setTint(cast.tint);
      // 有待机动画就播（原地呼吸），没有退回上下浮动
      const idle = idleAnim(cast.portrait);
      if (idle && scene.anims.exists(idle)) img.play({ key: idle, startFrame: i % 4 });
      else scene.tweens.add({ targets: img, y: feet - 4, duration: 700 + i * 90, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      softGlow(scene, x, y, 140, 0xffd36b, 0.18);
    } else img.setTintFill(0x1a1214).setAlpha(0.8);
    text(scene, x, y + 50, got ? cast.name : '???', 15, got ? COLORS.gold : COLORS.dim);
    text(scene, x, y + 70, got ? r.desc : `Trapped in Chapter ${['I', 'II', 'III'][i]}`, 12, got ? COLORS.text : COLORS.dim, { bold: false });
  });

  // ---------- 升级：两排各四个 ----------
  text(scene, 480, 282, 'OLD NEEP\'S WORKBENCH', 14, COLORS.orange);
  const ups = CONFIG.upgrades;
  const cards = ups.map((u, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = 480 + (col - 1.5) * 222, y = 352 + row * 112;
    // 卡片底：木框面板，内圈细线按状态换色（已拥有绿、买得起橙、买不起暗）；悬停买得起的换亮木框
    const skin = (rim, dark) => panelTexture(scene, 206, 96, { frame: 7, rim, dark });
    const SKIN = { full: skin('rgba(155,226,155,0.9)', true), afford: skin('rgba(255,179,90,0.9)', true), hover: skin('rgba(255,211,107,1)', false), locked: skin('rgba(120,96,84,0.6)', true) };
    const card = kitImage(scene, x, y, SKIN.locked);
    const g = scene.add.graphics();
    const title = text(scene, x, y - 22, u.label, 16, COLORS.gold);
    const desc = text(scene, x, y + 1, u.desc, 12, COLORS.text, { bold: false, wrap: 176 });
    const cost = text(scene, x, y + 24, '', 14, COLORS.orange);
    const zone = scene.add.zone(x, y, 206, 96).setInteractive({ useHandCursor: true });
    touchHitArea(zone);
    const draw = (hover) => {
      const lv = save.level(u.id), max = u.max || 1, full = lv >= max, afford = save.data.embers >= u.cost;
      card.setTexture(full ? SKIN.full : afford ? (hover ? SKIN.hover : SKIN.afford) : SKIN.locked);
      // 等级小点
      g.clear();
      for (let k = 0; k < max; k++) {
        g.fillStyle(0x1a1020, 1).fillCircle(x + 80 - k * 12, y - 24, 5);
        g.fillStyle(k < lv ? 0xffd36b : 0x4a3a34, 1).fillCircle(x + 80 - k * 12, y - 24, 3.5);
      }
      cost.setText(full ? 'OWNED' : `${u.cost} embers`).setColor(full ? '#9be29b' : afford ? COLORS.orange : COLORS.dim);
      title.setAlpha(full || afford ? 1 : 0.65);
    };
    zone.on('pointerover', () => draw(true));
    zone.on('pointerout', () => draw(false));
    zone.on('pointerdown', () => {
      if (save.buy(u.id)) {
        sfx.weaponGet?.();
        scene.tweens.add({ targets: [title, cost], scale: { from: 1.25, to: 1 }, duration: 260, ease: 'Back.Out' });
        showEmbers();
        cards.forEach((c) => c.draw(false));
      } else sfx.puff?.();
    });
    return { draw };
  });
  cards.forEach((c) => c.draw(false));

  // ---------- 午夜模式开关（通关一次后才有） ----------
  if (d.midnight) {
    const t = text(scene, 160, 596, '', 15, COLORS.text).setInteractive({ useHandCursor: true });
    touchHitArea(t);
    const show = () => t.setText(`Midnight Mode: ${run.mode === 'midnight' ? 'ON' : 'OFF'}`).setColor(run.mode === 'midnight' ? '#ff6a5e' : COLORS.dim);
    t.on('pointerdown', () => { run.mode = run.mode === 'midnight' ? 'normal' : 'midnight'; show(); sfx.bell?.(); });
    show();
    text(scene, 160, 616, 'clock in every fight · tougher foes · x1.5 embers', 11, COLORS.dim, { bold: false });
  } else run.mode = 'normal';

  button(scene, 480, 590, 'Begin the Night', () => go(onStart), 260, 54);
  const back = text(scene, 860, 596, 'Title', 15, COLORS.dim).setInteractive({ useHandCursor: true });
  touchHitArea(back);
  back.on('pointerdown', () => go(onTitle));
  let leaving = false;
  function go(fn) {
    if (leaving) return;
    leaving = true;
    scene.cameras.main.fadeOut(300, 10, 6, 6);
    scene.cameras.main.once('camerafadeoutcomplete', fn);
  }
  scene.input.keyboard.once('keydown-ENTER', () => go(onStart));
  scene.cameras.main.fadeIn(400, 10, 6, 6);
}
