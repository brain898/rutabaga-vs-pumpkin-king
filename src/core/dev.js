// 调试开关（网址参数），给开发和子 agent 验收用，正式游玩不影响。
//   ?level=2  直接从第 2 关开始；?boss=1 直接进 Boss 房
//   ?god=1    主角不掉血
//   ?debug=1  显示物理碰撞框
// 浏览器控制台里可以用 window.__dev：
//   __dev.killAll()            清掉当前房间所有怪（不掉落）
//   __dev.spawn('skel', 2)     在当前房间刷 2 只骷髅
//   __dev.give('axe', true)    拿到强化斧头并切过去（武器栏满了就替换第 2 栏）
//   __dev.run.addPumpkins(20)  加南瓜
//   __dev.walkFps(10)          实时改 8 帧走路动画的帧率（试手感用，刷新后恢复 config/anim.js 的值）
//   __dev.goto('treasure')     直接进一间指定类型的房间（combat / elite / treasure / slots / guard / boss）
//   __dev.midnight()           把午夜时钟拨到还差 1 秒
//   __dev.perk('jack')         直接拿一张行为卡
//   __dev.run / __dev.ctx() / __dev.CONFIG  看本局状态、房间上下文、数值
import { CONFIG, cells } from '../config/index.js';
import { run } from './run-state.js';
import { animKeys } from './assets.js';
import { spawnEnemy } from './registry.js';
import { makeNode } from './route.js';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

export const DEV = {
  // ?level=2 从第 2 关第 1 间开始；?boss=1 直接进 Boss 房（旧的 ?room=9 也算 Boss 房，?room=4～8 换算成关）
  level: q.has('level') ? Math.max(1, Math.min(3, parseInt(q.get('level'), 10) || 1)) : q.has('room') ? Math.min(3, Math.ceil((parseInt(q.get('room'), 10) || 1) / 3)) : 0,
  boss: q.get('boss') === '1' || q.get('room') === '9',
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
    goto(type, level = run.level) {
      const depth = type === 'guard' || type === 'boss' ? CONFIG.levels[level - 1].length - 1 : Math.max(1, run.node.depth);
      run.enterNode(makeNode(level, depth, type), 'bottom');
      roomScene()?.scene.start('Room');
      return run.node;
    },
    midnight() { run.clock.t = Math.max(run.clock.t, run.clock.limit - 1); return run.clock; },
    perk(id) { run.applyCard({ perk: id, w: 0 }); return Object.keys(run.perks); },
    give(id, enh = false) {
      let r = run.giveWeapon(id, enh);
      if (r.result === 'full') { run.replaceWeapon(1, id, enh); r = { result: 'replaced', slot: 1 }; }
      run.setActiveSlot(r.slot);
      return r;
    },
  };
}
