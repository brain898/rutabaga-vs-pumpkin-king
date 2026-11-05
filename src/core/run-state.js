// 本局状态（一局 = 从开始到死亡或通关）。所有跨房间保留的数据都在这里，场景切换不会丢。
// 修改状态请用这里的方法，它们会发事件通知 HUD 等模块；不要直接改字段。
import { CONFIG } from '../config/index.js';
import { bus, EV } from './events.js';
import { genMap, levelCfg, makeNode } from './route.js';
import { save } from './save.js';

class RunState {
  constructor() {
    /** 'normal' 普通 / 'midnight' 午夜模式（通关后在营地打开）。开新局时不重置，由营地设置 */
    this.mode = 'normal';
    this.reset();
  }

  reset() {
    /** 本关路线图（见 core/route.js 的 genMap）；path = 本关走过的节点 id */
    this.map = genMap(1);
    this.path = [];
    /** 当前房间节点；roomIndex = 本局第几间（0 起，统计和调试用） */
    this.node = this.map.rows[0][0];
    this.path.push(this.node.id);
    this.roomIndex = 0;
    /** 本关已经出现过的宝箱房、老虎机房次数（限制每关最多几次） */
    this.levelUsed = {};
    /** 午夜时钟：t 本房已走秒数，limit 每房总秒数，stage 已触发档位 */
    this.resetClock();
    /** 已拿的行为卡 { jack: true, ... } */
    this.perks = {};
    /** 卡牌加成，单位 %。hpMul 只在 hpMode = 'mul' 时用 */
    this.buffs = { hp: 0, hpMul: 1, crit: 0, spd: 0, atk: 0, aspd: 0 };
    /** 营地升级和救出伙伴的被动（局外进度，见 core/save.js、config/meta.js） */
    const pas = save.passives();
    this.passives = pas;
    this.flatHp = save.level('rind') * 15 + (pas.hp || 0);
    this.hp = this.maxHp();
    this.pumpkins = CONFIG.rules.startPumpkins + save.level('seeds') * 4;
    /** 武器栏：[{ id, enh, carve }, null]，enh = 雕刻过（显示强化版的图），carve = 'a' | 'b' 哪条雕刻路线 */
    this.weapons = Array.from({ length: CONFIG.rules.maxWeaponSlots }, () => null);
    this.weapons[0] = { id: CONFIG.rules.startWeapon, enh: false, carve: null };
    if (save.level('second')) {
      const pool = save.unlockedWeapons().filter((id) => id !== CONFIG.rules.startWeapon);
      if (pool.length) this.weapons[1] = { id: pool[Math.floor(Math.random() * pool.length)], enh: false, carve: null };
    }
    this.activeSlot = 0;
    /** 灯笼大招的灯火（0～CONFIG.lantern.max） */
    this.lantern = save.level('flame') ? CONFIG.lantern.max / 2 : 0;
    /** 完美翻滚之后，这个时刻（毫秒，场景时间）之前的攻击必定暴击 */
    this.critUntil = 0;
    /** 本局救出的伙伴（关卡号）、打败的首领、读过的刻字石 */
    this.rescued = [];
    this.guardsDown = 0;
    this.kingDown = false;
    this.lore = [];
    /** 本局清掉的战斗类房间数（结算灯火用） */
    this.roomsCleared = 0;
    /** 这一局的灯火已经存进存档（GameOver / Victory 只结算一次） */
    this.settled = false;
    this.settledEmbers = 0;
    /** 已选的卡 [{ stat, val, w }] */
    this.cards = [];
    /** 本房间重抽次数（rerollReset 时每个房间清零）、本局老虎机次数 */
    this.rerollCount = 0;
    this.slotCount = 0;
    this.stats = { kills: 0, damageTaken: 0, time: 0 };
    this.god = false;
  }

  // ---------- 房间 ----------
  /** 当前房间信息（= node，另外带上 index 和 room 两个旧字段） */
  get roomInfo() { return Object.assign(this.node, { index: this.roomIndex, room: this.node.depth + 1 }); }
  get level() { return this.node.level; }
  get isLastRoom() { return this.node.boss; }

  /**
   * 走进一扇门：每房重置时钟，换关时重置本关计数。entry = 从哪一边进来。
   * @param {object} node core/route.js 造的节点
   * @param {'bottom'|'left'|'right'} entry
   */
  enterNode(node, entry = 'bottom') {
    if (node.descend || node.level !== this.node.level) {
      this.levelUsed = {};
      // 进新的一关：生成这一关的路线图，从图上的第一间开始
      if (!this.map || this.map.level !== node.level) this.map = genMap(node.level);
      this.path = [];
      if (node.descend) node = this.map.rows[0][0];
    }
    node.entry = entry;
    this.node = node;
    this.path.push(node.id);
    this.resetClock();
    this.roomIndex++;
    if (node.type === 'treasure' || node.type === 'slots') this.levelUsed[node.type] = (this.levelUsed[node.type] || 0) + 1;
  }

