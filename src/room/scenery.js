// 场景氛围（美术 v4）：障碍物接地阴影、地面贴花、夜色和灯光。只管画面，不影响碰撞和数值。
// 参数都在 config/room.js 的 OBSTACLE_SHADOW、DECALS、NIGHT。
import Phaser from 'phaser';
import { CONFIG, GAME_W, GAME_H, cells } from '../config/index.js';
import { run } from '../core/run-state.js';
import { tex, imageInfo, hasImage } from '../core/assets.js';
import { DEPTH } from '../core/actor-view.js';

/** 夜色层的深度：盖住地面、障碍物、角色，压在 HUD、伤害数字、门牌下面 */
const NIGHT_DEPTH = DEPTH.hud - 200;

/** 柔边光晕：径向渐变贴图（只生成一次）+ 叠加混合 */
export function softGlow(scene, x, y, size, color, alpha) {
  if (!scene.textures.exists('room_glow')) {
    const c = scene.textures.createCanvas('room_glow', 128, 128), g = c.context.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.context.fillStyle = g; c.context.fillRect(0, 0, 128, 128); c.refresh();
  }
  return scene.add.image(x, y, 'room_glow').setDisplaySize(size, size).setTint(color).setAlpha(alpha).setBlendMode(Phaser.BlendModes.ADD);
}

/**
 * 接地阴影：碰撞框底下一个半透明深色椭圆。x、y 是脚底中心，bw、bh 碰撞框宽高（像素）。
 * 竖墙这种碰撞框很高的，阴影跟着拉长。
 */
export function groundShadow(scene, x, y, bw, bh) {
  const S = CONFIG.obstacleShadow;
  const h = Math.max(cells(S.h), bh * 0.85);
  return scene.add.ellipse(x + cells(0.06), y - bh * 0.45, bw * S.w, h, 0x120818, S.alpha).setDepth(DEPTH.shadow);
}

/**
 * 地面贴花：在空地上随机撒几个，避开障碍物、门口、入口和宝箱房 / 老虎机房的中间。
 * @param {{x:number,y:number,w:number,h:number}[]} blockers 碰撞矩形（中心坐标，像素）
 * @param {{x:number,y:number}[]} keepOut 门和入口的位置（像素）
 */
export function scatterDecals(scene, bounds, blockers, keepOut, info) {
  const D = CONFIG.decals;
  if (D.skipGrounds?.includes(info.ground) && hasImage(scene, info.ground)) return [];
  const keys = D.keys.filter((k) => hasImage(scene, k));
  if (!keys.length) return [];
  const n = Phaser.Math.Between(D.count[0], D.count[1]);
  const placed = [], gap = cells(D.gap), ko = cells(D.keepOut);
  const special = info.type === 'treasure' || info.type === 'slots';
  const center = { x: cells(7.5), y: cells(5.3) };
  let bag = [];
  for (let tries = 0; placed.length < n && tries < n * 30; tries++) {
    const x = Phaser.Math.Between(bounds.left + 40, bounds.right - 40);
    const y = Phaser.Math.Between(bounds.top + 50, bounds.bottom - 24);
    if (blockers.some((o) => Math.abs(x - o.x) < o.w / 2 + gap * 0.6 && Math.abs(y - o.y) < o.h / 2 + gap * 0.6)) continue;
    if (keepOut.some((p) => Math.hypot(x - p.x, y - p.y) < ko)) continue;
    if (placed.some((p) => Math.hypot(x - p.x, y - p.y) < gap)) continue;
    if (special && Math.hypot(x - center.x, y - center.y) < cells(2.6)) continue;
    // 不重样：一袋子 key 抽完再洗
    if (!bag.length) bag = Phaser.Utils.Array.Shuffle([...keys]);
    const key = bag.pop();
    const w = cells(Phaser.Math.FloatBetween(D.size[0], D.size[1]));
    const img = scene.add.image(x, y, tex(scene, key)).setDepth(DEPTH.ground + 2).setAlpha(D.alpha)
      .setScale(w / (imageInfo(key)?.w || 224)).setFlipX(Math.random() < 0.5);
    placed.push({ x, y, img });
  }
  return placed;
}

