// 除房间以外的场景（公共文件）。场景本身只做流程跳转，画面都交给 src/ui/。
import Phaser from 'phaser';
import { run } from '../core/run-state.js';
import { bus, EV } from '../core/events.js';
import { loadManifestAndAssets, registerAnims } from '../core/assets.js';
import { DEV } from '../core/dev.js';
import { setupCamera, RENDER_SCALE } from '../core/screen.js';
import { buildTitle, buildReward, buildGameOver, buildVictory } from '../ui/index.js';

/** 开新的一局 */
function startRun(scene, roomIndex = 0) {
  run.reset();
  run.roomIndex = roomIndex;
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
    if (DEV.boss) startRun(this, 8);        // ?boss=<1-100>：直接开在 Boss 房（第 9 间）
    else if (DEV.room) startRun(this, DEV.room - 1);
    else this.scene.start('Title');
  }
}

export class TitleScene extends Phaser.Scene {
  constructor() { super('Title'); }
  create() {
    setupCamera(this);
    buildTitle(this, { onStart: () => startRun(this) });
  }
}

export class RewardScene extends Phaser.Scene {
  constructor() { super('Reward'); }
  create() {
    setupCamera(this);
    // Boss 房没有结算（rules.rewardAfterBoss），RoomScene 已直接进通关
    buildReward(this, {
      onContinue: () => {
        run.roomIndex++;
        this.scene.start('Room');
      },
    });
  }
}

export class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }
  create() {
    setupCamera(this);
    buildGameOver(this, {
      stats: { room: run.roomIndex + 1, kills: run.stats.kills },
      onBack: () => this.scene.start('Title'),
    });
  }
}

export class VictoryScene extends Phaser.Scene {
  constructor() { super('Victory'); }
  create() {
    setupCamera(this);
    buildVictory(this, { onBack: () => this.scene.start('Title') });
  }
}
