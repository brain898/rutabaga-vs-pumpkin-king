import { sfx } from '../core/sfx.js';
// UI 公共样式和小工具。负责人：子 agent E。
import { RENDER_SCALE } from '../core/screen.js';
import { touchHitArea } from './touch.js';
import { buttonTexture, kitImage } from './kit.js';

// 中文字形 Trebuchet 没有，浏览器逐字回退到后面的中文字体
export const FONT = 'Trebuchet MS, Verdana, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';

export const COLORS = {
  text: '#f3e9dc',
  dim: '#bfae98',
  orange: '#ff9a2e',
  red: '#e8586a',
  gold: '#ffd36b',
  ink: '#1a1020',
  panel: 0x1d140f,
};

/** 带描边的文字 */
export function text(scene, x, y, str, size = 20, color = COLORS.text, o = {}) {
  return scene.add.text(x, y, str, {
    fontFamily: FONT, fontSize: size + 'px', color, stroke: COLORS.ink, strokeThickness: Math.max(3, size / 6),
    fontStyle: o.bold === false ? 'normal' : 'bold', align: o.align || 'center',
    wordWrap: o.wrap ? { width: o.wrap } : undefined,
    resolution: RENDER_SCALE,
  }).setOrigin(o.ox ?? 0.5, o.oy ?? 0.5);
}

/**
 * 一个可点击的按钮（木板 + 文字），返回容器。onClick 在点击时调用。
 * 11/05 美术精修：底图从纯色矩形换成 ui/kit.js 画的木板（黄铜包边、木纹、铆钉），悬停换亮一档并微微放大，按下压一下。
 */
export function button(scene, x, y, label, onClick, w = 220, h = 52) {
  const keys = { normal: buttonTexture(scene, w, h, 'normal'), hover: buttonTexture(scene, w, h, 'hover') };
  const bg = kitImage(scene, 0, 0, keys.normal);
  const t = text(scene, 0, -1, label, Math.min(22, Math.round(h * 0.44)), '#fff3dc');
  const c = scene.add.container(x, y, [bg, t]).setSize(w, h).setInteractive({ useHandCursor: true });
  touchHitArea(c);
  const to = (s, ms = 120) => scene.tweens.add({ targets: c, scale: s, duration: ms, ease: 'Quad.Out' });
  c.on('pointerover', () => { if (c.enabled === false) return; bg.setTexture(keys.hover); t.setColor('#ffffff'); to(1.04); });
  c.on('pointerout', () => { bg.setTexture(keys.normal); t.setColor('#fff3dc'); to(1); });
  c.on('pointerdown', () => {
    if (c.enabled === false) return;
    sfx.click();
    scene.tweens.add({ targets: c, scale: { from: 0.95, to: c.scale > 1 ? 1.04 : 1 }, duration: 160, ease: 'Back.Out' });
    onClick();
  });
  c.setEnabled = (v) => { c.enabled = v; c.setAlpha(v ? 1 : 0.45); return c; };
  c.label = t;
  return c;
}
