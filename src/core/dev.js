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
//   __dev.stepsMix(0.1)        实时改脚步声的音量（试混音用，刷新后恢复 config/audio.js 的值）
//   __dev.slotMix(0.3)         实时改老虎机音效的音量（同上）
//   __dev.tuner()              看 tuner-paste.js 的导入到底生效了没有、哪些字段没生效
//   __dev.run / __dev.ctx() / __dev.CONFIG  看本局状态、房间上下文、数值
//
// 测南瓜王不用打三关，用这几个后门：
//   网址 ?boss=100   直接进 Boss 房（= ?room=9，更好记）；?boss=15 进去时南瓜王只剩 15% 血，直接看二阶段
//   __dev.boss()               从任何画面跳进 Boss 房（保留当前的武器和血量）
//   __dev.bossHp(15)           把南瓜王血量设成 15%（低于 20% 会自动进狂暴）
//   __dev.bossAttack('bomb')   强制它出某一招：charge 冲撞 / bomb 扔南瓜 / stomp 践踏
//   __dev.restart()            重开当前房间（死了、通关了都能一键再来）
import { CONFIG, cells, TUNER_STATUS } from '../config/index.js';
import { run } from './run-state.js';
import { bus, EV } from './events.js';
import { animKeys } from './assets.js';
import { spawnEnemy } from './registry.js';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

/** ?boss=<1-100>：直接进 Boss 房，并按这个百分比给南瓜王设初始血量（100 = 满血，低于 20 直接是二阶段） */
const bossPct = q.has('boss') ? Math.max(1, Math.min(100, parseInt(q.get('boss'), 10) || 100)) : 0;

export const DEV = {
  room: q.has('room') ? Math.max(1, Math.min(9, parseInt(q.get('room'), 10) || 1)) : 0,
  god: q.get('god') === '1',
  debug: q.get('debug') === '1',
  boss: bossPct,
};

/**
 * 房间建好之后调用（只对 ?boss= 生效）：把南瓜王的起始血量调成指定百分比。
 * 低于狂暴阈值就顺手进二阶段，免得还要先打掉 80% 的血才看得到二阶段。
 */
export function applyDevBossHp(ctx) {
  if (!DEV.boss) return;
  const b = (ctx?.enemies || []).find((e) => e.type === 'king' && e.alive);
  if (b) setBossHp(b, DEV.boss);
}

/** 设置南瓜王血量（按最大血量的百分比）；低于狂暴阈值自动进二阶段 */
function setBossHp(b, pct) {
  const k = Math.max(1, Math.min(100, +pct || 100)) / 100;
  b.hp = Math.max(1, Math.round(b.maxHp * k));
  bus.emit(EV.BOSS_HP, { hp: b.hp, maxHp: b.maxHp });
  if (b.phase === 1 && b.hp <= b.maxHp * CONFIG.boss.enrageAt) b.enrage();
  return `南瓜王：${b.hp} / ${b.maxHp} 血（${Math.round(k * 100)}%），阶段 ${b.phase}`;
}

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
    /** 实时调走路脚步声的音量，边听边定：__dev.stepsMix(0.1)（下一步生效） */
    stepsMix(volume) {
      const s = CONFIG.audio.steps;
      if (volume != null) s.volume = Math.max(0, +volume || 0);
      return `脚步声音量 = ${s.volume}（下一步生效，想要的值填进 src/config/audio.js）`;
    },
    /** 实时调老虎机音效的音量：__dev.slotMix(0.3)（下一次抽奖生效） */
    slotMix(volume) {
      const s = CONFIG.audio.slot;
      if (volume != null) s.volume = Math.max(0, +volume || 0);
      return `老虎机音效音量 = ${s.volume}（下一次抽奖生效，想要的值填进 src/config/audio.js）`;
    },
    /** 数值导入自检：__dev.tuner() 一眼看出 tuner-paste.js 到底有没有生效、哪些字段没生效 */
    tuner() {
      const st = TUNER_STATUS;
      const line = (k, v) => `${k}  ${v}`;
      const report = [
        line('来源   :', st.source || '（没用导入码，全用 config/ 里的文件值）'),
        line('已生效 :', st.applied.length ? `${st.applied.length} 项` : '0 项'),
        ...st.applied.map((a) => '         · ' + a),
        line('未生效 :', st.skipped.length ? `${st.skipped.length} 项` : '0 项'),
        ...st.skipped.map((a) => '         ! ' + a),
        line('错误   :', st.error || '无'),
        '',
        `僵尸  hp ${CONFIG.monsters.zomb.hp} / dmg ${CONFIG.monsters.zomb.dmg} / dash ${CONFIG.monsters.zomb.dash} / cd ${CONFIG.monsters.zomb.cd}`,
        `南瓜王 hp ${CONFIG.boss.hp} / 冲撞 ${CONFIG.boss.charge.dmg} / 炸弹 ${CONFIG.boss.bomb.dmg} / 践踏 ${CONFIG.boss.stomp.dmg} / 间隔 ${CONFIG.boss.gap}`,
      ].join('\n');
      console.log(report);
      return st;
    },
    give(id, enh = false) {
      let r = run.giveWeapon(id, enh);
      if (r.result === 'full') { run.replaceWeapon(1, id, enh); r = { result: 'replaced', slot: 1 }; }
      run.setActiveSlot(r.slot);
      return r;
    },

    // ---------- 测南瓜王的后门 ----------

    /** 当前房间里的南瓜王（没死的那只），没有就返回 null */
    bossInRoom() {
      return roomScene()?.ctx?.enemies.find((e) => e.type === 'king' && e.alive) || null;
    },

    /** 从任何画面直接跳进 Boss 房（第 9 间），武器和血量都保留：__dev.boss() */
    boss() {
      run.roomIndex = 8;
      game.scene.start('Room');
      return '进 Boss 房（第 9 间）';
    },

    /** 设置南瓜王血量百分比，低于 20% 自动进二阶段：__dev.bossHp(15) */
    bossHp(pct = 20) {
      const b = this.bossInRoom();
      if (!b) return '当前房间里没有南瓜王，先 __dev.boss()';
      return setBossHp(b, pct);
    },

    /** 强制南瓜王出某一招，方便单独调每一招：__dev.bossAttack('charge' | 'bomb' | 'stomp') */
    bossAttack(name = 'charge') {
      const b = this.bossInRoom();
      if (!b) return '当前房间里没有南瓜王，先 __dev.boss()';
      const fn = { charge: 'startCharge', bomb: 'startBomb', stomp: 'startStomp' }[name];
      if (!fn) return '只能填 charge（冲撞）/ bomb（扔南瓜）/ stomp（践踏）';
      b.clearPose();
      for (const w of b.warns.slice()) b.removeWarn(w);   // 清掉上一招没消散的预警，不然会叠在一起
      b[fn]();
      return `强制出招：${name}（第 ${b.phase} 阶段）`;
    },

    /** 重开当前房间，死了 / 通关了都能一键再来：__dev.restart() */
    restart() {
      const room = run.roomIndex;
      game.scene.start('Room');
      return `重开第 ${room + 1} 间`;
    },
  };
}
