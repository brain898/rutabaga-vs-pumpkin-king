// 路线图（大改造第一期）：Tab 打开，叠在暂停的房间上面。从下往上一排一排画本关的节点和连线，
// 走过的路亮着，当前房间一圈金光在跳，下一步能去的节点放大。Tab / Esc / 点击关掉。
import { CONFIG } from '../config/index.js';
import { run } from '../core/run-state.js';
import { DOOR_INFO } from '../core/route.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, COLORS } from './style.js';

export function buildMap(scene, { onDone }) {
  const map = run.map, cur = run.node;
  scene.add.rectangle(480, 320, 960, 640, 0x0c0809, 0.88).setInteractive();
  const lv = CONFIG.levels[map.level - 1];
  text(scene, 480, 34, `CHAPTER ${CONFIG.story.CHAPTERS[map.level - 1]?.numeral || map.level}  ·  ${lv.name}`, 24, COLORS.gold);
  text(scene, 480, 624, scene.sys.game.device.input.touch && !scene.input.keyboard ? 'Tap to close' : 'Tab / Esc / click to close', 13, COLORS.dim);

  const rows = map.rows, top = 92, bottom = 548;
  const yOf = (r) => bottom - ((bottom - top) * r) / (rows.length - 1);
  const xOf = (n) => 480 + (n.col - (n.width - 1) / 2) * 170;
  const visited = new Set(run.path);
  const curMap = map.byId.get(cur.id);
  const nextIds = new Set(curMap ? curMap.next : []);

  // 连线
  const g = scene.add.graphics();
  rows.forEach((row, r) => row.forEach((n) => n.next.forEach((id) => {
    const m = map.byId.get(id);
    const walked = visited.has(n.id) && visited.has(id);
    const open = n.id === cur.id;
    g.lineStyle(walked ? 5 : open ? 4 : 3, walked ? 0xffd36b : open ? 0xffb35a : 0x5a4a44, walked || open ? 1 : 0.8);
    g.lineBetween(xOf(n), yOf(r), xOf(m), yOf(r + 1));
  })));

  // 节点
  rows.forEach((row, r) => row.forEach((n) => {
    const x = xOf(n), y = yOf(r), d = DOOR_INFO[n.type] || DOOR_INFO.combat;
    const isCur = n.id === cur.id, isNext = nextIds.has(n.id), was = visited.has(n.id);
    const R = isCur ? 30 : isNext ? 27 : 23;
    const bg = scene.add.circle(x, y, R, was ? 0x3a2a1a : 0x1d140f).setStrokeStyle(isCur ? 5 : 3, isCur ? 0xffd36b : isNext ? 0xffb35a : was ? 0xbfae98 : 0x5a4a44);
    const key = tex(scene, d.icon, 'pickup_pumpkin');
    const ic = scene.add.image(x, y, key);
    const ii = imageInfo(key) || { w: ic.width, h: ic.height };
    ic.setScale((R * 1.35) / Math.max(ii.w, ii.h));
    if (n.type === 'elite' || n.type === 'guard') ic.setTint(0xff8a8a);
    // 救援房：图标换成这一关伙伴的立绘
    if (n.type === 'rescue') {
      const c = CONFIG.story.CAST[CONFIG.story.RESCUES[map.level - 1]?.friend];
      const fk = c && tex(scene, c.portrait, key);
      if (fk && fk !== key) { const fi = imageInfo(fk) || ii; ic.setTexture(fk).setScale((R * 1.6) / Math.max(fi.w, fi.h)); }
      if (c?.tint) ic.setTint(c.tint);
    }
    if (!was && !isNext && !isCur) { ic.setAlpha(0.75); bg.setAlpha(0.85); }
    if (isCur) scene.tweens.add({ targets: bg, scale: 1.12, duration: 500, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    if (isNext) scene.tweens.add({ targets: ic, y: y - 3, duration: 450, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    const lbl = d.label.length > 14 ? d.label.split(' ').slice(-1)[0] : d.label;
    text(scene, x, y + R + 11, lbl, 11, isNext ? '#ffd36b' : d.color, { bold: true }).setAlpha(was || isNext || isCur ? 1 : 0.7);
  }));
  text(scene, xOf(rows[0][0]) - 120, yOf(0), 'YOU STARTED HERE', 11, COLORS.dim).setAlpha(visited.has(rows[0][0].id) && cur.id !== rows[0][0].id ? 0.8 : 0);

  let closing = false;
  const close = () => { if (closing) return; closing = true; onDone?.(); };
  scene.input.on('pointerdown', close);
  scene.input.keyboard.on('keydown', (e) => { if (!e.repeat && ['Tab', 'Escape', 'Enter', ' '].includes(e.key)) { e.preventDefault?.(); close(); } });
}
