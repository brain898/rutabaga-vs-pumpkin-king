// 房间场景（公共文件）：一局里的每个房间都是这个场景重新 start 一次。
// 负责把各模块拼起来：房间（room/）、主角（entities/player.js）、怪物（注册表）、HUD（ui/），以及碰撞分组、清场开门、进门、死亡。
// 改版 v3：
//   分岔门：进房间时就按 core/route.js 算好下一步能去哪，门上挂牌子；清场后先弹卡牌三选一（叠在房间上面），选完开门，走进哪扇去哪。
//   宝箱房、老虎机房没有怪，门一开始就开着；老虎机走过去按 E 打开。
//   午夜时钟：战斗房里时钟走，到 24:00 所有怪狂暴（run.tickClock）。
import Phaser from 'phaser';
import { CONFIG, cells, GAME_W, GAME_H, RENDER_SCALE } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV, listen } from '../core/events.js';
import { spawnEnemy } from '../core/registry.js';
import { nextOptions } from '../core/route.js';
import { setupPerks } from '../core/perks.js';
import { buildRoom, ENTRY_OF } from '../room/index.js';
import { Player } from '../entities/player.js';
import { createHud } from '../ui/index.js';
import { setupCamera } from '../core/screen.js';
import { DEPTH } from '../core/actor-view.js';
import { floatText } from '../core/fx.js';
import { sfx, toggleMute } from '../core/sfx.js';
import { music } from '../core/music.js';
import { applyDevBossHp } from '../core/dev.js';
import { attachTouchControls } from '../ui/touch.js';

export class RoomScene extends Phaser.Scene {
  constructor() { super('Room'); }

