// 注册表：武器和怪物都在这里登记，主循环只按 id 查表，不写死具体类型。
// 子 agent 新增一种武器或怪物，只要在自己文件夹的 index.js 里调用 registerWeapon / registerEnemy。
// 查不到的 id 会回退：武器回退到长剑，怪物回退到僵尸（控制台提示一次）。实现之后自动换成真的。

/**
 * @typedef {object} WeaponInput 每帧传给武器的输入
 * @property {number} aim 瞄准角度（弧度，指向鼠标）
 * @property {boolean} attack 左键是否按住（按住连发）
 * @property {boolean} secondary 右键这一帧是否刚按下（武器特技；斧头是投掷）
 */
/**
 * @typedef {object} WeaponInstance 一把装备中的武器（每个武器栏一个实例）
 * @property {string} id 武器 id
 * @property {boolean} enh 是否强化版
 * @property {string} texture 手上显示的图片 key
 * @property {(dt: number, input: WeaponInput) => void} update 每帧调用（只有当前手上的那把会被调用）
 * @property {() => void} [onEquip] 切到这把时
 * @property {() => void} [onUnequip] 切走时
 * @property {() => void} [destroy] 离开房间或被替换时
 * @property {number} [swing] 手上武器的额外旋转（弧度），挥砍动画用；玩家每帧读取
 * @property {boolean} [hidden] true 时手上不显示（例如斧头扔出去了）
 */
/**
 * @typedef {object} WeaponDef 注册表里的武器定义
 * @property {string} id 和 config/weapons.js 的 key 一致
 * @property {(ctx: object, opts: { enh: boolean, slot: number, id: string, carve: 'a'|'b'|null }) => WeaponInstance} create
 */
/**
 * @typedef {object} EnemyDef 注册表里的怪物定义
 * @property {string} id 和 config/levels.js 里 spawns 的 key 一致
 * @property {(scene: Phaser.Scene, x: number, y: number, opts: object) => object} create 返回 Enemy 实例（见 entities/enemy.js）
 */

const weapons = new Map();
const enemies = new Map();
const warned = new Set();

export const FALLBACK_WEAPON = 'sword';
export const FALLBACK_ENEMY = 'zomb';

/** @param {WeaponDef} def */
export function registerWeapon(def) { weapons.set(def.id, def); }
/** @param {EnemyDef} def */
export function registerEnemy(def) { enemies.set(def.id, def); }

export function hasWeapon(id) { return weapons.has(id); }
export function hasEnemy(id) { return enemies.has(id); }

/**
 * 创建武器实例。没注册的 id 用长剑的行为代替，但手上显示的仍是这把武器的图。
 * @returns {WeaponInstance}
 */
export function createWeapon(ctx, id, enh, slot, carve = null) {
  let def = weapons.get(id);
  if (!def) {
    warnOnce('weapon:' + id, `[registry] 武器 ${id} 还没实现，先用 ${FALLBACK_WEAPON} 的行为代替`);
    def = weapons.get(FALLBACK_WEAPON);
  }
  return def.create(ctx, { enh, slot, id, carve: enh ? carve || 'a' : null });
}

/** 刷一只怪。没注册的类型用僵尸代替（实现之后自动换成真的） */
export function spawnEnemy(scene, type, x, y, opts = {}) {
  let def = enemies.get(type);
  if (!def) {
    warnOnce('enemy:' + type, `[registry] 怪物 ${type} 还没实现，先用 ${FALLBACK_ENEMY} 代替`);
    def = enemies.get(FALLBACK_ENEMY);
  }
  return def.create(scene, x, y, { ...opts, requestedType: type });
}

function warnOnce(k, msg) {
  if (warned.has(k)) return;
  warned.add(k);
  console.info(msg);
}
