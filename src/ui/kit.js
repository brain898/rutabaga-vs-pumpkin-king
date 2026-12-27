// UI 零件贴图（11/05 美术精修）：木质按钮、带框面板、小卡片。原来这些都是纯色矩形加黑边，和手绘的场景、卡牌放在一起很像占位图。
// 全部用 canvas 在运行时画出来，按「种类 + 尺寸 + 状态」缓存成贴图；按 RENDER_SCALE 倍像素画，显示时缩回逻辑尺寸，2 倍渲染下边缘和木纹也清楚。
// 配色跟着场景走：深棕木、黄铜包边、暖色高光、墨色描边（和角色的粗黑描边一致）。
import { RENDER_SCALE } from '../core/screen.js';

const S = RENDER_SCALE;
/** 贴图四周留给投影的边（逻辑像素） */
export const UI_PAD = 8;

const INK = '#1a1020';
const WOOD = {
  normal: ['#94603a', '#6a3d20', '#4e2a14'],
  hover: ['#b07444', '#7f4a26', '#5c3218'],
  dark: ['#5a3a24', '#3e2616', '#2a180c'],
};
const BRASS = ['#f2cf7e', '#c9913f', '#7a4f1f'];

/** 固定种子的随机数：同一张贴图每次画出来一样 */
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function vgrad(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

/** 木纹：在当前裁切区域里画几道起伏的深色纹和浅色纹，偶尔一个木节 */
function grain(ctx, x, y, w, h, rand, strength = 1) {
  const lines = Math.max(3, Math.round(h / (5 * S)));
  for (let i = 0; i < lines; i++) {
    const gy = y + (h * (i + 0.5 + (rand() - 0.5) * 0.6)) / lines;
    const amp = (0.6 + rand() * 1.6) * S, freq = (0.008 + rand() * 0.02) / S, ph = rand() * 6.28;
    ctx.beginPath();
    for (let gx = x; gx <= x + w; gx += 3 * S) ctx.lineTo(gx, gy + Math.sin(gx * freq + ph) * amp);
    const dark = rand() < 0.7;
    ctx.strokeStyle = dark ? `rgba(36,16,6,${(0.16 + rand() * 0.16) * strength})` : `rgba(255,214,160,${(0.05 + rand() * 0.06) * strength})`;
    ctx.lineWidth = (0.8 + rand() * 1.2) * S;
    ctx.stroke();
  }
  if (w > 120 * S && rand() < 0.8) {
    const kx = x + w * (0.2 + rand() * 0.6), ky = y + h * (0.3 + rand() * 0.4);
    ctx.beginPath();
    ctx.ellipse(kx, ky, (4 + rand() * 3) * S, (1.6 + rand()) * S, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(36,16,6,${0.3 * strength})`;
    ctx.lineWidth = 1.2 * S;
    ctx.stroke();
  }
}

/** 黄铜铆钉 */
function stud(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y + 0.6 * S, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#fff1c2');
  g.addColorStop(0.45, BRASS[1]);
  g.addColorStop(1, BRASS[2]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 0.8 * S;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function makeCanvas(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return key;
  const tex = scene.textures.createCanvas(key, Math.ceil((w + UI_PAD * 2) * S), Math.ceil((h + UI_PAD * 2) * S));
  const ctx = tex.getContext();
  draw(ctx, UI_PAD * S, UI_PAD * S, w * S, h * S);
  tex.refresh();
  return key;
}

/** 木板按钮：投影、墨色描边、黄铜包边、带木纹的木板、顶部高光、四角铆钉。state：normal / hover */
export function buttonTexture(scene, w, h, state = 'normal') {
  return makeCanvas(scene, `ui_btn_${w}x${h}_${state}`, w, h, (ctx, x, y, W, H) => {
    const r = Math.min(12, h * 0.26) * S, pal = WOOD[state] || WOOD.normal;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 6 * S;
    ctx.shadowOffsetY = 3 * S;
    rrect(ctx, x, y, W, H, r);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.restore();
    // 黄铜包边
    const b = 2.5 * S;
    rrect(ctx, x + b, y + b, W - 2 * b, H - 2 * b, r - b);
    ctx.fillStyle = vgrad(ctx, y, y + H, BRASS);
    ctx.fill();
    // 木板
    const k = 5 * S, ix = x + k, iy = y + k, iw = W - 2 * k, ih = H - 2 * k;
    rrect(ctx, ix - 1 * S, iy - 1 * S, iw + 2 * S, ih + 2 * S, r - k + 1 * S);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.save();
    rrect(ctx, ix, iy, iw, ih, r - k);
    ctx.clip();
    ctx.fillStyle = vgrad(ctx, iy, iy + ih, pal);
    ctx.fillRect(ix, iy, iw, ih);
    grain(ctx, ix, iy, iw, ih, rng(w * 31 + h * 7));
    // 顶部一条暖色高光、底部压暗，木板有一点鼓起来的厚度
    ctx.fillStyle = vgrad(ctx, iy, iy + ih * 0.5, ['rgba(255,226,170,0.32)', 'rgba(255,226,170,0)']);
    ctx.fillRect(ix, iy, iw, ih * 0.5);
    ctx.fillStyle = vgrad(ctx, iy + ih * 0.7, iy + ih, ['rgba(20,8,2,0)', 'rgba(20,8,2,0.35)']);
    ctx.fillRect(ix, iy + ih * 0.7, iw, ih * 0.3);
    ctx.fillStyle = 'rgba(255,236,196,0.45)';
    ctx.fillRect(ix + r * 0.6, iy + 1 * S, iw - r * 1.2, 1.2 * S);
    ctx.restore();
    if (w >= 140) {
      const sr = 2.6 * S, sx = 11 * S, sy = Math.min(10 * S, H * 0.28);
      for (const [cx, cy] of [[x + sx, y + sy], [x + W - sx, y + sy], [x + sx, y + H - sy], [x + W - sx, y + H - sy]]) stud(ctx, cx, cy, sr);
    }
  });
}

/**
 * 面板：木框（带木纹和斜面）+ 深色内凹底板（中间略亮）+ 金色细线 + 四角黄铜包角。
 * o.frame 木框宽（逻辑像素，默认 12），o.rim 内圈细线颜色，o.dark 用深色木框
 */
export function panelTexture(scene, w, h, o = {}) {
  const fw = o.frame ?? 12, rim = o.rim || 'rgba(242,207,126,0.55)';
  return makeCanvas(scene, `ui_panel_${w}x${h}_${fw}_${rim}_${o.dark ? 1 : 0}`, w, h, (ctx, x, y, W, H) => {
    const r = Math.min(16, fw + 6) * S, F = fw * S;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 10 * S;
    ctx.shadowOffsetY = 4 * S;
    rrect(ctx, x, y, W, H, r);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.restore();
    // 木框
    const b = 2 * S;
    ctx.save();
    rrect(ctx, x + b, y + b, W - 2 * b, H - 2 * b, r - b);
    ctx.clip();
    ctx.fillStyle = vgrad(ctx, y, y + H, o.dark ? WOOD.dark : WOOD.normal);
    ctx.fillRect(x, y, W, H);
    grain(ctx, x, y, W, H, rng(w * 13 + h * 17 + fw), 0.9);
    // 外沿亮、内沿暗的斜面
    ctx.lineWidth = 1.5 * S;
    ctx.strokeStyle = 'rgba(255,226,170,0.35)';
    rrect(ctx, x + b + 1 * S, y + b + 1 * S, W - 2 * b - 2 * S, H - 2 * b - 2 * S, r - b - 1 * S);
    ctx.stroke();
    ctx.restore();
    // 内凹底板
    const ix = x + F, iy = y + F, iw = W - 2 * F, ih = H - 2 * F, ir = Math.max(4 * S, r - F);
    rrect(ctx, ix - 2 * S, iy - 2 * S, iw + 4 * S, ih + 4 * S, ir + 2 * S);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.save();
    rrect(ctx, ix, iy, iw, ih, ir);
    ctx.clip();
    const g = ctx.createRadialGradient(ix + iw / 2, iy + ih * 0.42, 0, ix + iw / 2, iy + ih * 0.42, Math.max(iw, ih) * 0.75);
    g.addColorStop(0, '#2f1f15');
    g.addColorStop(0.6, '#1e140d');
    g.addColorStop(1, '#120b07');
    ctx.fillStyle = g;
    ctx.fillRect(ix, iy, iw, ih);
    // 一点颗粒，避免大面积纯色
    const rand = rng(w * 7 + h * 3);
    for (let i = 0; i < (iw * ih) / (220 * S * S); i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(255,220,170,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(ix + rand() * iw, iy + rand() * ih, 1.5 * S, 1.5 * S);
    }
    // 上沿内阴影
    ctx.fillStyle = vgrad(ctx, iy, iy + 14 * S, ['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']);
    ctx.fillRect(ix, iy, iw, 14 * S);
    ctx.restore();
    // 金色细线
    ctx.lineWidth = 1.2 * S;
    ctx.strokeStyle = rim;
    rrect(ctx, ix + 5 * S, iy + 5 * S, iw - 10 * S, ih - 10 * S, Math.max(2 * S, ir - 4 * S));
    ctx.stroke();
    // 四角黄铜包角
    if (fw >= 8) {
      const L = Math.min(26, w * 0.12, h * 0.12) * S, t = Math.max(3, fw * 0.42) * S, c = (fw * 0.5) * S;
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const cx = sx > 0 ? x + c : x + W - c, cy = sy > 0 ? y + c : y + H - c;
        ctx.beginPath();
        ctx.moveTo(cx - sx * t / 2, cy - sy * t / 2);
        ctx.lineTo(cx + sx * L, cy - sy * t / 2);
        ctx.lineTo(cx + sx * L, cy + sy * t / 2);
        ctx.lineTo(cx + sx * t / 2, cy + sy * t / 2);
        ctx.lineTo(cx + sx * t / 2, cy + sy * L);
        ctx.lineTo(cx - sx * t / 2, cy + sy * L);
        ctx.closePath();
        ctx.fillStyle = vgrad(ctx, cy - L, cy + L, BRASS);
        ctx.fill();
        ctx.lineWidth = 1 * S;
        ctx.strokeStyle = INK;
        ctx.stroke();
        stud(ctx, cx, cy, Math.max(2, fw * 0.22) * S);
      }
    }
  });
}

/** 贴图换算成显示对象：居中放在 (x, y)，缩回逻辑尺寸 */
export function kitImage(scene, x, y, key) {
  return scene.add.image(x, y, key).setScale(1 / S);
}

/** 面板显示对象（w、h 是不含投影的逻辑尺寸） */
export function panel(scene, x, y, w, h, o) {
  return kitImage(scene, x, y, panelTexture(scene, w, h, o));
}

/** 横条：凹槽 + 填充（音量滑条、进度条）。返回 Graphics，调用 draw(k, highlight) 重画 */
export function slotBar(scene, x, y, w, h, color = 0xff9a2e) {
  const g = scene.add.graphics();
  const lighten = (c, k) => {
    const r = (c >> 16) & 255, gg = (c >> 8) & 255, b = c & 255;
    return (Math.min(255, r + (255 - r) * k) << 16) | (Math.min(255, gg + (255 - gg) * k) << 8) | Math.min(255, b + (255 - b) * k);
  };
  g.draw = (k, hl) => {
    const R = h / 2;
    g.clear();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(x - 1, y - R + 2, w + 2, h + 2, R + 1);
    g.fillStyle(0x1a1020, 1).fillRoundedRect(x - 2, y - R - 2, w + 4, h + 4, R + 2);
    g.fillStyle(0x0e0806, 1).fillRoundedRect(x, y - R, w, h, R);
    g.fillStyle(0x000000, 0.4).fillRect(x + R, y - R, w - 2 * R, h * 0.35);
    const fw = Math.max(0, w * k);
    if (fw > 1) {
      g.fillStyle(color, 1).fillRoundedRect(x, y - R, Math.max(h, fw), h, R);
      g.fillStyle(lighten(color, 0.45), 0.85).fillRoundedRect(x + 2, y - R + 1.5, Math.max(h - 4, fw - 4), h * 0.32, R * 0.5);
    }
    g.lineStyle(hl ? 2 : 1.5, hl ? 0xffd36b : 0x7a4f1f, 1).strokeRoundedRect(x - 2, y - R - 2, w + 4, h + 4, R + 2);
    return g;
  };
  return g;
}

/** 黄铜圆钮（滑条的把手） */
export function knobTexture(scene, d) {
  return makeCanvas(scene, `ui_knob_${d}`, d, d, (ctx, x, y, W) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4 * S;
    ctx.shadowOffsetY = 2 * S;
    ctx.beginPath();
    ctx.arc(x + W / 2, y + W / 2, W / 2, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.restore();
    stud(ctx, x + W / 2, y + W / 2, W / 2 - 1.5 * S);
  });
}