  create() {
    setupCamera(this);
    const info = run.roomInfo;
    run.resetClock();
    listen(this, EV.CLOCK_HOUR, this.onClockHour, this);
    this.hitstop = 0;
    this.cleared = false;
    this.leaving = false;
    this.overlay = false;
    this.input.enabled = true;
    this.lastTickSec = -1;
    if (CONFIG.drops.rerollReset) run.rerollCount = 0;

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
    P.collider(player.body, groups.enemies, null, (pb, eb) => eb.entity?.solidToPlayer !== false && !player.rolling);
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

    // 门：进来就知道下一步能去哪（门先锁着，牌子先挂上）
    this.options = nextOptions(info, run.levelUsed, this.ctx.room.freeWalls.length);
    if (this.options.length) this.ctx.room.setDoors(this.options);

    if (info.fight) {
      this.spawnWave(info);
      applyDevBossHp(this.ctx);   // 只对 ?boss=<百分比> 生效：给南瓜王设个起始血量（调试后门）
    } else {
      // 宝箱房、老虎机房：没有怪，门直接开
      this.cleared = true;
      this.time.delayedCall(300, () => this.ctx.room.openGate());
    }

    listen(this, EV.PLAYER_DEAD, () => {
      this.time.delayedCall(1200, () => this.scene.start('GameOver'));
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
    attachTouchControls(this, pauseKey);
    this.events.once('shutdown', () => {
      this.input.keyboard.off('keydown-M', muteKey);
      this.input.keyboard.off('keydown-ESC', pauseKey);
      this.input.keyboard.off('keydown-P', pauseKey);
      this.releasePauseKeys?.();
    });
    music.play(info.boss ? 'boss' : 'battle');   // 同一首已经在播（从上一间走过来）就接着放，不重头开始
    this.cameras.main.fadeIn(250, 18, 13, 10);
    bus.emit(EV.ROOM_ENTER, { index: info.index, level: info.level, room: info.room, boss: info.boss, type: info.type });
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
    player.attackBufT = 0;
    player.attackArmed = false;
    player.secondaryQueued = false;
    player.dodgeQueued = false;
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

  spawnWave(info) {
    const room = this.ctx.room, p = this.ctx.player;
    for (const [type, n] of Object.entries(info.spawns)) {
      for (let i = 0; i < n; i++) {
        const pos = type === 'king' ? { x: cells(7.5), y: cells(4) } : room.spawnPoint(p, cells(CONFIG.room.minSpawnDist));
        const e = spawnEnemy(this, type, pos.x, pos.y);
        if (run.clockVisible) e.setClockStage?.(run.clock.stage);
        this.ctx.enemies.push(e);
      }
    }
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    run.stats.time += dt;
    music.tick(dt, this.ctx);   // 动态音乐：怪越近越急促（顿帧时也照常平滑）
    // 顿帧：只让敌人停住（不更新、速度清零），主角照常移动和攻击，物理世界不暂停，免得连续命中时走路一卡一卡
    const ctx = this.ctx;
    const frozen = this.hitstop > 0;
    if (frozen) this.hitstop -= dt;

    ctx.player.update(dt);
    for (const e of ctx.enemies) {
      if (frozen) e.body.body?.setVelocity(0, 0);
      else e.update(dt);
    }
    // 原地删掉已销毁的怪（保持数组引用不变）
    for (let i = ctx.enemies.length - 1; i >= 0; i--) if (!ctx.enemies[i].body.active) ctx.enemies.splice(i, 1);
    for (const g of [ctx.groups.playerShots, ctx.groups.enemyShots]) {
      for (const s of g.getChildren().slice()) s.tick?.(dt);
    }
    ctx.room.update(dt);
    this.perks.update(dt);

    // 午夜时钟：只在还没清完的战斗房里走
    if (!this.cleared && !ctx.player.dead) {
      if (run.tickClock(dt)) this.onMidnight();
      const left = Math.ceil(run.clock.limit - run.clock.t);
      if (run.clockRunning && left <= CONFIG.midnight.warn && left !== this.lastTickSec) { this.lastTickSec = left; sfx.clock(); }
    }

    if (!this.cleared && !ctx.player.dead && ctx.enemies.every((e) => !e.alive)) this.onCleared();
    if (this.cleared && !this.leaving && !this.overlay && !ctx.player.dead) {
      const d = ctx.room.isAtExit(ctx.player);
      if (d >= 0) this.leave(d);
    }
  }

  onCleared() {
    if (this.cleared) return;
    const info = this.ctx.info;
    this.cleared = true;
    if (run.clockVisible && !run.clock.midnight) {
      const bonus = CONFIG.midnight.bonus;
      const n = Math.min(bonus.max, Math.floor((run.clock.limit - run.clock.t) / bonus.perSeconds));
      if (n > 0) {
        run.addPumpkins(n);
        floatText(this, this.ctx.player.x, this.ctx.player.y - 82, `+${n} pumpkins early!`, '#ffd36b');
      }
    }
    // 清房回血
    const h = run.heal(CONFIG.route.clearHeal);
    if (h > 0) floatText(this, this.ctx.player.x, this.ctx.player.y - 50, '+' + Math.round(h), '#7fd46b');
    bus.emit(EV.ROOM_CLEARED, { index: info.index, boss: info.boss });
    if (info.boss || run.isLastRoom) {
      this.leaving = true;
      bus.emit(EV.VICTORY, {});
      this.time.delayedCall(1500, () => this.scene.start('Victory'));
      return;
    }
    // 先等掉落物飞过来，再弹卡牌；选完开门
    this.time.delayedCall(900, () => {
      if (this.ctx.player.dead) return;
      this.openOverlay('cards', () => {
        this.ctx.room.openGate();
        bus.emit(EV.GATE_OPEN, { index: info.index });
        sfx.door();
      });
    });
  }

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

  /**
   * 结算界面叠在房间上面（房间暂停，看得见）。mode：'cards' 卡牌三选一 + 重抽；'slots' 老虎机；'deck' 隐藏房间的全部卡牌。
   * @param {'cards'|'slots'|'deck'} mode
   * @param {() => void} [done] 关掉之后调用
   */
  openOverlay(mode, done) {
    this.touchInput?.reset();
    this.overlay = true;
    this.scene.pause();
    this.scene.launch('Reward', {
      mode,
      onDone: () => {
        this.touchInput?.reset();
        this.scene.stop('Reward');
        this.scene.resume();
        this.overlay = false;
        done?.();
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
