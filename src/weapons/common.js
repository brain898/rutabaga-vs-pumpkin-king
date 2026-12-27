// 武器共用小工具：弹道生成、挥砍弧光、合成音效（挂在 PLAYER_ATTACK 上）。
import { bus, EV } from '../core/events.js';
import { CONFIG } from '../config/index.js';
import { imageInfo, tex } from '../core/assets.js';
import { play, sample, tone, noise, rnd } from '../core/sfx-kit.js';
import { playFx } from '../core/fx-anim.js';

/**
 * 生成一个玩家弹道（箭、光球、飞斧共用）。速度、射程、长度、半径单位都是像素。
 * 调用方自己挂 onHitEnemy / onHitSolid / onHitBreakable；射程到了、飞出可活动范围会自动销毁，
 * 要改成别的处理（斧头落地）就覆盖 s.tick，用 s.baseTick(dt) 拿「是否该结束」。
 * @param {object} ctx 房间上下文
 * @param {{ key: string, fallback?: string, x: number, y: number, angle: number, speed: number, range: number,
 *   length: number, radius: number, rotate?: boolean, spin?: number }} o
 */
export function spawnShot(ctx, o) {
  const scene = ctx.scene;
  const key = tex(scene, o.key, o.fallback);
  const s = ctx.groups.playerShots.create(o.x, o.y, key);
  const info = imageInfo(key);
  const scale = o.length / Math.max(info?.w || s.width, info?.h || s.height);
  s.setScale(scale).setDepth(o.y + 40);
  if (o.rotate !== false) s.setRotation(o.angle);
  // 碰撞圆按显示半径换算成贴图像素，居中
  const rr = o.radius / scale;
  s.body.setCircle(rr, s.width / 2 - rr, s.height / 2 - rr);
  s.body.setVelocity(Math.cos(o.angle) * o.speed, Math.sin(o.angle) * o.speed);
  s.travelled = 0;
  const b = ctx.room.bounds;
  s.baseTick = (dt) => {
    s.travelled += o.speed * dt;
    s.setDepth(s.y + 40);
    if (o.spin) s.rotation += o.spin * dt;
    return s.travelled >= o.range || s.x < b.left || s.x > b.right || s.y < b.top || s.y > b.bottom;
  };
  s.tick = (dt) => { if (s.baseTick(dt)) s.destroy(); };
  return s;
}

/** 强化版（enh）的特效色调：橙色烛火 */
export const ENH_TINT = 0xffa040;

/**
 * 武器特技的冷却（大改造第一期）：每把武器实例一个 scd（秒），进新房间重建实例时清零。
 * 武器 update 里调 specialReady(this, input)，返回 true 就放特技；放完调 specialUsed(this) 记冷却。
 * HUD 读 weapon.scd / weapon.scdMax 画冷却扇形。
 */
export function specialReady(w, input, dt) {
  w.scd = Math.max(0, (w.scd || 0) - dt);
  return !!input.secondary && w.scd <= 0;
}
export function specialUsed(w, cd = CONFIG.specials[w.id]?.cd ?? 0) {
  w.scd = cd;
  w.scdMax = cd;
  bus.emit(EV.SPECIAL_USED, { slot: w.slot, weapon: w.id, cd });
}

/** 扩散的冲击环（震地、咒环、灯笼大招共用） */
export function ringFx(scene, x, y, r, color, { width = 5, duration = 320, from = 0.15, depth } = {}) {
  const ring = scene.add.circle(x, y, r * from).setStrokeStyle(width, color, 1).setDepth(depth ?? y + 2);
  scene.tweens.add({ targets: ring, radius: r, alpha: 0, duration, ease: 'Cubic.Out', onComplete: () => ring.destroy() });
  return ring;
}

/** 两点之间一道折线电弧（咒链雕刻），很快淡出 */
export function zapFx(scene, x1, y1, x2, y2, color = 0xc88aff) {
  const g = scene.add.graphics().setDepth(Math.max(y1, y2) + 60);
  g.lineStyle(3, color, 1).beginPath().moveTo(x1, y1);
  const n = 5;
  for (let i = 1; i < n; i++) {
    const k = i / n;
    g.lineTo(x1 + (x2 - x1) * k + (Math.random() - 0.5) * 16, y1 + (y2 - y1) * k + (Math.random() - 0.5) * 16);
  }
  g.lineTo(x2, y2).strokePath();
  scene.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
}

