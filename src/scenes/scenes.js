// 除房间以外的场景（公共文件）。场景本身只做流程跳转，画面都交给 src/ui/。
import Phaser from 'phaser';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { loadManifestAndAssets, registerAnims } from '../core/assets.js';
import { DEV } from '../core/dev.js';
import { setupCamera, RENDER_SCALE } from '../core/screen.js';
import { music } from '../core/music.js';
import { buildTitle, buildIntro, introSeen, buildReward, buildDeck, buildGameOver, buildVictory } from '../ui/index.js';
import { makeNode, totalRooms } from '../core/route.js';
import { CONFIG } from '../config/index.js';

/** 开新的一局。调试：?level=2 从第 2 关开始，?boss=1 直接进 Boss 房，?secret=1 从隐藏房间开始 */
export function startRun(scene) {
  run.reset();
  if (DEV.secret) run.startAtSecret();
  else if (DEV.boss) run.node = makeNode(CONFIG.levels.length, CONFIG.levels.at(-1).length - 1, 'boss');
  else if (DEV.level > 1) run.startAtLevel(DEV.level);
  run.god = DEV.god;
  bus.emit(EV.RUN_START, {});
  scene.scene.start('Room');
}

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  preload() {
    setupCamera(this);
    const t = this.add.text(480, 320, 'Loading…', { fontFamily: 'sans-serif', fontSize: '20px', color: '#f3e9dc', resolution: RENDER_SCALE }).setOrigin(0.5);
    this.load.on('progress', (v) => t.setText(`Loading… ${Math.round(v * 100)}%`));
    loadManifestAndAssets(this);
  }
  create() {
    registerAnims(this);
    music.preload();   // 先把 mp3 抓下来，第一次点击解锁音频后就解码
    if (DEV.level || DEV.boss || DEV.secret) startRun(this);
    else this.scene.start('Title');
  }
}

export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }
  create() {
    setupCamera(this);
    music.stop();
    // 第一次玩先放开场故事；看过就直接开局。STORY 按钮随时重看
    buildTitle(this, {
      onStart: () => (introSeen() ? startRun(this) : this.scene.start('Intro')),
      onStory: () => this.scene.start('Intro'),
    });
  }
}

/** 开场故事（分镜 + 旁白），放完或跳过后开新的一局 */
export class IntroScene extends Phaser.Scene {
  constructor() { super('Intro'); }
  create() {
    setupCamera(this);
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
    buildGameOver(this, {
      stats: { room: run.roomIndex + 1, total: totalRooms(), level: run.level, kills: run.stats.kills },
      onBack: () => this.scene.start('Title'),
      onRetry: () => startRun(this),
    });
  }
}

export class VictoryScene extends Phaser.Scene {
  constructor() { super('Victory'); }
  create() {
    setupCamera(this);
    music.stop();
    buildVictory(this, {
      stats: { time: run.stats.time, kills: run.stats.kills, cards: run.cards.length, damage: run.stats.damageTaken },
      onBack: () => this.scene.start('Title'),
      onRetry: () => startRun(this),
    });
  }
}
