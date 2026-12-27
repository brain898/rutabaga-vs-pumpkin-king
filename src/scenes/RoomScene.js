// 房间场景（公共文件）：一局里的每个房间都是这个场景重新 start 一次。
// 负责把各模块拼起来：房间（room/）、主角（entities/player.js）、怪物（注册表）、HUD（ui/），以及碰撞分组、清场开门、进门、死亡。
// 改版 v3：
//   分岔门：进房间时就按路线图算好下一步能去哪，门上挂牌子；清场后先弹卡牌三选一（叠在房间上面），选完开门，走进哪扇去哪。
//   宝箱房、老虎机房没有怪，门一开始就开着；老虎机走过去按 E 打开。
//   午夜时钟：午夜模式的战斗房里时钟走，到 24:00 所有怪狂暴（run.tickClock）。
// 局内存档（core/run-save.js）：每次进门写一次，死亡时清掉。
// 大改造第一期：
//   多波怪（node.waves）：场上只剩一只或清空时刷下一波；精英房部分怪带词缀，守门房是放大的首领（core/affixes.js）。
//   子弹时间（完美翻滚、灯笼大招）：怪物和弹幕的 dt 乘 this.timeScale，物理世界变慢，主角速度补偿（core/lantern.js）。
//   每关第一间先放章节字卡；首领 / Boss 房先放登场对白；救援房清完放出伙伴；挑战房按条件给奖励；战斗房清完可能冒出刻字石。
//   篝火房、商店没有怪，门直接开；Tab 看整关路线图。
import Phaser from 'phaser';
import { CONFIG, cells, GAME_W, GAME_H, RENDER_SCALE } from '../config/index.js';
import { run } from '../core/run-state.js';
import { save } from '../core/save.js';
import { bus, EV, listen } from '../core/events.js';
import { spawnEnemy } from '../core/registry.js';
import { nextOptions } from '../core/route.js';
import { setupPerks } from '../core/perks.js';
import { setupLantern, installSlowmo } from '../core/lantern.js';
import { setupAffixes, makeElite, makeChampion, rollAffixes } from '../core/affixes.js';
import { buildRoom, ENTRY_OF } from '../room/index.js';
import { Player } from '../entities/player.js';
import { createHud } from '../ui/index.js';
import { setupCamera } from '../core/screen.js';
import { DEPTH } from '../core/actor-view.js';
import { floatText } from '../core/fx.js';
import { sfx, toggleMute } from '../core/sfx.js';
import { music } from '../core/music.js';
import { applyDevBossHp, DEV_RUN } from '../core/dev.js';
import { runSave } from '../core/run-save.js';
import { attachTouchControls } from '../ui/touch.js';
import { playPlayerDeath } from '../core/death-fx.js';

const FIGHT_CLEAR_TYPES = ['combat', 'elite', 'guard', 'rescue', 'challenge'];

export class RoomScene extends Phaser.Scene {
  constructor() { super('Room'); }

