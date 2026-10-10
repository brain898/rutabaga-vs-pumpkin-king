// 调试开关（网址参数），给开发和子 agent 验收用，正式游玩不影响。
//   ?room=5   直接从第 5 个房间开始（1～9）
//   ?god=1    主角不掉血
//   ?debug=1  显示物理碰撞框
// 浏览器控制台里可以用 window.__dev：
//   __dev.killAll()            清掉当前房间所有怪（不掉落）
//   __dev.spawn('skel', 2)     在当前房间刷 2 只骷髅
//   __dev.give('axe', true)    拿到强化斧头并切过去（武器栏满了就替换第 2 栏）
//   __dev.run.addPumpkins(20)  加南瓜
//   __dev.walkFps(10)          实时改 8 帧走路动画的帧率（试手感用，刷新后恢复 config/anim.js 的值）
//   __dev.run / __dev.ctx() / __dev.CONFIG  看本局状态、房间上下文、数值
import { CONFIG, cells } from '../config/index.js';
import { run } from './run-state.js';
import { animKeys } from './assets.js';
import { spawnEnemy } from './registry.js';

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
      for (const e of ctx.enemies.slice()) if (e.alive) { e.die({ drops: false }); n++; }
      return n;
    },
    spawn(type, n = 1) {
      const scene = roomScene(), ctx = scene?.ctx;
      if (!ctx) return;
      for (let i = 0; i < n; i++) {
        const pos = ctx.room.spawnPoint(ctx.player, cells(3));
        ctx.enemies.push(spawnEnemy(scene, type, pos.x, pos.y));
      }
      scene.cleared = false;
    },
    walkFps(fps, frames = 8) {
      CONFIG.anim.fps[frames] = fps;
      for (const k of animKeys()) {
        const a = game.anims.get(k);
        if (a && a.frames.length === frames) { a.frameRate = fps; a.msPerFrame = 1000 / fps; }
      }
      return `${frames} 帧动画改成 ${fps} fps（一个循环 ${(frames / fps).toFixed(2)} 秒）`;
    },
    give(id, enh = false) {
      let r = run.giveWeapon(id, enh);
      if (r.result === 'full') { run.replaceWeapon(1, id, enh); r = { result: 'replaced', slot: 1 }; }
      run.setActiveSlot(r.slot);
      return r;
    },
  };
}
