// 入口（公共文件）。注册各模块、创建游戏。
import Phaser from 'phaser';
import { GAME_W, GAME_H, RENDER_SCALE } from './config/index.js';
import './weapons/index.js';
import './enemies/index.js';
import './boss/index.js';
import { BootScene, AssetWarmupScene, LoadRunScene, TitleScene, IntroScene, RewardScene, GameOverScene, VictoryScene,
  CellarScene, DialogueScene, ChapterScene, MapScene, ChoiceScene } from './scenes/scenes.js';
import { RoomScene } from './scenes/RoomScene.js';
import { PauseScene } from './scenes/PauseScene.js';
import { DEV, installDev } from './core/dev.js';
import { installAudioUnlock } from './core/audio.js';
import { installMusic } from './core/music.js';
import { installSfxEvents } from './core/sfx-events.js';
import { installTouch } from './ui/touch.js';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-viewport',
  width: GAME_W * RENDER_SCALE,  // 按 2 倍渲染，逻辑坐标仍是 960×640（见 core/screen.js）
  height: GAME_H * RENDER_SCALE,
  backgroundColor: '#120d0a',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { debug: DEV.debug } },
  input: { activePointers: 3, mouse: { preventDefaultWheel: true } },
  scene: [BootScene, AssetWarmupScene, LoadRunScene, TitleScene, IntroScene, CellarScene, RoomScene, PauseScene, RewardScene,
    DialogueScene, ChapterScene, MapScene, ChoiceScene, GameOverScene, VictoryScene],
});

installAudioUnlock();   // 第一次点击 / 按键时建 AudioContext（浏览器不许没交互就出声）
installMusic();
installSfxEvents();  // 命中、击杀、受伤、拾取、清场等音效（监听事件总线）
installDev(game);
installTouch(game);
