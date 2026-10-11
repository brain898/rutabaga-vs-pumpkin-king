// 「事件型」音效：只监听事件总线（core/events.js），不碰各模块内部。全局装一次（main.js）。
// 这些时刻老版本都没有声音：打中怪、打死怪、主角受伤 / 倒下、捡南瓜 / 心、选卡、拿武器、切武器、斧头飞回、清场、通关、怪物出生。
import { run } from './run-state.js';
import { bus, EV } from './events.js';
import { sfx } from './sfx.js';

let installed = false;

export function installSfxEvents() {
  if (installed) return;
  installed = true;

  bus.on(EV.ENEMY_HURT, (e) => sfx.hit({ weapon: e.weapon, crit: e.crit, x: e.enemy?.x }));
  // 南瓜王倒下有自己的连环爆炸（boss/pumpkin-king.js），这里不再叠
  bus.on(EV.ENEMY_KILLED, (e) => { if (e.type !== 'king') sfx.kill({ type: e.type, x: e.x }); });
  bus.on(EV.ENEMY_SPAWN, (e) => { if (e.enemy?.type !== 'king') sfx.spawn(e.enemy?.x); });

  bus.on(EV.PLAYER_HURT, (e) => sfx.hurt(e.maxHp > 0 && e.hp / e.maxHp <= 0.3));
  bus.on(EV.PLAYER_DEAD, () => sfx.dead());

  bus.on(EV.PICKUP, (e) => (e.kind === 'heart' ? sfx.heart() : sfx.pumpkin()));
  bus.on(EV.CARD_PICKED, (e) => { if (e.card) sfx.chime(); });

  // 武器栏变化：多了一把（或换了一把）是「拿到新武器」，只换了当前格是「切武器」
  let prev = null;
  bus.on(EV.RUN_START, () => { prev = null; });
  bus.on(EV.WEAPONS_CHANGED, (e) => {
    const ids = (e.weapons || []).map((w) => (w ? `${w.id}${w.enh ? '+' : ''}` : '')).join(',');
    if (prev && ids !== prev.ids) sfx.weaponGet();
    else if (prev && e.activeSlot !== prev.slot) sfx.swap();
    prev = { ids, slot: e.activeSlot };
  });
  // 斧头扔出去又飞回手里
  bus.on(EV.WEAPON_STATE, (e) => { if (e.id === 'axe' && e.grayed === false) sfx.catch(); });

  bus.on(EV.ROOM_CLEARED, (e) => { if (!e.boss && !run.isLastRoom) sfx.clear(); });
  bus.on(EV.VICTORY, () => sfx.victory());
}
