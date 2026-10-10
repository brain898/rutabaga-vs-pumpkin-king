// 生成一张测试用的走路四宫格，用来验证动画管线（切帧、去白底、脚底对齐、缩放）。
// 用 hero.png 合成：四格故意错位、大小不一，背景是纯白（不透明），模拟 AI 出图的常见问题。
// 输出到 tools/test/anim-in/hero_walk_sheet.png（tools/test/ 不进 git，不会混进 03-素材/ 和 public/assets/）。
//
// 验证流程（见接口约定「动画」一节）：
//   node tools/make-test-sheet.mjs
//   npm run assets -- --anim-dir tools/test/anim-in
//   node tools/check-anim.mjs hero_walk
//   ……验证完：npm run assets（重跑一遍，public/assets 回到只有真素材）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(ROOT, '../../03-素材/1009-P0素材/hero.png');
const OUT = path.join(ROOT, 'tools/test/anim-in/hero_walk_sheet.png');

const CELL = 512;
// 每格：角色高度（像素）、水平偏移、垂直偏移（像素）、轻微压扁拉伸。格子 512×512
const FRAMES = [
  { h: 380, dx: 0, dy: 0, sx: 1.0 },
  { h: 340, dx: 45, dy: -40, sx: 1.06 },
  { h: 400, dx: -40, dy: 25, sx: 1.0 },
  { h: 360, dx: 20, dy: 40, sx: 0.95 },
];

const trimmed = await sharp(SRC).trim().png().toBuffer();
const meta = await sharp(trimmed).metadata();
const layers = [];
for (let i = 0; i < 4; i++) {
  const f = FRAMES[i];
  const h = f.h, w = Math.round((meta.width / meta.height) * h * f.sx);
  const buf = await sharp(trimmed).resize(w, h, { fit: 'fill' }).png().toBuffer();
  const cx = (i % 2) * CELL, cy = Math.floor(i / 2) * CELL;
  layers.push({ input: buf, left: cx + Math.round((CELL - w) / 2) + f.dx, top: cy + Math.round(CELL * 0.85 - h) + f.dy });
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await sharp({ create: { width: CELL * 2, height: CELL * 2, channels: 3, background: '#ffffff' } })
  .composite(layers).flatten({ background: '#ffffff' }).png().toFile(OUT);
console.log('测试四宫格：' + OUT);