  create() {
    setupCamera(this);
    this.dying = false;
    this.physics.world.resume(); // 死亡演出会暂停物理，重开房间时恢复
    const info = run.roomInfo;
    run.resetClock();
    // 局内存档：进门就记一次，中途退出下次从这间房门口继续（core/run-save.js）
    if (!DEV_RUN && info.type !== 'secret') runSave.write();
    listen(this, EV.CLOCK_HOUR, this.onClockHour, this);
    this.hitstop = 0;
    this.cleared = false;
    this.leaving = false;
    this.overlay = false;
    this.started = false;
    this.input.enabled = true;
    this.lastTickSec = -1;
    if (CONFIG.drops.rerollReset) run.rerollCount = 0;
    this.tickSlowmo = installSlowmo(this);

    // 碰撞分组（见接口约定「碰撞分组」）
    const P = this.physics.add;
    const groups = {
      solids: P.staticGroup(),       // 打不碎的障碍物（看不见的碰撞块）
      breakables: P.staticGroup(),   // 可破坏障碍物的碰撞块（D）
      enemies: P.group(),            // 怪物碰撞体（Enemy 基类自动加入）
      playerShots: P.group(),        // 玩家的箭、法球、飞斧（A）
      enemyShots: P.group(),         // 女巫法球、骨头、Boss 炸弹（B、C）
    };
    /** 房间上下文：各模块通过它拿到主角、怪物列表、分组。不要缓存 enemies 数组以外的引用到下一个房间 */
    this.ctx = { scene: this, run, info, groups, player: null, enemies: [], breakables: [], room: null, decoy: null };

    this.ctx.room = buildRoom(this, info);
    const start = this.ctx.room.playerStart;
    const player = (this.ctx.player = new Player(this, start.x, start.y));

    P.collider(player.body, groups.solids);
    P.collider(player.body, groups.breakables);
    P.collider(groups.enemies, groups.solids);
    P.collider(groups.enemies, groups.breakables);
    P.collider(groups.enemies, groups.enemies);
    P.collider(player.body, groups.enemies, null, (pb, eb) => eb.entity?.solidToPlayer !== false && !player.rolling && player.lungeT <= 0);
    // 弹道：碰到东西时调用弹道对象上的回调（由发射它的模块挂上去），没挂回调就直接销毁
    P.overlap(groups.playerShots, groups.enemies, (s, eb) => s.onHitEnemy?.(eb.entity));
    P.overlap(groups.playerShots, groups.solids, (s, z) => (s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    // 可破坏物：弹道有 onHitBreakable 就交给它（一般是打它一下），没有就当成墙
    P.overlap(groups.playerShots, groups.breakables, (s, z) => (s.onHitBreakable ? s.onHitBreakable(z.entity) : s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    P.overlap(player.body, groups.enemyShots, (pb, s) => s.onHitPlayer?.(player));
    P.overlap(groups.enemyShots, groups.solids, (s, z) => (s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    // 敌方弹道打到炸药南瓜也会把它点燃
    P.overlap(groups.enemyShots, groups.breakables, (s, z) => {
      if (z.entity?.def?.kind === 'bomb') z.entity.takeHit(1, {});
      return s.onHitSolid ? s.onHitSolid(z) : s.destroy();
    });

    this.hud = createHud(this);
    this.perks = setupPerks(this);
    this.lantern = setupLantern(this);
    this.affixFx = setupAffixes(this);

    // 门：进来就知道下一步能去哪（门先锁着，牌子先挂上）
    this.options = nextOptions(info, run.map, this.ctx.room.freeWalls.length);
    if (this.options.length) this.ctx.room.setDoors(this.options);

    /** 还没刷的波次（第 1 波是 info.spawns） */
    this.waves = (info.waves || []).map((w) => ({ ...w }));
    this.waveTotal = 1 + this.waves.length;
    this.waveNo = 0;
    this.trial = info.type === 'challenge' && info.task ? { ...info.task, failed: false, t: 0 } : null;

    listen(this, EV.PLAYER_DEAD, () => {
      if (!DEV_RUN) runSave.clear(); // 死了就不能再从这间房继续
      music.stop(0.32);
      playPlayerDeath(this, this.ctx.player, () => this.scene.start('GameOver'));
    });
    listen(this, EV.PLAYER_HURT, () => {
      if (this.trial?.id === 'nohit' && !this.trial.failed && !this.cleared) this.failTrial();
    });
    listen(this, EV.BOSS_PHASE, (e) => {
      if (e.phase !== 2) return;
      const king = this.ctx.enemies.find((x) => x.type === 'king');
      if (king) this.speech(king, CONFIG.story.KING_PHASE2[0][1]);
    });
    const muteKey = (e) => {
      if (e.repeat) return;
      const m = toggleMute(this);
      floatText(this, player.x, player.y - 70, m ? 'Sound off' : 'Sound on', '#bfae98');
    };
    this.input.keyboard.on('keydown-M', muteKey);
    const pauseKey = (e) => {
      if (e.repeat || !this.input.enabled || this.cleared || this.leaving || this.overlay || player.dead || !info.fight) return;
      e.stopPropagation();
      this.touchInput?.reset();
      const held = [...new Set([...this.input.keyboard.keys.filter((k) => k?.isDown).map((k) => k.keyCode), ...(this.pauseHeld || [])])];
      this.input.enabled = false;
      // Phaser 3.90 的 tween 使用墙钟计时；扣掉暂停时长，恢复时不追赶动画。
      this.events.once('pause', () => {
        const pausedAt = Date.now();
        this.events.once('resume', () => {
          const elapsed = Date.now() - pausedAt;
          this.tweens.startTime += elapsed;
          this.tweens.prevTime += elapsed;
        });
      });
      this.scene.pause();
      this.scene.launch('Pause', { room: this, held });
    };
    this.input.keyboard.on('keydown-ESC', pauseKey);
    this.input.keyboard.on('keydown-P', pauseKey);
    // Tab：看整关路线图（不在战斗中途打开也行，打开时房间暂停）
    const mapKey = (e) => {
      e.preventDefault?.();
      if (!e.repeat) this.openMap();
    };
    this.input.keyboard.addCapture('TAB');
    this.input.keyboard.on('keydown-TAB', mapKey);
    attachTouchControls(this, pauseKey);
    this.events.once('shutdown', () => {
      this.input.keyboard.off('keydown-M', muteKey);
      this.input.keyboard.off('keydown-ESC', pauseKey);
      this.input.keyboard.off('keydown-P', pauseKey);
      this.input.keyboard.off('keydown-TAB', mapKey);
      this.releasePauseKeys?.();
    });
    music.setFocus(1);
    music.environment(!info.fight || info.level === 3 ? 'fireplace' : info.level >= 4 ? 'vault' : 'field');
    music.play(info.boss ? 'boss' : 'battle');
    const quiet = () => music.setFocus(0.38);
    const restore = () => music.setFocus(this.cleared && info.fight ? 0.48 : 1);
    this.events.on('pause', quiet);
    this.events.on('resume', restore);
    this.events.once('shutdown', () => {
      this.events.off('pause', quiet);
      this.events.off('resume', restore);
    });
    this.cameras.main.fadeIn(250, 18, 13, 10);
    bus.emit(EV.ROOM_ENTER, { index: info.index, level: info.level, room: info.room, boss: info.boss, type: info.type });

    // 开场顺序：章节字卡与路线图（每关第一间）→ 首领登场对白 → 开打
    const steps = [];
    if (info.depth === 0 && info.type !== 'secret' && this.registry.get('chapterShown') !== info.level) {
      this.registry.set('chapterShown', info.level);
      steps.push((next) => this.openScene('Chapter', { level: info.level }, next));
      steps.push((next) => this.openScene('Map', { arrival: true }, next));
    }
    if ((info.type === 'guard' || info.boss) && CONFIG.story.BOSS_TALK[info.level]) {
      steps.push((next) => this.openScene('Dialogue', { lines: CONFIG.story.BOSS_TALK[info.level] }, next));
    }
    if (this.trial) steps.push((next) => { this.trialBanner(); next(); });
    const runSteps = (i) => (i < steps.length ? steps[i](() => runSteps(i + 1)) : this.begin());
    // 等一帧再开叠层（场景 create 里直接 pause 会把 fadeIn 也停住）
    this.time.delayedCall(steps.length ? 60 : 0, () => runSteps(0));
  }

  /** 正式开始：刷怪，或者（没有怪的房间）开门 */
  begin() {
    if (this.started) return;
    this.started = true;
    const info = this.ctx.info;
    if (info.fight) {
      this.spawnWave(info.spawns, info);
      applyDevBossHp(this.ctx);   // 只对 ?boss=<百分比> 生效：给南瓜王设个起始血量（调试后门）
    } else {
      // 宝箱房、老虎机房、商店、篝火：没有怪，门直接开
      this.cleared = true;
      this.time.delayedCall(300, () => this.ctx.room.openGate());
    }
  }

  /** 清掉暂停前及面板期间的输入，按住的键必须松开后再按才生效。 */
  resetPauseInput(held) {
    this.touchInput?.reset();
    this.releasePauseKeys?.();
    this.input.keyboard.resetKeys();
    for (const p of this.input.manager.pointers) {
      const pos = p.position.clone();
      p.reset();
      p.position.copy(pos);
      p.prevPosition.copy(pos);
    }
    const player = this.ctx.player;
    player.clearBuffer();
    player.body.body.setVelocity(0, 0);
    const blocked = [...held].map((code) => this.input.keyboard.keys[code]).filter(Boolean);
    this.pauseHeld = new Set(blocked.map((k) => k.keyCode));
    blocked.forEach((k) => { k.enabled = false; });
    const release = (e) => {
      blocked.filter((k) => k.keyCode === e.keyCode).forEach((k) => { k.enabled = true; });
      this.pauseHeld.delete(e.keyCode);
      if (!this.pauseHeld.size) cleanup();
    };
    const cleanup = () => {
      blocked.forEach((k) => { k.enabled = true; });
      window.removeEventListener('keyup', release);
      window.removeEventListener('blur', cleanup);
      this.pauseHeld.clear();
      this.releasePauseKeys = null;
    };
    this.releasePauseKeys = cleanup;
    window.addEventListener('keyup', release);
    window.addEventListener('blur', cleanup);
  }

  /** 刷一波怪。第 1 波按房间类型挂精英词缀 / 首领 */
  spawnWave(spawns, info = this.ctx.info) {
    const room = this.ctx.room, p = this.ctx.player;
    this.waveNo++;
    const fresh = [];
    for (const [type, n] of Object.entries(spawns)) {
      for (let i = 0; i < n; i++) {
        const pos = type === 'king' ? { x: cells(7.5), y: cells(4) } : room.spawnPoint(p, cells(CONFIG.room.minSpawnDist));
        const e = spawnEnemy(this, type, pos.x, pos.y);
        if (run.clockVisible) e.setClockStage?.(run.clock.stage);
        this.ctx.enemies.push(e);
        fresh.push(e);
      }
    }
    if (this.waveNo === 1 && info.champion) {
      const c = info.champion;
      const e = spawnEnemy(this, c.type, cells(7.5), cells(3.6));
      this.ctx.enemies.push(e);
      makeChampion(e, c);
    }
    // 精英房：第 1 波里挑几只挂词缀；第三关的普通战斗房偶尔也有一只
    const lv = CONFIG.levels[info.level - 1];
    let elites = 0, nAffix = lv.elites?.affixes ?? 1;
    if (info.type === 'elite' && this.waveNo === 1) elites = lv.elites?.count ?? 1;
    else if (info.type === 'guard' && this.waveNo === 1) { elites = 1; nAffix = 1; }
    else if (info.type === 'combat' && info.level >= 3 && Math.random() < 0.25) { elites = 1; nAffix = 1; }
    fresh.filter((e) => e.type !== 'king').sort(() => Math.random() - 0.5).slice(0, elites).forEach((e) => makeElite(e, rollAffixes(nAffix)));
    if (this.waveTotal > 1) {
      bus.emit(EV.WAVE, { wave: this.waveNo, total: this.waveTotal });
      if (this.waveNo > 1) this.banner(`WAVE ${this.waveNo} / ${this.waveTotal}`, '#ffd36b', 24);
    }
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    run.stats.time += dt;
    this.tickSlowmo(dt);
    const edt = dt * this.timeScale; // 怪物、弹幕用的 dt（子弹时间里变慢）
    music.tick(dt, this.ctx);   // 动态音乐：怪越近越急促（顿帧时也照常平滑）
    // 顿帧：只让敌人停住（不更新、速度清零），主角照常移动和攻击，物理世界不暂停，免得连续命中时走路一卡一卡
    const ctx = this.ctx;
    const frozen = this.hitstop > 0 || this.dying; // 死亡演出时整个房间停住
    if (frozen) this.hitstop -= dt;

    ctx.player.update(dt);
    for (const e of ctx.enemies) {
      if (frozen) e.body.body?.setVelocity(0, 0);
      else e.update(edt);
    }
    // 原地删掉已销毁的怪（保持数组引用不变）
    for (let i = ctx.enemies.length - 1; i >= 0; i--) if (!ctx.enemies[i].body.active) ctx.enemies.splice(i, 1);
    if (!this.dying) for (const g of [ctx.groups.playerShots, ctx.groups.enemyShots]) {
      for (const s of g.getChildren().slice()) s.tick?.(edt);
    }
    ctx.room.update(dt);
    this.perks.update(dt);
    this.lantern.update(dt);
    this.affixFx.update(edt);

    // 午夜时钟：只在还没清完的战斗房里走
    if (this.started && !this.cleared && !ctx.player.dead) {
      if (run.tickClock(dt)) this.onMidnight();
      const left = Math.ceil(run.clock.limit - run.clock.t);
      if (run.clockRunning && left <= CONFIG.midnight.warn && left !== this.lastTickSec) { this.lastTickSec = left; sfx.clock(); }
      // 挑战房：限时
      if (this.trial && !this.trial.failed) {
        this.trial.t += dt;
        if (this.trial.seconds && this.trial.t > this.trial.seconds) this.failTrial();
      }
    }

    if (this.started && !this.cleared && !ctx.player.dead) {
      const alive = ctx.enemies.filter((e) => e.alive).length;
      // 下一波：场上清空，或者只剩一只（救援房要清空）
      if (this.waves.length && (alive === 0 || (alive <= 1 && ctx.info.type !== 'rescue'))) {
        if (!this.waveWait) {
          this.waveWait = true;
          this.time.delayedCall(alive === 0 ? 500 : 900, () => { this.waveWait = false; if (!this.cleared && this.waves.length) this.spawnWave(this.waves.shift()); });
        }
      } else if (alive === 0 && !this.waves.length && !this.waveWait) this.onCleared();
    }
    if (this.cleared && !this.leaving && !this.overlay && !ctx.player.dead) {
      const d = ctx.room.isAtExit(ctx.player);
      if (d >= 0) this.leave(d);
    }
  }

  onCleared() {
    if (this.cleared) return;
    const info = this.ctx.info, p = this.ctx.player;
    this.cleared = true;
    if (run.clockVisible && !run.clock.midnight) {
      const bonus = CONFIG.midnight.bonus;
      const n = Math.min(bonus.max, Math.floor((run.clock.limit - run.clock.t) / bonus.perSeconds));
      if (n > 0) {
        run.addPumpkins(n);
        floatText(this, p.x, p.y - 82, `+${n} pumpkins early!`, '#ffd36b');
      }
    }
    if (FIGHT_CLEAR_TYPES.includes(info.type)) run.roomsCleared++;
    if (info.type === 'guard') run.guardsDown++;
    // 清房回血；救出 Mangel 之后每间房多一个南瓜
    const h = run.heal(CONFIG.route.clearHeal);
    if (h > 0) floatText(this, p.x, p.y - 50, '+' + Math.round(h), '#7fd46b');
    if (run.passives?.roomPumpkins) run.addPumpkins(run.passives.roomPumpkins);
    music.setFocus(info.boss || run.isLastRoom ? 0 : 0.48);
    bus.emit(EV.ROOM_CLEARED, { index: info.index, boss: info.boss });
    if (info.boss || run.isLastRoom) {
      run.kingDown = true;
      this.leaving = true;
      bus.emit(EV.VICTORY, {});
      this.time.delayedCall(1500, () => this.scene.start('Victory'));
      return;
    }
    // 先等掉落物飞过来，再按房间类型走：救援放出伙伴 → 挑战结算 → 卡牌三选一；选完开门
    const steps = [];
    if (info.type === 'rescue') steps.push((next) => this.freeFriend(next));
    let cardMode = 'cards';
    if (this.trial) {
      if (this.trial.failed) steps.push((next) => { this.banner('TRIAL FAILED', '#bfae98', 30); next(); });
      else {
        cardMode = 'perks';
        steps.push((next) => {
          this.banner('TRIAL PASSED!', '#c8a0ff', 34);
          run.addPumpkins(CONFIG.challenge.reward);
          floatText(this, p.x, p.y - 82, `+${CONFIG.challenge.reward} pumpkins`, '#ffd36b');
          next();
        });
      }
    }
    steps.push((next) => this.openOverlay(cardMode, next));
    const runSteps = (i) => {
      if (this.ctx.player.dead) return;
      if (i < steps.length) steps[i](() => runSteps(i + 1));
      else this.afterClear();
    };
    this.time.delayedCall(900, () => runSteps(0));
  }

  /** 选完卡：开门；战斗房有时冒出一块刻字石 */
  afterClear() {
    const info = this.ctx.info;
    this.ctx.room.openGate();
    bus.emit(EV.GATE_OPEN, { index: info.index });
    sfx.door();
    if (info.type === 'combat' || info.type === 'elite') this.maybeLore();
  }

  /** 刻字石：本关还有没读过的刻字，35% 概率出一块（每关第 3 排起必出一次没读过的） */
  maybeLore() {
    const info = this.ctx.info, L = CONFIG.story.LORE, per = 3;
    const pool = [];
    for (let i = (info.level - 1) * per; i < Math.min(L.length, info.level * per); i++) if (!run.lore.includes(i)) pool.push(i);
    if (!pool.length) return;
    const unseen = pool.filter((i) => !save.data.lore.includes(i));
    const must = info.depth >= 3 && !run.lore.some((i) => Math.floor(i / per) === info.level - 1);
    if (!must && Math.random() > 0.35) return;
    const idx = (unseen.length ? unseen : pool)[0];
    this.ctx.room.spawnLore?.(idx, () => {
      run.lore.push(idx);
      save.readLore(idx);
      this.openScene('Dialogue', { lines: [[null, L[idx]]] });
    });
  }

  /** 救援房清完：笼子打开，伙伴说几句，记进存档 */
  freeFriend(next) {
    const info = this.ctx.info, r = CONFIG.story.RESCUES[info.level - 1];
    if (!r) { next(); return; }
    this.ctx.room.special?.openCage?.();
    sfx.clear?.();
    this.time.delayedCall(700, () => {
      run.rescued.push(info.level);
      save.rescue(info.level);
      this.openScene('Dialogue', { lines: r.talk }, () => {
        this.banner(`${CONFIG.story.CAST[r.friend].name} rescued!`, '#9be29b', 30, r.desc);
        this.ctx.room.special?.friendLeaves?.();
        this.time.delayedCall(900, next);
      });
    });
  }

  failTrial() {
    if (!this.trial || this.trial.failed) return;
    this.trial.failed = true;
    sfx.puff?.();
    floatText(this, this.ctx.player.x, this.ctx.player.y - 80, 'Trial failed', '#bfae98');
  }

  trialBanner() {
    this.banner(this.trial.label.toUpperCase(), '#c8a0ff', 30, this.trial.desc);
  }

  /** 屏幕中间一条短横幅 */
  banner(str, color = '#ffd36b', size = 34, sub = null) {
    const mk = (y, s, sz, c) => this.add.text(GAME_W / 2, y, s, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: sz + 'px', fontStyle: 'bold',
      color: c, stroke: '#1a1020', strokeThickness: Math.max(4, sz / 6), resolution: RENDER_SCALE,
    }).setOrigin(0.5).setDepth(DEPTH.hud + 450).setScale(0.8);
    const objs = [mk(GAME_H / 2 - 40, str, size, color)];
    if (sub) objs.push(mk(GAME_H / 2 + 2, sub, 16, '#f3e9dc'));
    this.tweens.add({ targets: objs, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: objs, alpha: 0, delay: sub ? 1700 : 1000, duration: 400, onComplete: () => objs.forEach((o) => o.destroy()) });
  }

  /** 角色头顶的一句话（不暂停），几秒后淡出 */
  speech(who, line) {
    const t = this.add.text(who.x, who.y - who.radius * 3, line, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '15px', fontStyle: 'bold', color: '#ffe0e0',
      stroke: '#1a1020', strokeThickness: 4, resolution: RENDER_SCALE, align: 'center', wordWrap: { width: 300 },
    }).setOrigin(0.5, 1).setDepth(DEPTH.hud - 2);
    const follow = () => { if (who.alive) t.setPosition(who.x, who.view.sprite.getTopCenter().y - 6); };
    this.events.on('update', follow);
    this.tweens.add({ targets: t, alpha: 0, delay: 2600, duration: 500, onComplete: () => { this.events.off('update', follow); t.destroy(); } });
  }

  /** 完美翻滚（主角 hurt 里检测到，交给灯笼模块处理） */
  onPerfectDodge() { this.lantern?.perfect(); }

  /** 老虎机房里按 E：打开老虎机 */
  openSlots() {
    if (this.overlay || this.leaving) return;
    this.openOverlay('slots');
  }

  /** 隐藏房间里按 E：打开卡牌祭坛（全部卡牌自选） */
  openDeck() {
    if (this.overlay || this.leaving) return;
    this.openOverlay('deck');
  }

  /** 篝火 / 商店的雕刻台：打开对应的选择界面（ui/choices.js） */
  openChoice(mode, data, done) {
    if (this.overlay || this.leaving) return;
    this.openScene('Choice', { mode, ...data }, done);
  }

  openMap() {
    if (!this.started || this.overlay || this.leaving || this.ctx.player.dead || this.ctx.info.type === 'secret') return;
    this.openScene('Map', {});
  }

  /**
   * 结算界面叠在房间上面（房间暂停，看得见）。mode：'cards' 卡牌三选一 + 重抽；'perks' 只出行为卡；'slots' 老虎机；'deck' 隐藏房间的全部卡牌。
   * @param {'cards'|'perks'|'slots'|'deck'} mode
   * @param {() => void} [done] 关掉之后调用
   */
  openOverlay(mode, done) { this.openScene('Reward', { mode }, done); }

  /** 暂停房间，叠一个场景上来；叠层场景结束时调用 data.onDone，这里负责恢复房间 */
  openScene(key, data, done) {
    this.touchInput?.reset();
    this.overlay = true;
    this.scene.pause();
    this.scene.launch(key, {
      ...data,
      onDone: (result) => {
        this.touchInput?.reset();
        this.scene.stop(key);
        this.scene.resume();
        this.overlay = false;
        const p = this.ctx.player;
        p?.clearBuffer();
        done?.(result);
      },
    });
  }

  /** 整点：当前房间怪物逐档加压，前两档只响一声、短横幅 */
  onClockHour({ hour, stage }) {
    for (const e of this.ctx.enemies) if (e.alive) e.setClockStage?.(stage);
    if (hour === 24) return; // 午夜保留三声钟、闪屏和强横幅
    sfx.bell();
    const banner = this.add.text(GAME_W / 2, GAME_H / 2 - 20, `${hour - 12} PM`, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: '34px', fontStyle: 'bold',
      color: '#ffd36b', stroke: '#1a1020', strokeThickness: 5, resolution: RENDER_SCALE,
    }).setOrigin(0.5).setDepth(DEPTH.hud + 450).setScale(0.8);
    this.tweens.add({ targets: banner, scale: 1, duration: 220, ease: 'Back.Out' });
    this.tweens.add({ targets: banner, alpha: 0, delay: 650, duration: 350, onComplete: () => banner.destroy() });
  }

  /** 午夜：钟响三声，画面闪紫，当前房间所有小怪狂暴 */
  onMidnight() {
    const ctx = this.ctx;
    for (const e of ctx.enemies) if (e.alive) e.enrage?.();
    [0, 0.9, 1.8].forEach((t) => sfx.bell(t));
    const flash = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x6a1a8a, 0.45).setDepth(DEPTH.hud + 400);
    this.tweens.add({ targets: flash, alpha: 0, duration: 900, onComplete: () => flash.destroy() });
    const mk = (y, str, size, color) => this.add.text(GAME_W / 2, y, str, {
      fontFamily: 'Trebuchet MS, Verdana, sans-serif', fontSize: size + 'px', fontStyle: 'bold', color, stroke: '#1a1020', strokeThickness: 7, resolution: RENDER_SCALE,
    }).setOrigin(0.5).setDepth(DEPTH.hud + 450).setScale(0.6);
    const a = mk(GAME_H / 2 - 30, 'MIDNIGHT!', 52, '#ff6a5e'), b = mk(GAME_H / 2 + 20, 'The pumpkins rage!', 20, '#f3e9dc');
    this.tweens.add({ targets: [a, b], scale: 1, duration: 300, ease: 'Back.Out' });
    this.tweens.add({ targets: [a, b], alpha: 0, delay: 1600, duration: 500, onComplete: () => { a.destroy(); b.destroy(); } });
    this.cameras.main.shake(300, 0.006);
    bus.emit(EV.MIDNIGHT, { level: run.level, index: run.roomIndex });
  }

  /** 走进第 i 扇门 */
  leave(i) {
    if (this.leaving) return;
    const door = this.ctx.room.door(i);
    if (!door) return;
    this.leaving = true;
    bus.emit(EV.DOOR_ENTER, { index: this.ctx.info.index, type: door.node.type });
    this.cameras.main.fadeOut(250, 18, 13, 10);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      run.enterNode(door.node, ENTRY_OF[door.wall]);
      this.scene.start('Room');
    });
  }
}
