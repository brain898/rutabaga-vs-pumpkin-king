// 除房间以外的场景（公共文件）。场景本身只做流程跳转，画面都交给 src/ui/。
import Phaser from 'phaser';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { loadManifestAndAssets, queueManifestAssets, registerAnims } from '../core/assets.js';
import { DEV, DEV_RUN } from '../core/dev.js';
import { runSave } from '../core/run-save.js';
import { setupCamera, RENDER_SCALE } from '../core/screen.js';
import { sfx } from '../core/sfx.js';
import { music } from '../core/music.js';
import { buildTitle, buildIntro, introSeen, buildReward, buildDeck, buildGameOver, buildVictory, buildCellar, buildDialogue, buildChapter, buildMap, buildChoice } from '../ui/index.js';
import { totalRooms } from '../core/route.js';
import { save } from '../core/save.js';
import { CONFIG } from '../config/index.js';

/** 开新的一局。调试：?level=2 从第 2 关开始，?boss=1 直接进 Boss 房，?secret=1 从隐藏房间开始 */
export function startRun(scene) {
  if (!scene.registry.get('gameAssetsReady')) {
    scene.scene.start('LoadRun');
    return;
  }
  run.reset();
  scene.registry.remove('chapterShown');
  if (DEV.secret) run.startAtSecret();
  else if (DEV.boss) run.startAtBoss();
  else if (DEV.level > 1) run.startAtLevel(DEV.level);
  run.god = DEV.god;
  if (!DEV_RUN) runSave.clear(); // 开新局就放弃上一局的存档
  save.startRun();
  bus.emit(EV.RUN_START, {});
  scene.scene.start('Room');
}

/** 继续上次没打完的一局（core/run-save.js），从存档那间房的门口重新开始。读不出存档就开新局 */
export function resumeRun(scene) {
  if (!scene.registry.get('gameAssetsReady')) {
    scene.scene.start('LoadRun', { resume: true });
    return;
  }
  if (!runSave.restore()) { startRun(scene); return; }
  bus.emit(EV.RUN_START, {});
  scene.scene.start('Room');
}

/** 一局结束（死亡或通关）时把灯火存进存档，只结算一次 */
function settleRun() {
  if (run.settled) return run.settledEmbers;
  run.settled = true;
  if (!DEV_RUN) runSave.clear();
  run.settledEmbers = run.embersEarned();
  save.addEmbers(run.settledEmbers);
  return run.settledEmbers;
}

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    setupCamera(this);
    const t = this.add.text(480, 320, 'Loading…', { fontFamily: 'sans-serif', fontSize: '20px', color: '#f3e9dc', resolution: RENDER_SCALE }).setOrigin(0.5);
    this.load.on('progress', (v) => t.setText(`Loading… ${Math.round(v * 100)}%`));
    loadManifestAndAssets(this, !(DEV.level || DEV.boss || DEV.secret));
  }
  create() {
    registerAnims(this);
    if (DEV.level || DEV.boss || DEV.secret) {
      music.preload([DEV.boss ? 'boss' : 'battle']);
      this.registry.set('gameAssetsReady', true);
      startRun(this);
    } else {
      this.registry.set('gameAssetsReady', false);
      this.scene.launch('AssetWarmup');
      this.scene.start('Title');
    }
  }
}

/** Independent scene: loading continues when Title switches to Intro. */
export class AssetWarmupScene extends Phaser.Scene {
  constructor() { super('AssetWarmup'); }
  preload() {
    this.registry.set({ gameAssetsReady: false, gameAssetsComplete: false, gameAssetsProgress: 0, gameAssetsFailed: 0 });
    this.load.on('progress', (value) => this.registry.set('gameAssetsProgress', value));
    this.load.on('loaderror', () => this.registry.inc('gameAssetsFailed'));
    queueManifestAssets(this);
  }
  create() {
    registerAnims(this);
    this.registry.set('gameAssetsComplete', true);
    this.registry.set('gameAssetsReady', this.registry.get('gameAssetsFailed') === 0);
    // Audio must not compete with the texture downloads needed to start playing.
    if (this.registry.get('gameAssetsReady')) music.preload(['battle']);
    this.scene.stop();
  }
}