/**
 * 近战挥砍拖尾（美术 v4 的帧动画，图统一画成凸面朝右，按攻击方向旋转，朝左时上下镜像，和旧月牙的处理一致）。
 * 清单里没有这张特效时返回 null，调用方继续用旧的月牙。
 * @param {{ scale?: number, tint?: number }} [o] scale 放大倍数；tint 染色（重击金色、强化版橙色）
 */
export function slashAnim(ctx, key, aim, reach, o = {}) {
  const scene = ctx.scene, p = ctx.player;
  const side = Math.cos(aim) < 0 ? -1 : 1;
  const x = p.x + Math.cos(aim) * reach * 0.5, y = p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.45;
  const fx = playFx(scene, key, x, y, reach * 2.0 * (o.scale ?? 1), { rot: aim, depth: p.y + 50 });
  if (!fx) return null;
  fx.setFlipY(side < 0);
  if (o.tint != null) fx.setTint(o.tint);
  return fx;
}

/** 几颗向外飞散、淡出的火星（强化版武器用） */
export function embers(scene, x, y, n = 5, spread = 28) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, d = spread * (0.5 + Math.random());
    const c = scene.add.circle(x, y, 2 + Math.random() * 2, Math.random() < 0.5 ? 0xffb347 : 0xff6a1f, 0.95).setDepth(y + 60);
    scene.tweens.add({ targets: c, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d - 10, alpha: 0, duration: 320 + Math.random() * 200, ease: 'Cubic.Out', onComplete: () => c.destroy() });
  }
}

/** 在 (x, y) 播一个命中类特效，强化版染橙色并带火星。清单里没有这张特效返回 null */
export function hitAnim(scene, key, x, y, size, enh, o = {}) {
  const fx = playFx(scene, key, x, y, size, o);
  if (!fx) return null;
  if (enh) { fx.setTint(ENH_TINT); embers(scene, x, y, 5, size * 0.4); }
  return fx;
}

/**
 * 飞行中留残影：每隔 interval 秒在弹道位置放一个淡出的小东西。用法：在弹道 tick 里调 trail.step(dt)。
 * make(x, y) 返回一个已设好位置、大小、深度的显示对象，这里负责淡出和销毁。
 */
export function trailEmitter(scene, s, make, { interval = 0.04, life = 180, alpha = 0.45 } = {}) {
  let t = 0;
  return {
    step(dt) {
      t -= dt;
      if (t > 0 || !s.active) return;
      t = interval;
      const g = make(s.x, s.y);
      if (!g) return;
      g.setAlpha(alpha);
      scene.tweens.add({ targets: g, alpha: 0, duration: life, onComplete: () => g.destroy() });
    },
  };
}

/**
 * 近战挥砍弧光：有美术特效（fxKey）就播帧动画，没有就用白色（强化版金色）月牙，大小贴合 arc 和 reach。
 * 强化版：特效叠橙色色调，加几颗火星。
 */
export function slashFx(ctx, aim, reach, arcDeg, enh, fxKey) {
  const scene = ctx.scene, p = ctx.player;
  if (fxKey) {
    const fx = slashAnim(ctx, fxKey, aim, reach, { scale: 0.85 + (arcDeg / 110) * 0.15, tint: enh ? ENH_TINT : undefined });
    if (fx) {
      if (enh) embers(scene, p.x + Math.cos(aim) * reach * 0.7, p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.6, 5, 30);
      return;
    }
  }
  const side = Math.cos(aim) < 0 ? -1 : 1;
  const arc = scene.add.image(p.x + Math.cos(aim) * reach * 0.55, p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.5, tex(scene, 'fx_slash'));
  const s = ((reach * 0.95) / arc.height) * (0.8 + (arcDeg / 110) * 0.2);
  arc.setRotation(aim).setFlipY(side < 0).setDepth(p.y + 50).setAlpha(0.95).setScale(s * 0.6);
  if (enh) arc.setTint(0xffe38a);
  scene.tweens.add({ targets: arc, scale: s, duration: 90, ease: 'Quad.Out' });
  scene.tweens.add({ targets: arc, alpha: 0, delay: 60, duration: 140, onComplete: () => arc.destroy() });
}

