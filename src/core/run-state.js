// 本局状态（一局 = 从开始到死亡或通关）。所有跨房间保留的数据都在这里，场景切换不会丢。
// 修改状态请用这里的方法，它们会发事件通知 HUD 等模块；不要直接改字段。
import { CONFIG, ROOMS } from '../config/index.js';
import { bus, EV } from './events.js';

class RunState {
  constructor() { this.reset(); }

  reset() {
    /** 当前房间序号 0～8 */
    this.roomIndex = 0;
    /** 卡牌加成，单位 %。hpMul 只在 hpMode = 'mul' 时用 */
    this.buffs = { hp: 0, hpMul: 1, crit: 0, spd: 0, atk: 0, aspd: 0 };
    this.hp = CONFIG.base.pHp;
    this.pumpkins = CONFIG.rules.startPumpkins;
    /** 武器栏：[{ id, enh }, null]，enh = 强化版 */
    this.weapons = Array.from({ length: CONFIG.rules.maxWeaponSlots }, () => null);
    this.weapons[0] = { id: CONFIG.rules.startWeapon, enh: false };
    this.activeSlot = 0;
    /** 已选的卡 [{ stat, val, w }] */
    this.cards = [];
    /** 本房间重抽次数（rerollReset 时每个房间清零）、本局老虎机次数 */
    this.rerollCount = 0;
    this.slotCount = 0;
    this.stats = { kills: 0, damageTaken: 0, time: 0 };
    this.god = false;
  }

  // ---------- 房间 ----------
  get roomInfo() { return ROOMS[this.roomIndex]; }
  get level() { return this.roomInfo.level; }
  get isLastRoom() { return this.roomIndex >= ROOMS.length - 1; }

  /** 怪物血量倍率（逐关变难） */
  enemyHpScale(level = this.level) { return diffScale(CONFIG.difficulty.hpPct, level); }
  /** 怪物攻击倍率（逐关变难） */
  enemyAtkScale(level = this.level) { return diffScale(CONFIG.difficulty.atkPct, level); }

  // ---------- 属性 ----------
  maxHp() {
    const b = CONFIG.base;
    return b.hpMode === 'mul' ? b.pHp * this.buffs.hpMul : b.pHp * (1 + this.buffs.hp / 100);
  }
  /** 移速，格/秒 */
  moveSpeed() { return CONFIG.base.pSpeed * (1 + this.buffs.spd / 100); }
  /** 加成后的攻速（有封顶） */
  effAspd(weaponId) {
    const a = CONFIG.weapons[weaponId].aspd * (1 + this.buffs.aspd / 100);
    return CONFIG.base.aspdCap ? Math.min(100, a) : a;
  }
  /** 攻击间隔，秒。攻速 50 = 每秒 1 下 */
  attackInterval(weaponId) {
    const perSec = (this.effAspd(weaponId) / 50) * CONFIG.base.aspdUnit;
    return perSec > 0 ? 1 / perSec : 99;
  }
  /** 伤害倍率（攻击卡 × 强化版），不含暴击 */
  damageMult(enh) { return (1 + this.buffs.atk / 100) * (enh ? 1 + CONFIG.drops.enhPct / 100 : 1); }
  critChance() { return this.buffs.crit / 100; }

  // ---------- 血量 ----------
  /** 扣血，返回实际扣掉的量。只给 Player.hurt 调用，其他模块要伤害玩家请用 player.hurt() */
  damage(n) {
    const before = this.hp;
    this.hp = Math.max(0, this.hp - n);
    this.stats.damageTaken += before - this.hp;
    bus.emit(EV.HP_CHANGED, { hp: this.hp, maxHp: this.maxHp() });
    return before - this.hp;
  }
  /** 回血，返回实际回了多少 */
  heal(n) {
    const before = this.hp;
    this.hp = Math.min(this.maxHp(), this.hp + n);
    if (this.hp !== before) bus.emit(EV.HP_CHANGED, { hp: this.hp, maxHp: this.maxHp() });
    return this.hp - before;
  }

  // ---------- 南瓜 ----------
  addPumpkins(n) {
    this.pumpkins += n;
    bus.emit(EV.PUMPKINS_CHANGED, { pumpkins: this.pumpkins, delta: n });
  }
  /** 花南瓜，不够返回 false */
  spendPumpkins(n) {
    if (this.pumpkins < n) return false;
    this.pumpkins -= n;
    bus.emit(EV.PUMPKINS_CHANGED, { pumpkins: this.pumpkins, delta: -n });
    return true;
  }

  // ---------- 卡牌 ----------
  applyCard(card) {
    const before = this.maxHp();
    if (card.stat === 'hp') { this.buffs.hp += card.val; this.buffs.hpMul *= 1 + card.val / 100; }
    else this.buffs[card.stat] += card.val;
    const after = this.maxHp();
    if (card.stat === 'hp' && CONFIG.base.hpHeal === 'gain') this.hp += after - before;
    this.hp = Math.min(this.hp, after);
    this.cards.push(card);
    bus.emit(EV.CARD_PICKED, { card });
    bus.emit(EV.HP_CHANGED, { hp: this.hp, maxHp: after });
  }

  // ---------- 武器 ----------
  get activeWeapon() { return this.weapons[this.activeSlot]; }

  /**
   * 获得一把武器（老虎机出货时调用）。
   * @returns {{ result: 'added'|'upgraded'|'duplicate'|'full', slot: number }}
   *  - added：放进了空栏
   *  - upgraded：已有同一把普通版，换成强化版
   *  - duplicate：已有（返还南瓜由调用方按 drops.refund 处理）
   *  - full：两栏都满，调用方按 rules.fullSlotsPolicy 让玩家选替换哪一把或放弃，再调用 replaceWeapon
   */
  giveWeapon(id, enh = false) {
    const have = this.weapons.findIndex((w) => w && w.id === id);
    if (have >= 0) {
      if (enh && !this.weapons[have].enh) {
        this.weapons[have] = { id, enh: true };
        this._weaponsChanged();
        return { result: 'upgraded', slot: have };
      }
      return { result: 'duplicate', slot: have };
    }
    const empty = this.weapons.indexOf(null);
    if (empty >= 0) {
      this.weapons[empty] = { id, enh };
      this._weaponsChanged();
      return { result: 'added', slot: empty };
    }
    return { result: 'full', slot: -1 };
  }
  replaceWeapon(slot, id, enh = false) {
    this.weapons[slot] = { id, enh };
    this._weaponsChanged();
  }
  setActiveSlot(i) {
    if (i === this.activeSlot || !this.weapons[i]) return;
    this.activeSlot = i;
    this._weaponsChanged();
  }
  /** 切到下一把（滚轮） */
  cycleWeapon(dir = 1) {
    const n = this.weapons.length;
    for (let k = 1; k < n; k++) {
      const i = (this.activeSlot + dir * k + n) % n;
      if (this.weapons[i]) { this.setActiveSlot(i); return; }
    }
  }
  _weaponsChanged() {
    bus.emit(EV.WEAPONS_CHANGED, { weapons: this.weapons.slice(), activeSlot: this.activeSlot });
  }
}

function diffScale(pct, level) {
  const d = CONFIG.difficulty;
  if (!d.enabled || level <= 1) return 1;
  return d.mode === 'mul' ? Math.pow(1 + pct / 100, level - 1) : 1 + (pct / 100) * (level - 1);
}

/** 本局状态，全局唯一 */
export const run = new RunState();
