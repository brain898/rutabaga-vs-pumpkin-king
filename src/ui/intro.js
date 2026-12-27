// 开场故事：标题点 START 后先放 4 张分镜 + 一张收尾字卡，交代背景，再进第一间房。
// 第一次玩自动播放，之后直接开局（标题画面上有 STORY 可以重看）。点击 / 空格 / 回车翻页，ESC 或右上角 Skip 跳过。
// 旁白：public/voice/intro_1~5.mp3（edge-tts 生成，第 5 段是收尾字卡），走 sfx 总线，M 键静音同样生效。
// 有旁白时字幕按语音时长打字、读完再翻页；旁白没加载出来就退回固定节奏。
import { tex } from '../core/assets.js';
import { music } from '../core/music.js';
import { getContext, bus } from '../core/audio.js';
import { text, COLORS } from './style.js';
import { touchMode, touchHitArea } from './touch.js';
import { t } from '../core/i18n.js';

const SEEN_KEY = 'rutabaga.introSeen';

/** 本机是否看过开场（存储不可用时当作没看过，宁可多放一次） */
export function introSeen() {
  try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
}
function markSeen() {
  try { localStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* 隐私模式等存不了就算了 */ }
}

// 分镜：图、旁白、镜头怎么推（from → to 的缩放和偏移）。music：这一页开始放战斗音乐，一路接进第一间房
const PANELS = [
  { key: 'intro_1', from: [1.02, 0, 10], to: [1.1, -20, -8],
    line: 'Long ago, the first Halloween lanterns were not pumpkins.\nThey were carved from rutabagas.' },
  { key: 'intro_2', from: [1.1, 18, 0], to: [1.02, -12, 6],
    line: 'Then the Pumpkin King came: bigger, brighter, and very, very smug.\nHe swept the rutabagas aside and took Halloween for himself.' },
  { key: 'intro_3', from: [1.0, 0, -6], to: [1.1, 14, 10],
    line: 'The rutabaga lanterns were forgotten,\nleft to gather dust in the dark.' },
  { key: 'intro_4', from: [1.12, 0, 16], to: [1.03, 0, -4], music: true,
    line: 'But tonight, at the stroke of midnight...\none of them lights up again.' },
];
const TYPE_CPS = 38;        // 打字机每秒几个字
const HOLD_MS = 3400;       // 一行打完后停多久自动翻页
const PANEL_MS = 13000;     // 推镜时长（比一页停留时间长，翻页前镜头一直在动）
const VOICE_VOL = 0.9;      // 旁白音量（素材已统一到 -16 LUFS）
const VOICE_TAIL_MS = 580; // 旁白读完后停多久再翻页

// 旁白缓存：解码一次，重看开场不再下载
const voiceBufs = [];
let voiceLoading = null;
function loadVoices() {
  const ctx = getContext();
  if (!ctx) return Promise.resolve();
  if (!voiceLoading) {
    voiceLoading = Promise.all([1, 2, 3, 4, 5].map((i) => fetch(new URL(`voice/intro_${i}.mp3`, document.baseURI).href)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => { voiceBufs[i - 1] = buf; })
      .catch((e) => console.warn(`[intro] 旁白 ${i} 加载失败，这一页不配音`, e))));
  }
  return voiceLoading;
}

