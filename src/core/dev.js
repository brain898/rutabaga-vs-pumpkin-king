// 调试开关（网址参数），给开发和子 agent 验收用，正式游玩不影响。
//   ?room=5   直接从第 5 个房间开始（1～9）
//   ?god=1    主角不掉血
//   ?debug=1  显示物理碰撞框
// 浏览器控制台里可以用 window.__dev：__dev.killAll() 清掉当前房间所有怪，__dev.run 看本局状态，__dev.ctx() 看房间上下文。
import { CONFIG } from '../config/index.js';
import { run } from './run-state.js';
import { animKeys } from './assets.js';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

export const DEV = {
  room: q.has('room') ? Math.max(1, Math.min(9, parseInt(q.get('room'), 10) || 1)) : 0,
  god: q.get('god') === '1',
  debug: q.get('debug') === '1',
};

export function installDev(game) {
  const roomScene = () => game.scene.getScene('Room');
  window.__dev = {
    game, run, CONFIG, DEV,
    scene: () => game.scene.getScenes(true)[0]?.scene.key,
    ctx: () => roomScene()?.ctx,
    anims: animKeys,
    killAll() {
      const ctx = roomScene()?.ctx;
      if (!ctx) return 0;
      let n = 0;
      for (const e of ctx.enemies.slice()) if (e.alive) { e.die(); n++; }
      return n;
    },
  };
}
