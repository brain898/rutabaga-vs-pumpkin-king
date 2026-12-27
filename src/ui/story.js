// 剧情界面（大改造第一期）：对话框（首领登场、救出伙伴、刻字石）和章节字卡（每关开头）。
// 都叠在暂停的房间上面，关掉时调 onDone。文本在 config/story.js。
import { CONFIG } from '../config/index.js';
import { tex, imageInfo } from '../core/assets.js';
import { text, COLORS } from './style.js';
import { touchHitArea } from './touch.js';
import { t } from '../core/i18n.js';

const TYPE_CPS = 55;

/**
 * 对话框：底部一条，左边头像、名字，右边打字机文字。点击 / 空格 / 回车 / E：没打完就打完，打完就下一句；Esc 跳过全部。
 * @param {{ lines: [string|null, string][], onDone: () => void }} o  说话人为 null 时是旁白（没有头像，斜体居中）
 */
export function buildDialogue(scene, { lines, onDone }) {
  const C = CONFIG.story.CAST;
  scene.add.rectangle(480, 320, 960, 640, 0x0a0608, 0.45).setInteractive();
  const boxY = 520, boxH = 170;
  const box = scene.add.graphics();
  box.fillStyle(0x1d140f, 0.96).fillRoundedRect(40, boxY - boxH / 2, 880, boxH, 14);
  box.lineStyle(4, 0x6b3f22, 1).strokeRoundedRect(40, boxY - boxH / 2, 880, boxH, 14);
  box.lineStyle(2, 0xffd36b, 0.35).strokeRoundedRect(48, boxY - boxH / 2 + 8, 864, boxH - 16, 10);
  const portraitBg = scene.add.circle(130, boxY, 62, 0x2a1d16).setStrokeStyle(3, 0xffd36b, 0.8);
  const portrait = scene.add.image(130, boxY + 8, '__DEFAULT');
  const name = text(scene, 215, boxY - 58, '', 20, COLORS.gold, { ox: 0 });
  const body = text(scene, 215, boxY - 26, '', 19, COLORS.text, { ox: 0, oy: 0, align: 'left', wrap: 670, bold: false });
  const hint = text(scene, 900, boxY + boxH / 2 - 18, '▼', 16, COLORS.dim, { ox: 1 });
  scene.tweens.add({ targets: hint, alpha: 0.2, duration: 450, yoyo: true, repeat: -1 });

  let i = -1, shown = 0, full = '', done = false;
  function show(k) {
    i = k;
    if (i >= lines.length) { finish(); return; }
    const [who, line] = lines[i];
    const cast = who ? C[who] : null;
    full = t(line); // 打字机逐字显示半截句子，要先整句翻译
    shown = 0;
    body.setText('');
    if (cast) {
      portraitBg.setVisible(true);
      const key = tex(scene, cast.portrait, 'hero');
      const ii = imageInfo(key) || { w: 100, h: 100 };
      portrait.setTexture(key).setVisible(true).setScale(130 / Math.max(ii.w, ii.h));
      if (cast.tint != null) portrait.setTint(cast.tint); else portrait.clearTint();
      name.setText(cast.name).setX(215);
      body.setX(215).setWordWrapWidth(670).setAlign('left').setOrigin(0, 0);
      portrait.setScale(portrait.scaleX * 0.8, portrait.scaleY * 1.15);
      scene.tweens.add({ targets: portrait, scaleX: portrait.scaleX / 0.8, scaleY: portrait.scaleY / 1.15, duration: 220, ease: 'Back.Out' });
    } else {
      portraitBg.setVisible(false);
      portrait.setVisible(false);
      name.setText('');
      body.setX(480).setWordWrapWidth(780).setAlign('center').setOrigin(0.5, 0);
    }
  }
  function advance() {
    if (done) return;
    if (shown < full.length) { shown = full.length; body.setText(full); return; }
    show(i + 1);
  }
  function finish() {
    if (done) return;
    done = true;
    scene.tweens.add({ targets: scene.children.list, alpha: 0, duration: 180, onComplete: () => onDone?.() });
  }
  const hit = scene.add.zone(480, 320, 960, 640).setInteractive();
  touchHitArea?.(hit);
  hit.on('pointerdown', advance);
  const onKey = (e) => {
    if (e.repeat) return;
    if (e.key === 'Escape') finish();
    else if ([' ', 'Enter', 'e', 'E'].includes(e.key)) advance();
  };
  scene.input.keyboard.on('keydown', onKey);
  scene.events.on('update', (_t, dms) => {
    if (done || shown >= full.length) return;
    shown = Math.min(full.length, shown + (dms / 1000) * TYPE_CPS);
    body.setText(full.slice(0, Math.floor(shown)));
  });
  show(0);
}

