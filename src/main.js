// 入口（公共文件）。注册各模块、创建游戏。
import Phaser from 'phaser';
import './core/i18n.js';  // 先装好文字翻译（中文模式），再建任何场景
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

// 兜底：Phaser 3.90 的 rAF 循环在某一帧抛异常后就不再请求下一帧，整个游戏定格。
// 包一层 try/catch：出错只丢这一帧并打印（同一条错误只打一次），下一帧照常跑。
// game.start() 里才 bind(game.step)，构造完立刻替换就能生效。
{
  const step = game.step, seen = new Set();
  game.step = function (time, delta) {
    try { step.call(this, time, delta); } catch (err) {
      const key = String(err?.stack || err);
      if (!seen.has(key)) { seen.add(key); console.error('[loop] 这一帧出错，已跳过：', err); }
    }
  };
}

installAudioUnlock();   // 第一次点击 / 按键时建 AudioContext（浏览器不许没交互就出声）
installMusic();
installSfxEvents();  // 命中、击杀、受伤、拾取、清场等音效（监听事件总线）
installDev(game);
installTouch(game);
