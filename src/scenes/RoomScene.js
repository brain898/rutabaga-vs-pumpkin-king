// 房间场景（公共文件）：一局里的每个房间都是这个场景重新 start 一次。
// 负责把各模块拼起来：房间（room/）、主角（entities/player.js）、怪物（注册表）、HUD（ui/），以及碰撞分组、清场开门、进门、死亡。
import Phaser from 'phaser';
import { CONFIG, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { bus, EV, listen } from '../core/events.js';
import { spawnEnemy } from '../core/registry.js';
import { buildRoom } from '../room/index.js';
import { Player } from '../entities/player.js';
import { createHud } from '../ui/index.js';
import { setupCamera } from '../core/screen.js';
import { applyDevBossHp } from '../core/dev.js';

export class RoomScene extends Phaser.Scene {
  constructor() { super('Room'); }

  create() {
    setupCamera(this);
    const info = run.roomInfo;
    this.hitstop = 0;
    this.cleared = false;
    this.leaving = false;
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
    this.ctx = { scene: this, run, info, groups, player: null, enemies: [], breakables: [], room: null };

    this.ctx.room = buildRoom(this, info);
    const start = this.ctx.room.playerStart;
    const player = (this.ctx.player = new Player(this, start.x, start.y));

    P.collider(player.body, groups.solids);
    P.collider(player.body, groups.breakables);
    P.collider(groups.enemies, groups.solids);
    P.collider(groups.enemies, groups.breakables);
    P.collider(groups.enemies, groups.enemies);
    P.collider(player.body, groups.enemies, null, (pb, eb) => eb.entity?.solidToPlayer !== false);
    // 弹道：碰到东西时调用弹道对象上的回调（由发射它的模块挂上去），没挂回调就直接销毁
    P.overlap(groups.playerShots, groups.enemies, (s, eb) => s.onHitEnemy?.(eb.entity));
    P.overlap(groups.playerShots, groups.solids, (s, z) => (s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    // 可破坏物：弹道有 onHitBreakable 就交给它（一般是打它一下），没有就当成墙
    P.overlap(groups.playerShots, groups.breakables, (s, z) => (s.onHitBreakable ? s.onHitBreakable(z.entity) : s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    P.overlap(player.body, groups.enemyShots, (pb, s) => s.onHitPlayer?.(player));
    P.overlap(groups.enemyShots, groups.solids, (s, z) => (s.onHitSolid ? s.onHitSolid(z) : s.destroy()));
    P.overlap(groups.enemyShots, groups.breakables, (s, z) => (s.onHitSolid ? s.onHitSolid(z) : s.destroy()));

    this.hud = createHud(this);
    this.spawnWave(info);
    applyDevBossHp(this.ctx);   // 只对 ?boss=<百分比> 生效：给南瓜王设个起始血量（调试后门）

    listen(this, EV.PLAYER_DEAD, () => {
      this.time.delayedCall(1200, () => this.scene.start('GameOver'));
    });
    this.cameras.main.fadeIn(250, 18, 13, 10);
    bus.emit(EV.ROOM_ENTER, { index: info.index, level: info.level, room: info.room, boss: info.boss });
  }

  spawnWave(info) {
    const room = this.ctx.room, p = this.ctx.player;
    for (const [type, n] of Object.entries(info.spawns)) {
      for (let i = 0; i < n; i++) {
        const pos = type === 'king' ? { x: cells(7.5), y: cells(4) } : room.spawnPoint(p, cells(CONFIG.room.minSpawnDist));
        this.ctx.enemies.push(spawnEnemy(this, type, pos.x, pos.y));
      }
    }
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    run.stats.time += dt;
    // 顿帧：暂停物理和所有实体
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      if (!this.physics.world.isPaused) this.physics.world.pause();
      return;
    }
    if (this.physics.world.isPaused) this.physics.world.resume();

    const ctx = this.ctx;
    ctx.player.update(dt);
    for (const e of ctx.enemies) e.update(dt);
    // 原地删掉已销毁的怪（保持数组引用不变）
    for (let i = ctx.enemies.length - 1; i >= 0; i--) if (!ctx.enemies[i].body.active) ctx.enemies.splice(i, 1);
    for (const g of [ctx.groups.playerShots, ctx.groups.enemyShots]) {
      for (const s of g.getChildren().slice()) s.tick?.(dt);
    }
    ctx.room.update(dt);

    if (!this.cleared && !ctx.player.dead && ctx.enemies.every((e) => !e.alive)) this.onCleared();
    if (this.cleared && !this.leaving && !ctx.player.dead && ctx.room.isAtExit(ctx.player)) this.leave();
  }

  onCleared() {
    const info = this.ctx.info;
    this.cleared = true;
    bus.emit(EV.ROOM_CLEARED, { index: info.index, boss: info.boss });
    if (info.boss || run.isLastRoom) {
      this.leaving = true;
      bus.emit(EV.VICTORY, {});
      this.time.delayedCall(1500, () => this.scene.start('Victory'));
      return;
    }
    this.ctx.room.openGate();
    bus.emit(EV.GATE_OPEN, { index: info.index });
    if (CONFIG.rules.settleTrigger === 'auto') this.time.delayedCall(600, () => this.leave());
  }

  leave() {
    if (this.leaving) return;
    this.leaving = true;
    bus.emit(EV.DOOR_ENTER, { index: this.ctx.info.index });
    this.cameras.main.fadeOut(250, 18, 13, 10);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('Reward'));
  }
}