/**
 * 章节字卡：整屏，开场分镜图压暗做底，「CHAPTER II」+ 章节名 + 两行旁白依次淡入；点击 / 任意键跳过，几秒后自动结束。
 * @param {{ level: number, onDone: () => void }} o
 */
export function buildChapter(scene, { level, onDone }) {
  const ch = CONFIG.story.CHAPTERS[level - 1];
  if (!ch) { onDone?.(); return; }
  scene.add.rectangle(480, 320, 960, 640, 0x07050a, 1);
  const key = tex(scene, ch.image, 'title_bg');
  const bg = scene.add.image(480, 320, key).setAlpha(0);
  const ii = imageInfo(key) || { w: 960, h: 640 };
  const s = Math.max(960 / ii.w, 640 / ii.h);
  bg.setScale(s * 1.04).setTint(0x8a7a9a);
  scene.tweens.add({ targets: bg, alpha: 0.4, duration: 900 });
  scene.tweens.add({ targets: bg, scale: s * 1.12, duration: 7000, ease: 'Sine.Out' });
  const shade = scene.add.rectangle(480, 320, 960, 640, 0x07050a, 0.35);
  const num = text(scene, 480, 210, `CHAPTER ${ch.numeral}`, 22, COLORS.orange).setAlpha(0);
  const title = text(scene, 480, 262, ch.title, 50, '#f3e9dc').setAlpha(0).setStroke('#1a1020', 9);
  const rule = scene.add.rectangle(480, 306, 360, 3, 0xffd36b, 0.8).setScale(0, 1);
  const lines = ch.lines.map((l, k) => text(scene, 480, 360 + k * 62, l, 19, COLORS.dim, { bold: false }).setAlpha(0));
  scene.tweens.add({ targets: num, alpha: 1, duration: 500, delay: 200 });
  scene.tweens.add({ targets: title, alpha: 1, y: 256, duration: 700, delay: 500, ease: 'Cubic.Out' });
  scene.tweens.add({ targets: rule, scaleX: 1, duration: 700, delay: 900, ease: 'Cubic.Out' });
  lines.forEach((t, k) => scene.tweens.add({ targets: t, alpha: 1, duration: 700, delay: 1500 + k * 1300 }));
  const skip = text(scene, 930, 615, 'click to continue', 13, COLORS.dim, { ox: 1 }).setAlpha(0);
  scene.tweens.add({ targets: skip, alpha: 0.7, duration: 400, delay: 1200 });
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    scene.tweens.add({ targets: [bg, shade, num, title, rule, skip, ...lines], alpha: 0, duration: 450, onComplete: () => onDone?.() });
  };
  const minT = scene.time.now + 700; // 防止进门时按着的键立刻跳过
  const hit = scene.add.zone(480, 320, 960, 640).setInteractive();
  hit.on('pointerdown', () => { if (scene.time.now > minT) finish(); });
  scene.input.keyboard.on('keydown', (e) => { if (!e.repeat && scene.time.now > minT) finish(); });
  scene.time.delayedCall(1500 + ch.lines.length * 1300 + 2600, finish);
}