/**
 * 夜色和灯光。lights：固定光源 [{ x, y, r, color?, alpha? }]（像素），比如栅栏上的灯、灯柱、南瓜堆里的南瓜灯。
 * 返回 { update(dt), addLight(...) }，每帧由房间 update 调用（主角的烛光跟着走，夜色随午夜时钟变深）。
 */
export function setupNight(scene, info, lights) {
  const N = CONFIG.night;
  if (!N?.enabled) return { update() {}, addLight() {} };

  // 夜色和暗角合成一层（省一次全屏填充）：中间白、四角渐暗的灰度图，乘法混合，再用 tint 染成夜色。
  // 画面 = 场景 × 夜色 × 暗角。暗角强度按配置烘进贴图，改了 vignette 要刷新页面
  const vkey = `night_shade_${N.vignette}`;
  if (!scene.textures.exists(vkey)) {
    const S = 256, c = scene.textures.createCanvas(vkey, S, S), g = c.context.createRadialGradient(S / 2, S / 2, S * 0.3, S / 2, S / 2, S * 0.74);
    const edge = Math.round(255 * (1 - N.vignette)), mid = Math.round(255 * (1 - N.vignette * 0.35));
    g.addColorStop(0, 'rgb(255,255,255)'); g.addColorStop(0.55, `rgb(${mid},${mid},${mid})`); g.addColorStop(1, `rgb(${edge},${edge},${edge})`);
    c.context.fillStyle = g; c.context.fillRect(0, 0, S, S); c.refresh();
  }
  // 比画面大一圈，屏幕震动时边缘不露底
  const pad = 60;
  const shade = scene.add.image(GAME_W / 2, GAME_H / 2, vkey).setDisplaySize(GAME_W + pad * 2, GAME_H + pad * 2)
    .setBlendMode(Phaser.BlendModes.MULTIPLY).setDepth(NIGHT_DEPTH);

  const addLight = (x, y, r, color = N.lamp.color, alpha = N.lamp.alpha) => {
    const g = softGlow(scene, x, y, r * 2, color, alpha).setDepth(NIGHT_DEPTH + 1);
    scene.tweens.add({
      targets: g, alpha: alpha * 0.7, scale: g.scaleX * 0.93, duration: 600 + Math.random() * 700,
      yoyo: true, repeat: -1, ease: 'Sine.InOut', delay: Math.random() * 800,
    });
    return g;
  };
  for (const l of lights) addLight(l.x, l.y, l.r, l.color, l.alpha);

  const P = N.player;
  const pl = softGlow(scene, 0, 0, cells(P.radius) * 2, P.color, P.alpha).setDepth(NIGHT_DEPTH + 1).setVisible(false);
  const plBase = pl.scaleX;
  let t = 0;

  const C = Phaser.Display.Color;
  const mix = (a, b, k) => { const c = C.Interpolate.ColorWithColor(C.ValueToColor(a), C.ValueToColor(b), 100, Math.round(k * 100)); return C.GetColor(c.r, c.g, c.b); };
  function shadeColor() {
    if (info.boss) return N.boss;
    if (run.clock.midnight) return N.midnight;
    const base = N.tint[info.level] ?? N.tint[1];
    const k = info.fight ? Math.min(1, run.clock.t / Math.max(1, run.clock.limit)) : 0;
    return mix(base, N.late, k);
  }
  shade.setTint(shadeColor());

  return {
    addLight,
    update(dt) {
      t += dt;
      shade.setTint(shadeColor());
      const p = scene.ctx.player;
      if (!p || p.dead) { pl.setVisible(false); return; }
      // 血越少烛光越小、闪得越厉害
      const hp = Math.max(0, Math.min(1, run.hp / Math.max(1, run.maxHp())));
      const flick = 1 + Math.sin(t * 9) * 0.03 * (2 - hp) + Math.sin(t * 23) * 0.02 * (2 - hp);
      pl.setVisible(true).setPosition(p.x, p.y - cells(0.55)).setScale(plBase * (P.minScale + (1 - P.minScale) * hp) * flick);
    },
  };
}
