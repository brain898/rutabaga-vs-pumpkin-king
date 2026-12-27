import { slotSfx } from '../ui/slot-sfx.js';
// 调试开关（网址参数），给开发和子 agent 验收用，正式游玩不影响。
//   ?level=2  直接从第 2 关开始；?boss=1 直接进 Boss 房（?boss=15 进去时南瓜王只剩 15% 血，见下面）
//   ?god=1    主角不掉血
//   ?secret=1 进隐藏房间（军械库）：武器栏扩成 5 格、全部武器到手；碰武器台换普通 / 强化版，
//             走到卡牌祭坛按 E 自选卡牌（左键加、右键减、可清空）；左门去第 1 关，右门去 Boss 房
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
//   __dev.stepsMix(0.1)        实时改脚步声的音量（试混音用，刷新后恢复 config/audio.js 的值）
//   __dev.slotMix(0.3)         实时改老虎机音效的音量（同上）
//   __dev.music.state()        看背景音乐状态（当前曲目、危险度、playbackRate）；__dev.music.setDanger(1) 直接试最急促
//   __dev.i18nMissing()       中文模式下哪些英文还没翻译（见 core/i18n.js、config/zh.js）
//   __dev.tuner()              看 tuner-paste.js 的导入到底生效了没有、哪些字段没生效
//   __dev.run / __dev.ctx() / __dev.CONFIG  看本局状态、房间上下文、数值
//
// 测南瓜王不用打三关，用这几个后门：
//   网址 ?boss=1 或 ?boss=100   直接进 Boss 房、南瓜王满血；?boss=15 进去时只剩 15% 血，直接看二阶段
//   __dev.boss()               从任何画面跳进 Boss 房（保留当前的武器和血量）
//   __dev.bossHp(15)           把南瓜王血量设成 15%（仅设血量，不改变阶段；二阶段用 bossPhase2()）
//   __dev.bossAttack('bomb')   强制它出某一招：charge 冲撞 / bomb 扔南瓜 / stomp 践踏
//   __dev.restart()            重开当前房间（死了、通关了都能一键再来）
import { CONFIG, cells, TUNER_STATUS } from '../config/index.js';
import { run } from './run-state.js';
import { bus, EV } from './events.js';
import { animKeys } from './assets.js';
import { spawnEnemy } from './registry.js';
import { makeNode } from './route.js';
import { music } from './music.js';
import { sfx } from './sfx.js';
import { bossSfx } from '../boss/sfx.js';
import { playWeaponSfx } from '../weapons/common.js';
import { missing as i18nMissing, setLang } from './i18n.js';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

/**
 * ?boss=<百分比>：直接进 Boss 房，并按百分比给南瓜王设初始血量（15 是直接看二阶段的兼容入口；其他百分比不改变阶段）。
 * ?boss=1 沿用旧含义「进 Boss 房」，按满血算（1% 血没有测试意义）；旧的 ?room=9 也算满血进 Boss 房。
 */
const bossArg = parseInt(q.get('boss'), 10);
const bossPct = q.has('boss') ? (bossArg > 1 ? Math.min(100, bossArg) : 100) : q.get('room') === '9' ? 100 : 0;

export const DEV = {
  // ?level=2 从第 2 关第 1 间开始；?boss=1 直接进 Boss 房（旧的 ?room=9 也算 Boss 房，?room=4～8 换算成关）
  level: q.has('level') ? Math.max(1, Math.min(CONFIG.levels.length, parseInt(q.get('level'), 10) || 1)) : q.has('room') ? Math.min(CONFIG.levels.length, Math.ceil((parseInt(q.get('room'), 10) || 1) / 3)) : 0,
  /** 0 = 不进 Boss 房；1～100 = 直接进 Boss 房，南瓜王起始血量百分比 */
  boss: bossPct,
  god: q.get('god') === '1',
  /** ?secret=1：从隐藏房间开局 */
  secret: q.has('secret') && q.get('secret') !== '0',
  debug: q.get('debug') === '1',
};
/** 用调试网址开的局：不写局内存档，也不清掉已有的（core/run-save.js） */
export const DEV_RUN = !!(DEV.level || DEV.boss || DEV.secret || DEV.god);

/**
 * 房间建好之后调用（只对 ?boss= 生效）：把南瓜王的起始血量调成指定百分比。
 * ?boss=15 或 ?boss=50&phase=2 可直接进二阶段，不需要先打掉第一管血。
 */
export function applyDevBossHp(ctx) {
  if (!DEV.boss) return;
  const b = (ctx?.enemies || []).find((e) => e.type === 'king' && e.alive);
  if (b) setBossHp(b, DEV.boss, bossArg === 15 || q.get('phase') === '2');
}

/** 设置南瓜王血量（按最大血量的百分比）；只有显式指定 phase2 才进入二阶段 */
function setBossHp(b, pct, phase2 = false) {
  const k = Math.max(1, Math.min(100, +pct || 100)) / 100;
  b.hp = Math.max(1, Math.round(b.maxHp * k));
  if (phase2) b.enrage();
  bus.emit(EV.BOSS_HP, { hp: b.hp, maxHp: b.maxHp });
  return `南瓜王：${b.hp} / ${b.maxHp} 血（${Math.round(k * 100)}%），阶段 ${b.phase}`;
}