  /** 从隐藏房间开始（调试 ?secret=1 用）：全部武器到手，房间里自选强化版和卡牌 */
  startAtSecret() {
    this.node = makeNode(1, 0, 'secret', { id: 'secret' });
    this.resetClock();
    this.unlockAllWeapons();
  }

  /** 从某一关第 1 间开始（调试 ?level=2 用） */
  startAtLevel(level) {
    this.map = genMap(level);
    this.node = this.map.rows[0][0];
    this.path = [this.node.id];
    this.resetClock();
  }

  /** 直接进某一关的 Boss / 守门房（调试 ?boss=1 用） */
  startAtBoss(level = CONFIG.levels.length) {
    this.map = genMap(level);
    this.node = this.map.rows.at(-1)[0];
    this.path = [this.node.id];
    this.resetClock();
  }

  // ---------- 午夜时钟 ----------
  resetClock() { this.clock = { t: 0, limit: CONFIG.midnight.roomSeconds, midnight: false, stage: 0 }; }
  get clockVisible() { return CONFIG.midnight.enabled && this.mode === 'midnight' && ['combat', 'elite', 'guard', 'challenge'].includes(this.node.type); }
  /** 这间房里时钟走不走：只有战斗房走，Boss 房不走 */
  get clockRunning() { return this.clockVisible && !this.clock.midnight; }
  /** 走 dt 秒，刚好到午夜的那一帧返回 true */
  tickClock(dt) {
    if (!this.clockRunning) return false;
    this.clock.t = Math.min(this.clock.limit, this.clock.t + dt);
    for (let i = this.clock.stage; i < CONFIG.midnight.stages.length; i++) {
      const stage = CONFIG.midnight.stages[i];
      if (this.clockHour + 1e-9 < stage.hour) break;
      this.clock.stage = i + 1;
      bus.emit(EV.CLOCK_HOUR, { hour: stage.hour, stage: i + 1, level: this.level, index: this.roomIndex });
    }
    if (this.clock.t >= this.clock.limit) { this.clock.t = this.clock.limit; this.clock.midnight = true; return true; }
    return false;
  }
  /** 时钟上的时间（小时，21～24） */
  get clockHour() { return CONFIG.midnight.startHour + (24 - CONFIG.midnight.startHour) * Math.min(1, this.clock.t / this.clock.limit); }

  /** 怪物血量倍率（逐关变难） */
  enemyHpScale(level = this.level) {
    return (CONFIG.difficulty.enabled ? levelCfg(level).hpMul ?? 1 : 1) * (this.mode === 'midnight' ? CONFIG.midnightMode.hpMul : 1);
  }
  /** 怪物攻击倍率（逐关变难，午夜模式再乘） */
  enemyAtkScale(level = this.level) {
    return (CONFIG.difficulty.enabled ? levelCfg(level).atkMul ?? 1 : 1) * (this.mode === 'midnight' ? CONFIG.midnightMode.atkMul : 1);
  }

