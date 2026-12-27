// 全局事件总线。模块之间只通过这里和 run（本局状态）通信，不直接引用彼此的内部实现。
import Phaser from 'phaser';

export const bus = new Phaser.Events.EventEmitter();

/**
 * 事件名。参数都是一个对象，字段见每行注释。新增事件要在接口约定里登记。
 */
export const EV = {
  RUN_START: 'run:start',               // {}
  ROOM_ENTER: 'room:enter',             // { index, level, room, boss }
  ROOM_CLEARED: 'room:cleared',         // { index, boss }
  GATE_OPEN: 'gate:open',               // { index }
  DOOR_ENTER: 'door:enter',             // { index }  玩家走进打开的门
  PLAYER_HURT: 'player:hurt',           // { amount, hp, maxHp, srcX, srcY }
  PLAYER_DEAD: 'player:dead',           // {}
  PLAYER_ATTACK: 'player:attack',       // { weapon, angle, kind }  kind: 'melee' | 'shot' | 'throw' | 'slam'
  PLAYER_DODGE: 'player:dodge',         // { x, y, dirX, dirY }  开始翻滚（改版 v3）
  CLOCK_HOUR: 'clock:hour',            // { hour, stage, level, index } 当前战斗房整点加压
  MIDNIGHT: 'clock:midnight',           // { level, index } 当前战斗房走到 24:00
  HP_CHANGED: 'hp:changed',             // { hp, maxHp }
  PUMPKINS_CHANGED: 'pumpkins:changed', // { pumpkins, delta }
  WEAPONS_CHANGED: 'weapons:changed',   // { weapons, activeSlot }
  WEAPON_STATE: 'weapon:state',         // { slot, id, grayed }  例如斧头扔出去后 grayed = true
  CARD_PICKED: 'card:picked',           // { card }
  ENEMY_SPAWN: 'enemy:spawn',           // { enemy }
  ENEMY_HURT: 'enemy:hurt',             // { enemy, amount, crit }
  ENEMY_KILLED: 'enemy:killed',         // { enemy, type, x, y, drops }  drops = false 时不掉落（例如骷髅散架）
  PICKUP: 'pickup:collected',           // { kind, value, x, y }  kind: 'pumpkin' | 'heart'
  BOSS_HP: 'boss:hp',                   // { hp, maxHp }
  BOSS_PHASE: 'boss:phase',             // { phase }  1 普通 / 2 狂暴
  BOSS_INFO: 'boss:info',               // { name }  守门首领 / Boss 的名字（HUD 血条下面显示）
  LANTERN_CHANGED: 'lantern:changed',   // { value, max, full, justFull }  灯笼大招的灯火
  LANTERN_FLARE: 'lantern:flare',       // { x, y }  放出灯笼大招
  PERFECT_DODGE: 'player:perfect',      // { x, y, chain }  完美翻滚
  SPECIAL_USED: 'player:special',       // { slot, weapon, cd }  武器特技，cd 秒后好
  WAVE: 'room:wave',                    // { wave, total }  第几波怪出来了（从 1 起）
  VICTORY: 'run:victory',               // {}
};

/**
 * 在场景存活期间监听事件，场景关闭时自动取消，避免切房间后旧监听还在。
 * @param {Phaser.Scene} scene
 * @param {string} event
 * @param {Function} fn
 * @param {any} [ctx]
 */
export function listen(scene, event, fn, ctx) {
  bus.on(event, fn, ctx);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => bus.off(event, fn, ctx));
}