// ---------- 合成音效（WebAudio，工具在 core/sfx-kit.js），每把武器一个 ----------
// 这里只管「出招」那一下（挥空也会响）；打中的声音在 core/sfx.js 的 hit，由 ENEMY_HURT 事件触发。
// 老版本挥剑只有 0.14 的滤波噪声，比背景音乐轻 20dB 以上基本听不见；现在每把都是「起音稍慢的风声」+ 自己的特色，
// 而且比命中声轻一档：挥空和打中一听就分得开。
const SFX = {
  // 剑：一道快的「唰」（带通从中频扫到高频）+ 一层很轻的气声
  sword: (t) => {
    const k = rnd(0.07);
    noise(t, 0.17, 'bandpass', 700 * k, 3000 * k, 1, { q: 1.6, attack: 0.035 });
    noise(t, 0.1, 'highpass', 6000, 4500, 0.2, { attack: 0.02 });
  },
  // 斧：近战是更低更重的「呼」；扔出去是一边转一边飞的「呼呼呼」（振幅调制）
  axe: (t, k) => {
    const r = rnd(0.06);
    if (k === 'throw') {
      noise(t, 0.42, 'bandpass', 1300 * r, 700, 1, { q: 1.2, attack: 0.03, am: [15, 0.85] });
      noise(t, 0.05, 'bandpass', 2000, 1600, 0.5, { q: 4 });
    } else {
      noise(t, 0.22, 'bandpass', 380 * r, 1600 * r, 0.85, { q: 1.3, attack: 0.05 });
      tone(t, 0.14, 'sine', 150, 85, 0.2, { attack: 0.03 });
    }
  },
  // 弓：弓弦的「嘣」（锯齿波过一个快速关上的低通）+ 箭出去的「咻」
  bow: (t) => {
    const r = rnd(0.05);
    tone(t, 0.2, 'sawtooth', 196 * r, 180 * r, 0.5, { lp: [3200, 280], lpQ: 5, attack: 0.002 });
    noise(t, 0.05, 'highpass', 3500, 2200, 0.35);
    noise(t + 0.02, 0.14, 'bandpass', 2600, 1300, 0.3, { q: 2.5, attack: 0.02 });
  },
  // 法杖：要尖锐、有攻击性。四层：极短的高频噪声当裂响（尖）+ 锯齿波快速下滑 1600→170（谐波多，往下扫就是凶）
  // + 一层失谐方波制造拍频（刺）+ 带通噪声的余韵。老版本这把是唯一听得清的，所以只整体抬响、形状不动
  staff: (t) => {
    noise(t, 0.03, 'highpass', 4200, 7000, 0.5, { q: 1.4 });     // 裂响
    tone(t, 0.15, 'sawtooth', 1600, 170, 0.42);                    // 主体：往下扫的锯齿波
    tone(t, 0.12, 'square', 2350, 260, 0.17);                     // 上方失谐方波，拍频更刺
    noise(t + 0.02, 0.16, 'bandpass', 3000, 800, 0.34, { q: 2.6 }); // 余韵：往下扫的"滋滋"
  },
  // 锤：砸到地上那一下。重低音 + 失真的土块炸开 + 碎土落下（锤子没有单独的命中材质也够重）
  hammer: (t) => {
    tone(t, 0.35, 'sine', 105, 34, 1, { drive: 1.5 });
    noise(t, 0.32, 'lowpass', 2200, 120, 0.85, { q: 0.7, drive: 2.5 });
    noise(t, 0.035, 'highpass', 2500, 1800, 0.45);
    for (let i = 0; i < 5; i++) noise(t + 0.06 + Math.random() * 0.2, 0.04, 'bandpass', 700 + Math.random() * 900, 500, 0.2, { q: 4 });
  },
};
/** 放某把武器的出招音效（__dev.sfxTest 试听也用它） */
export const playWeaponSfx = (weapon, kind) => play('weapon', (t) => {
  const key = { sword: 'swing_sword', axe: 'swing_heavy', hammer: 'slam_hammer', bow: 'shot_bow', staff: 'cast_staff' }[weapon];
  // 飞斧要保留旋转的振幅调制，短挥斧素材不能代替飞行声。
  if (weapon === 'axe' && kind === 'throw') {
    if (sample(t, 'gust', { rate: 1.45 })) {
      sample(t + 0.105, 'swing_heavy', { rate: 1.39, vol: 0.52 });
      return;
    }
  } else if (key && sample(t, key)) return;
  (SFX[weapon] || SFX.sword)(t, kind);
});

let sfxOn = false;
/** 全局只装一次：每次 PLAYER_ATTACK 出一声（大锤在砸地那一刻才发事件，前摇不出声） */
export function installSfx() {
  if (sfxOn) return;
  sfxOn = true;
  bus.on(EV.PLAYER_ATTACK, (e) => playWeaponSfx(e.weapon, e.kind));
}