/** Skipping the story early waits here instead of starting with missing textures. */
export class LoadRunScene extends Phaser.Scene {
  constructor() { super('LoadRun'); }
  create(data = {}) {
    setupCamera(this);
    this.resume = !!data.resume;
    this.status = this.add.text(480, 320, '', { fontFamily: 'sans-serif', fontSize: '20px',
      color: '#f3e9dc', align: 'center', resolution: RENDER_SCALE }).setOrigin(0.5);
    const retry = () => {
      if (!this.registry.get('gameAssetsComplete') || !this.registry.get('gameAssetsFailed')) return;
      this.registry.set('gameAssetsComplete', false);
      this.scene.launch('AssetWarmup');
    };
    this.input.on('pointerdown', retry);
    this.input.keyboard.on('keydown-ENTER', retry);
  }
  update() {
    if (this.registry.get('gameAssetsReady')) { (this.resume ? resumeRun : startRun)(this); return; }
    if (this.registry.get('gameAssetsComplete') && this.registry.get('gameAssetsFailed')) {
      this.status.setText('Some files could not load.\nTap or press Enter to retry.');
    } else {
      this.status.setText(`Loading game… ${Math.round((this.registry.get('gameAssetsProgress') || 0) * 100)}%`);
    }
  }
}

export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }
  create() {
    setupCamera(this);
    music.stop();
    music.environment('field');
    // 第一次玩先放开场故事；看过就直接开局。STORY 按钮随时重看
    // 第一次玩：START → 开场故事 → 直接开局；之后：START → 地窖营地 → 出发
    buildTitle(this, {
      onStart: () => (!introSeen() ? this.scene.start('Intro') : save.data.runs > 0 ? this.scene.start('Cellar') : startRun(this)),
      onStory: () => this.scene.start('Intro'),
      // 有没打完的一局：大按钮变成「继续」，下面多一个「重新开始」（开新局时 startRun 会清掉存档）
      saved: runSave.peek(),
      onContinue: () => resumeRun(this),
      onLang: () => this.scene.restart(),
    });
  }
}

/** 地窖营地：两局之间买升级、看伙伴、开午夜模式 */
export class CellarScene extends Phaser.Scene {
  constructor() { super('Cellar'); }
  create() {
    setupCamera(this);
    music.stop();
    music.environment('fireplace');
    buildCellar(this, { onStart: () => startRun(this), onTitle: () => this.scene.start('Title') });
  }
}

/** 叠在房间上面的界面：创建时调 build(scene, data)，界面自己在结束时调 data.onDone(result) */
class OverlayScene extends Phaser.Scene {
  constructor(key, build) { super(key); this.build = build; }
  create(data = {}) {
    setupCamera(this);
    if (this.scene.key === 'Map') sfx.page();
    this.build(this, data);
  }
  update(time, delta) { music.tick(Math.min(0.05, delta / 1000), null); }
}
export class DialogueScene extends OverlayScene { constructor() { super('Dialogue', buildDialogue); } }
export class ChapterScene extends OverlayScene { constructor() { super('Chapter', buildChapter); } }
export class MapScene extends OverlayScene { constructor() { super('Map', buildMap); } }
export class ChoiceScene extends OverlayScene { constructor() { super('Choice', buildChoice); } }

/** 开场故事（分镜 + 旁白），放完或跳过后开新的一局 */
export class IntroScene extends Phaser.Scene {
  constructor() { super('Intro'); }
  create() {
    setupCamera(this);
    music.setFocus(0.28);
    buildIntro(this, { onDone: () => startRun(this) });
  }
  update(time, delta) {
    music.tick(Math.min(0.05, delta / 1000), null);
  }
}

/** 结算界面：叠在暂停的房间上面（RoomScene.openOverlay 用 scene.launch 打开），关掉时调用 data.onDone */
export class RewardScene extends Phaser.Scene {
  constructor() { super('Reward'); }
  create(data = {}) {
    setupCamera(this);
    sfx.page();
    if (data.mode === 'deck') buildDeck(this, { onContinue: () => data.onDone?.() });
    else buildReward(this, { mode: data.mode || 'cards', onContinue: () => data.onDone?.() });
  }
  update(time, delta) {
    // 房间暂停时音乐仍在循环，危险度随结算时间平滑回落。
    music.tick(Math.min(0.05, delta / 1000), null);
  }
}

export class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }
  create() {
    setupCamera(this);
    music.stop();
    const embers = settleRun();
    buildGameOver(this, {
      stats: { room: run.roomIndex + 1, total: totalRooms(), level: run.level, kills: run.stats.kills, embers },
      onBack: () => this.scene.start('Cellar'),
      onRetry: () => startRun(this),
    });
  }
}

export class VictoryScene extends Phaser.Scene {
  constructor() { super('Victory'); }
  create() {
    setupCamera(this);
    music.stop();
    if (!run.settled) save.win(run.stats.time);
    const embers = settleRun();
    // 三位伙伴都救出来过（存档里，不只是这一局）就是真结局
    const allFriends = CONFIG.story.RESCUES.every((_, i) => save.hasRescued(i + 1));
    buildVictory(this, {
      stats: { time: run.stats.time, kills: run.stats.kills, rescued: save.data.rescued.length, embers },
      ending: CONFIG.story.ENDINGS[allFriends ? 'true' : 'normal'],
      onBack: () => this.scene.start('Cellar'),
      onRetry: () => startRun(this),
    });
  }
}