/** 底部压暗的渐变，字幕压在上面 */
function captionShade(scene) {
  const key = 'intro_shade';
  if (scene.textures.exists(key)) return key;
  const c = scene.textures.createCanvas(key, 4, 256);
  const ctx = c.getContext();
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(6,4,10,0)');
  g.addColorStop(0.55, 'rgba(6,4,10,0.78)');
  g.addColorStop(1, 'rgba(6,4,10,0.95)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  c.refresh();
  return key;
}

/** 播开场。onDone：放完或跳过后调用一次（由场景开始新的一局） */
export function buildIntro(scene, { onDone }) {
  markSeen();
  const cam = scene.cameras.main;
  const stage = scene.add.container(0, 0);           // 分镜层
  scene.add.image(480, 640, captionShade(scene)).setOrigin(0.5, 1).setDisplaySize(960, 230);
  // 上下电影黑边，开场时滑进来
  const barT = scene.add.rectangle(480, -20, 960, 40, 0x000000);
  const barB = scene.add.rectangle(480, 660, 960, 40, 0x000000);
  scene.tweens.add({ targets: barT, y: 20, duration: 600, ease: 'Cubic.Out' });
  scene.tweens.add({ targets: barB, y: 620, duration: 600, ease: 'Cubic.Out' });
  const caption = text(scene, 480, 522, '', 22, COLORS.text, { wrap: 840, oy: 0 }).setLineSpacing(6);   // 顶部对齐，打到第二行时不往上跳
  const hint = text(scene, 944, 620, touchMode.enabled ? 'Tap to continue' : 'Click to continue', 12, COLORS.dim, { ox: 1, bold: false }).setAlpha(0);
  // 页码小点
  const dots = PANELS.map((_, i) => scene.add.circle(480 + (i - (PANELS.length - 1) / 2) * 16, 620, 4, 0xffffff, 0.25));

  // 右上角 Skip
  const skip = text(scene, 940, 20, 'Skip  ESC', 14, COLORS.dim, { ox: 1 }).setInteractive({ useHandCursor: true });
  touchHitArea(skip);
  skip.on('pointerover', () => skip.setColor(COLORS.gold));
  skip.on('pointerout', () => skip.setColor(COLORS.dim));

  let idx = -1, typing = null, holdTimer = null, done = false, voice = null, voiceEnd = 0;

  /** 播第 i 段旁白，返回时长（秒）；没有旁白返回 0 */
  const playVoice = (i) => {
    stopVoice();
    const ctx = getContext(), buf = voiceBufs[i], out = bus('sfx');
    if (!ctx || !buf || !out) { voiceEnd = 0; return 0; }
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf;
    g.gain.value = VOICE_VOL;
    src.connect(g).connect(out);
    src.start();
    voice = { src, g };
    voiceEnd = scene.time.now + buf.duration * 1000;
    return buf.duration;
  };
  /** 翻页 / 跳过时把正在读的旁白快速淡掉 */
  function stopVoice() {
    if (!voice) return;
    const ctx = getContext(), { src, g } = voice;
    voice = null;
    try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.04); src.stop(ctx.currentTime + 0.25); } catch (e) { /* 已经停了 */ }
  }
  scene.events.once('shutdown', stopVoice);

  const finish = () => {
    if (done) return;
    done = true;
    typing?.remove();
    holdTimer?.remove();
    stopVoice();
    // An early skip waits for textures; Room starts music when it can actually run.
    music.setFocus(1);
    if (scene.registry.get('gameAssetsReady')) music.play('battle');
    cam.fadeOut(380, 0, 0, 0);
    cam.once('camerafadeoutcomplete', onDone);
  };

  /** 打字机：有旁白时在语音时长的 85% 内打完，和读的速度对上 */
  const typeLine = (line, voiceSec) => {
    line = t(line); // 逐字显示半截句子查不到表，先整句翻译
    caption.setText('');
    scene.tweens.killTweensOf(hint);
    hint.setAlpha(0);
    let n = 0;
    typing?.remove();
    typing = scene.time.addEvent({
      delay: voiceSec ? (voiceSec * 850) / line.length : 1000 / TYPE_CPS, repeat: line.length - 1,
      callback: () => {
        caption.setText(line.slice(0, ++n));
        if (n >= line.length) afterTyped();
      },
    });
  };
  const afterTyped = () => {
    typing = null;
    scene.tweens.add({ targets: hint, alpha: 1, duration: 300 });
    holdTimer?.remove();
    // 有旁白就等它读完再翻页，没有就按固定时长
    const wait = voiceEnd ? Math.max(800, voiceEnd - scene.time.now + VOICE_TAIL_MS) : HOLD_MS;
    holdTimer = scene.time.delayedCall(wait, next);
  };

  /** 最后一张：把主角那页压暗，叠一行大字（旁白念出来、橙光一闪），念完进第一间房 */
  const endCard = () => {
    idx = PANELS.length;
    stopVoice();
    caption.setText('');
    dots.forEach((d) => d.setVisible(false));
    const dim = scene.add.rectangle(480, 320, 960, 640, 0x05030a, 0);
    stage.add(dim);
    scene.tweens.add({ targets: dim, fillAlpha: 0.62, duration: 700 });
    const big = text(scene, 480, 300, 'Take back Halloween.', 46, COLORS.orange).setAlpha(0).setScale(0.9);
    const sub = text(scene, 480, 360, 'One rutabaga. One night. One very smug Pumpkin King.', 16, COLORS.dim, { bold: false }).setAlpha(0);
    scene.tweens.add({ targets: big, alpha: 1, scale: 1, duration: 700, delay: 500, ease: 'Back.Out' });
    scene.tweens.add({ targets: sub, alpha: 1, duration: 600, delay: 1100 });
    let dur = 0;
    holdTimer = scene.time.delayedCall(500, () => {
      if (done) return;
      dur = playVoice(4);
      cam.flash(400, 255, 150, 60);
      holdTimer = scene.time.delayedCall(dur * 1000 + 1900, finish);
    });
  };

  const next = () => {
    if (done) return;
    holdTimer?.remove();
    if (idx >= PANELS.length) return finish();
    if (idx === PANELS.length - 1) return endCard();
    idx++;
    const p = PANELS[idx];
    dots.forEach((d, i) => d.setFillStyle(i === idx ? 0xffb347 : 0xffffff, i === idx ? 1 : 0.25));
    // 新的一页盖在上一页上面淡入，淡入完把下面的旧页全部销毁（连续快速翻页也不会堆着）
    const img = scene.add.image(480 + p.from[1], 320 + p.from[2], tex(scene, p.key, 'title_bg', 'ground_level1'));
    const base = 960 / img.width;
    img.setScale(base * p.from[0]).setAlpha(0);
    stage.add(img);
    scene.tweens.add({ targets: img, alpha: 1, duration: 700, ease: 'Sine.Out',
      onComplete: () => stage.list.slice(0, stage.getIndex(img)).forEach((o) => o.destroy()) });
    scene.tweens.add({ targets: img, scale: base * p.to[0], x: 480 + p.to[1], y: 320 + p.to[2], duration: PANEL_MS, ease: 'Sine.InOut' });
    if (p.music) {
      music.play('battle');
      cam.flash(400, 255, 150, 60);
    }
    typeLine(p.line, playVoice(idx));
  };

  // 输入：正在打字就先把这一行打完，打完了再翻页
  const advance = () => {
    if (done) return;
    if (typing) {
      typing.remove();
      caption.setText(idx < PANELS.length ? PANELS[idx].line : '');
      afterTyped();
    } else next();
  };
  skip.on('pointerdown', (ptr, lx, ly, ev) => { ev?.stopPropagation(); finish(); });
  scene.input.on('pointerdown', (ptr, over) => { if (!over.includes(skip)) advance(); });
  scene.input.keyboard.on('keydown-SPACE', advance);
  scene.input.keyboard.on('keydown-ENTER', advance);
  scene.input.keyboard.on('keydown-ESC', finish);

  // 等旁白解码好再开第一页（最多等 1.5 秒，等不到就先不配音开始）
  cam.fadeIn(500, 0, 0, 0);
  let started = false;
  const begin = () => { if (!started && !done) { started = true; next(); } };
  loadVoices().then(() => scene.time.delayedCall(250, begin));
  scene.time.delayedCall(1500, begin);
}