  // ---------- 属性 ----------
  maxHp() {
    const b = CONFIG.base;
    const base = b.pHp + (this.flatHp || 0);
    return b.hpMode === 'mul' ? base * this.buffs.hpMul : base * (1 + this.buffs.hp / 100);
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
  damageMult(enh) { return (1 + this.buffs.atk / 100) * (enh ? 1 + CONFIG.carvings.dmgPct / 100 : 1); }
  critChance() { return (this.buffs.crit + (this.perks.moth && this.lanternFull ? CONFIG.perks.moth.crit : 0)) / 100; }

  // ---------- 行为卡流派 ----------
  /** 这个流派拿了几张 */
  familyCount(fam) { return Object.keys(this.perks).filter((id) => CONFIG.perks[id]?.family === fam).length; }
  /** 套装效果生效了没有（同流派 3 张） */
  hasSet(fam) { return this.familyCount(fam) >= 3; }

  // ---------- 灯笼大招 ----------
  /** 充灯火（救出 Little Wick 后充得更快），满了返回 true */
  addLantern(n) {
    if (n <= 0) return false;
    const was = this.lantern, max = CONFIG.lantern.max;
    const mul = (1 + (this.passives?.lantern || 0) / 100 + (this.perks?.bonfire ? CONFIG.perks.bonfire.mul / 100 : 0)) * (this.hasSet?.('light') ? 2 : 1);
    this.lantern = Math.min(max, this.lantern + n * mul);
    if (this.lantern !== was) bus.emit(EV.LANTERN_CHANGED, { value: this.lantern, max, full: this.lantern >= max, justFull: was < max && this.lantern >= max });
    return this.lantern >= max;
  }
  get lanternFull() { return this.lantern >= CONFIG.lantern.max; }
  /** 用掉全部灯火，不满返回 false */
  spendLantern() {
    if (!this.lanternFull) return false;
    this.lantern = 0;
    bus.emit(EV.LANTERN_CHANGED, { value: 0, max: CONFIG.lantern.max, full: false });
    return true;
  }

  // ---------- 局外结算 ----------
  /** 这一局结束时该给多少灯火（死亡、通关都算） */
  embersEarned() {
    const E = CONFIG.embers;
    const n = this.roomsCleared * E.perRoom + Math.floor(this.stats.kills / E.perKills)
      + this.guardsDown * E.guard + (this.kingDown ? E.boss : 0) + this.rescued.length * E.rescue;
    return Math.round(n * (this.mode === 'midnight' ? E.midnightMul : 1));
  }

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
    if (card.perk) {
      const fam = CONFIG.perks[card.perk]?.family, had = fam ? this.hasSet(fam) : true;
      this.perks[card.perk] = true;
      this.cards.push(card);
      bus.emit(EV.CARD_PICKED, { card, setDone: !had && this.hasSet(fam) ? fam : null });
      return;
    }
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

  /** 去掉一张已拿的卡（隐藏房间的卡牌祭坛用）：数值卡扣回加成，行为卡失效。没拿过返回 false */
  removeCard(card) {
    const i = this.cards.findIndex((c) => (card.perk ? c.perk === card.perk : !c.perk && c.stat === card.stat && c.val === card.val));
    if (i < 0) return false;
    this.cards.splice(i, 1);
    if (card.perk) delete this.perks[card.perk];
    else if (card.stat === 'hp') { this.buffs.hp -= card.val; this.buffs.hpMul /= 1 + card.val / 100; }
    else this.buffs[card.stat] -= card.val;
    this.hp = Math.min(this.hp, this.maxHp());
    bus.emit(EV.CARD_PICKED, { card });
    bus.emit(EV.HP_CHANGED, { hp: this.hp, maxHp: this.maxHp() });
    return true;
  }

  /** 清空所有卡（加成归零、行为卡全部失效），血量按新上限截断 */
  clearCards() {
    this.cards = [];
    this.perks = {};
    this.buffs = { hp: 0, hpMul: 1, crit: 0, spd: 0, atk: 0, aspd: 0 };
    this.hp = Math.min(this.hp, this.maxHp());
    bus.emit(EV.CARD_PICKED, { card: null });
    bus.emit(EV.HP_CHANGED, { hp: this.hp, maxHp: this.maxHp() });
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
  giveWeapon(id, enh = false, carve = null) {
    if (enh && !carve) carve = Math.random() < 0.5 ? 'a' : 'b';
    const have = this.weapons.findIndex((w) => w && w.id === id);
    if (have >= 0) {
      if (enh && !this.weapons[have].enh) {
        this.weapons[have] = { id, enh: true, carve };
        this._weaponsChanged();
        return { result: 'upgraded', slot: have };
      }
      return { result: 'duplicate', slot: have };
    }
    const empty = this.weapons.indexOf(null);
    if (empty >= 0) {
      this.weapons[empty] = { id, enh, carve: enh ? carve : null };
      this._weaponsChanged();
      return { result: 'added', slot: empty };
    }
    return { result: 'full', slot: -1 };
  }
  replaceWeapon(slot, id, enh = false, carve = null) {
    if (enh && !carve) carve = Math.random() < 0.5 ? 'a' : 'b';
    this.weapons[slot] = { id, enh, carve: enh ? carve : null };
    this._weaponsChanged();
  }
  /** 雕刻某一栏的武器（篝火房、商店）：换成强化版的图，带上这条雕刻路线 */
  carveWeapon(slot, carve) {
    const w = this.weapons[slot];
    if (!w) return;
    this.weapons[slot] = { id: w.id, enh: true, carve };
    this._weaponsChanged();
  }
  setActiveSlot(i) {
    if (i === this.activeSlot || !this.weapons[i]) return;
    this.activeSlot = i;
    this._weaponsChanged();
  }
  /** 隐藏房间：武器栏扩成每种武器一格，全部拿到手（已有的强化版保留） */
  unlockAllWeapons() {
    const ids = CONFIG.weaponIds;
    const had = this.weapons.filter(Boolean);
    const cur = this.activeWeapon?.id;
    this.weapons = ids.map((id) => { const w = had.find((x) => x.id === id); return { id, enh: !!w?.enh, carve: w?.carve || (w?.enh ? 'a' : null) }; });
    this.activeSlot = Math.max(0, ids.indexOf(cur));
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

/** 本局状态，全局唯一 */
export const run = new RunState();
