// UI 公共样式和小工具。负责人：子 agent E。
import { RENDER_SCALE } from '../core/screen.js';
import { touchHitArea } from './touch.js';

export const FONT = 'Trebuchet MS, Verdana, sans-serif';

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

/** 一个可点击的按钮（木框 + 文字），返回容器。onClick 在点击时调用 */
export function button(scene, x, y, label, onClick, w = 220, h = 52) {
  const bg = scene.add.rectangle(0, 0, w, h, 0x6b3f22).setStrokeStyle(4, 0x1a1020);
  const t = text(scene, 0, 0, label, 22);
  const c = scene.add.container(x, y, [bg, t]).setSize(w, h).setInteractive({ useHandCursor: true });
  touchHitArea(c);
  c.on('pointerover', () => bg.setFillStyle(0x8a5530));
  c.on('pointerout', () => bg.setFillStyle(0x6b3f22));
  c.on('pointerdown', () => { if (c.enabled !== false) onClick(); });
  c.setEnabled = (v) => { c.enabled = v; c.setAlpha(v ? 1 : 0.45); return c; };
  c.label = t;
  return c;
}
