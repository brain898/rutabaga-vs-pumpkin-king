// 武器共用小工具：弹道生成、挥砍弧光、合成音效（挂在 PLAYER_ATTACK 上）。
import { bus, EV } from '../core/events.js';
import { imageInfo, tex } from '../core/assets.js';
import { audioState } from '../core/sfx.js';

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

/** 近战挥砍弧光：白色（强化版金色）月牙，大小贴合 arc 和 reach */
export function slashFx(ctx, aim, reach, arcDeg, enh) {
  const scene = ctx.scene, p = ctx.player;
  const side = Math.cos(aim) < 0 ? -1 : 1;
  const arc = scene.add.image(p.x + Math.cos(aim) * reach * 0.55, p.y - p.radius * 0.4 + Math.sin(aim) * reach * 0.5, tex(scene, 'fx_slash'));
  const s = ((reach * 0.95) / arc.height) * (0.8 + (arcDeg / 110) * 0.2);
  arc.setRotation(aim).setFlipY(side < 0).setDepth(p.y + 50).setAlpha(0.95).setScale(s * 0.6);
  if (enh) arc.setTint(0xffe38a);
  scene.tweens.add({ targets: arc, scale: s, duration: 90, ease: 'Quad.Out' });
  scene.tweens.add({ targets: arc, alpha: 0, delay: 60, duration: 140, onComplete: () => arc.destroy() });
}

// ---------- 合成音效（WebAudio），每把武器一个 ----------
let actx = null;
function audio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch (e) { return null; }
}
function noise(t, dur, type, f0, f1, vol, q = 1) {
  const a = audio(); if (!a) return;
  const n = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); g.connect(a.destination); src.start(t);
}
function tone(t, dur, type, f0, f1, vol) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  sword: (t) => noise(t, 0.11, 'bandpass', 500, 2200, 0.14, 1.2),
  axe: (t, k) => (k === 'throw' ? noise(t, 0.2, 'bandpass', 700, 1500, 0.16, 1.5) : noise(t, 0.13, 'bandpass', 400, 1800, 0.18, 1.0)),
  bow: (t) => { tone(t, 0.09, 'triangle', 420, 140, 0.18); noise(t, 0.07, 'highpass', 3000, 1500, 0.07); },
  // 法杖：要尖锐、有攻击性。老写法是两个正弦/三角上滑音（500→900、760→1200），既没有谐波也没有起音瞬态，
  // 谱重心只有 816Hz（别的武器都在 2.2k 以上）、2kHz 以上只占 7%，听起来软绵绵的，跟"攻击"不搭。
  // 现在四层：极短的高频噪声当裂响（尖）+ 锯齿波快速下滑 1600→170（谐波多，往下扫就是凶）
  // + 一层失谐方波制造拍频（刺）+ 带通噪声的余韵。谱重心 2968Hz、2kHz 以上 55%、峰值因数 21，电平和弓箭齐平。
  staff: (t) => {
    noise(t, 0.03, 'highpass', 4200, 7000, 0.12, 1.4);        // 裂响
    tone(t, 0.15, 'sawtooth', 1600, 170, 0.1);                // 主体：往下扫的锯齿波
    tone(t, 0.12, 'square', 2350, 260, 0.04);                 // 上方失谐方波，拍频更刺
    noise(t + 0.02, 0.16, 'bandpass', 3000, 800, 0.08, 2.6);  // 余韵：往下扫的"滋滋"
  },
  hammer: (t) => { tone(t, 0.22, 'sine', 120, 38, 0.6); noise(t, 0.14, 'lowpass', 1500, 150, 0.4, 0.8); },
};
let sfxOn = false;
/** 全局只装一次：每次 PLAYER_ATTACK 出一声（大锤在砸地那一刻才发事件，前摇不出声） */
export function installSfx() {
  if (sfxOn) return;
  sfxOn = true;
  bus.on(EV.PLAYER_ATTACK, (e) => {
    if (audioState.muted) return;
    const a = audio(); if (!a) return;
    try { (SFX[e.weapon] || SFX.sword)(a.currentTime, e.kind); } catch (err) { /* 音效失败不影响游戏 */ }
  });
}