export function installDev(game) {
  const roomScene = () => game.scene.getScene('Room');
  window.__dev = {
    game, run, CONFIG, DEV, music,
    scene: () => game.scene.getScenes(true).find((scene) => scene.scene.key !== 'AssetWarmup')?.scene.key,
    ctx: () => roomScene()?.ctx,
    anims: animKeys,
    /** 中文模式下还没翻译到的英文；__dev.lang('zh') 切语言（刷新当前画面才看得到） */
    i18nMissing: () => [...i18nMissing],
    lang: setLang,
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
        const enemy = spawnEnemy(scene, type, pos.x, pos.y);
        if (run.clockVisible) enemy.setClockStage?.(run.clock.stage);
        ctx.enemies.push(enemy);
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
      for (const s of game.scene.getScenes(true)) if (!['Room', 'AssetWarmup'].includes(s.scene.key)) game.scene.stop(s.scene.key);
      roomScene()?.scene.start('Room');
      return run.node;
    },
    midnight() { run.clock.t = Math.max(0, run.clock.limit - 1); run.clock.midnight = false; return run.clock; },
    perk(id) { run.applyCard({ perk: id, w: 0 }); return Object.keys(run.perks); },
    /** 从任何画面跳进隐藏房间（武器栏扩成 5 格、全部武器到手）：__dev.secret() */
    secret() {
      run.unlockAllWeapons();
      run.enterNode(makeNode(1, 0, 'secret'), 'bottom');
      enterRoom();
      return '进隐藏房间';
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
    /** 实时调某一组合成音效的音量：__dev.sfxMix('hit', 0.8)；不带参数列出所有组（立刻生效，想要的值填进 src/config/audio.js 的 sfx.groups） */
    sfxMix(group, volume) {
      const g = CONFIG.audio.sfx.groups;
      if (group && volume != null) g[group] = Math.max(0, +volume || 0);
      return Object.entries(g).map(([k, v]) => `${k}=${v}`).join('  ');
    },
    /**
     * 把事件音效和采样挨个放一遍（每个间隔 gap 秒），控制台打印正在放哪个。只放名字里含 filter 的：__dev.sfxTest('hit')。
     * 要先点一下页面（浏览器不许没交互就出声）。
     */
    sfxTest(filter = '', gap = 0.9) {
      const W = ['sword', 'axe', 'bow', 'staff', 'hammer'];
      const list = [
        ...W.map((w) => [`swing:${w}`, () => playWeaponSfx(w, 'melee')]), ['swing:axe-throw', () => playWeaponSfx('axe', 'throw')],
        ...W.map((w) => [`hit:${w}`, () => sfx.hit({ weapon: w })]), ['hit:crit', () => sfx.hit({ weapon: 'sword', crit: true })], ['hit:perk', () => sfx.hit({ weapon: 'perk' })],
        ...['skel', 'witch', 'vamp', 'zomb'].map((k) => [`kill:${k}`, () => sfx.kill({ type: k })]),
        ...['roll', 'hurt', 'dead', 'spawn', 'witchCast', 'boneThrow', 'vampHiss', 'lunge', 'groan', 'collapse', 'rise',
          'boom', 'tick', 'puff', 'taunt', 'stun', 'woodHit', 'woodBreak', 'deflect', 'heavy', 'door', 'bell', 'clock',
          'pumpkin', 'heart', 'chime', 'weaponGet', 'swap', 'catch', 'clear', 'victory', 'perfect', 'ignite', 'click', 'page'].map((k) => [k, () => sfx[k]()]),
        ['sword:alternate', () => playWeaponSfx('sword', 'melee')],
        ['slot:win', () => slotSfx.win()],
        ['player:fall', () => sfx.land()],
        ...['chargeWindup', 'chargeGo', 'thud', 'bombThrow', 'bombTick', 'boom', 'stompWindup', 'roar'].map((k) => [`boss:${k}`, () => bossSfx[k](1)]),
      ].filter(([n]) => n.includes(filter));
      list.forEach(([n, fn], i) => setTimeout(() => { console.log('[sfx]', n); fn(); }, i * gap * 1000));
      return `${list.length} 个音效，约 ${Math.ceil(list.length * gap)} 秒`;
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

    /** 从任何画面直接跳进 Boss 房（最后一关的最后一间），武器和血量都保留：__dev.boss() */
    boss() {
      const level = CONFIG.levels.length;
      run.enterNode(makeNode(level, CONFIG.levels[level - 1].length - 1, 'boss'), 'bottom');
      enterRoom();
      return '进 Boss 房';
    },

    /** 设置南瓜王血量百分比，不改变阶段：__dev.bossHp(15) */
    bossHp(pct = 20) {
      const b = this.bossInRoom();
      if (!b) return '当前房间里没有南瓜王，先 __dev.boss()';
      return setBossHp(b, pct);
    },

    /** 直接进入二阶段，血量默认50%；会播放无敌吼叫：__dev.bossPhase2(50) */
    bossPhase2(pct = CONFIG.boss.phase2HpRatio * 100) {
      const b = this.bossInRoom();
      if (!b) return '当前房间里没有南瓜王，先 __dev.boss()';
      return setBossHp(b, pct, true);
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

    /** 重开当前房间，死了 / 通关了都能一键再来：__dev.restart()（死了的话血回满） */
    restart() {
      if (run.hp <= 0) run.hp = run.maxHp();
      enterRoom();
      return `重开当前房间（第 ${run.node.level} 关，${run.node.type}）`;
    },
  };

  /** 停掉别的画面（GAME OVER、VICTORY、标题），重新进 Room，按 run.node 搭房间 */
  function enterRoom() {
    for (const s of game.scene.getScenes(true)) if (s.scene.key !== 'Room') game.scene.stop(s.scene.key);
    game.scene.start('Room');
  }
}
