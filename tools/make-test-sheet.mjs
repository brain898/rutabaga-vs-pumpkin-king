// 生成测试用的走路四宫格，用来验证动画管线（切帧、去白底、脚底对齐、缩放、方向）。
// 用 hero.png 合成：每格故意错位、大小不一，背景是纯白（不透明），模拟 AI 出图的常见问题。
// 输出到 tools/test/anim-in/（tools/test/ 不进 git，不会混进 03-素材/ 和 public/assets/）。
//
//   node tools/make-test-sheet.mjs          只出正面 2×2 四帧 hero_walk_sheet.png
//   node tools/make-test-sheet.mjs --dirs   出三个方向的横版 4×2 八帧：正面、背面（染蓝）、侧面（染红、变窄）
//
// 验证流程：
//   npm run assets -- --anim-dir tools/test/anim-in
//   node tools/check-anim.mjs hero_walk
//   ……验证完：删掉 tools/test/anim-in，再 npm run assets（public/assets 回到只有真素材）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(ROOT, '../../03-素材/1009-P0素材/hero.png');
const OUT_DIR = path.join(ROOT, 'tools/test/anim-in');
const DIRS = process.argv.includes('--dirs');

// 每格：角色高度占格子高度的比例、水平偏移、垂直偏移（占格子的比例）、横向拉伸
const JITTER = [
  { h: 0.74, dx: 0, dy: 0, sx: 1.0 },
  { h: 0.66, dx: 0.09, dy: -0.08, sx: 1.06 },
  { h: 0.78, dx: -0.08, dy: 0.05, sx: 1.0 },
  { h: 0.7, dx: 0.04, dy: 0.08, sx: 0.95 },
];

async function sheet(name, cols, rows, cw, ch, { tint, narrow = 1 } = {}) {
  const trimmed = await sharp(SRC).trim().png().toBuffer();
  const meta = await sharp(trimmed).metadata();
  const layers = [];
  for (let i = 0; i < cols * rows; i++) {
    const f = JITTER[i % 4];
    const h = Math.round(ch * f.h), w = Math.round((meta.width / meta.height) * h * f.sx * narrow);
    let img = sharp(trimmed).resize(w, h, { fit: 'fill' });
    if (tint) img = img.tint(tint);
    const buf = await img.png().toBuffer();
    const cx = (i % cols) * cw, cy = Math.floor(i / cols) * ch;
    layers.push({ input: buf, left: cx + Math.round((cw - w) / 2 + f.dx * cw), top: cy + Math.round(ch * 0.85 - h + f.dy * ch) });
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const out = path.join(OUT_DIR, name);
  await sharp({ create: { width: cw * cols, height: ch * rows, channels: 3, background: '#ffffff' } })
    .composite(layers).flatten({ background: '#ffffff' }).png().toFile(out);
  console.log('测试图：' + out);
}

if (DIRS) {
  await sheet('hero_walk_sheet.png', 4, 2, 384, 512);
  await sheet('hero_walk_up_sheet.png', 4, 2, 384, 512, { tint: { r: 120, g: 160, b: 255 } });
  await sheet('hero_walk_side_sheet.png', 4, 2, 384, 512, { tint: { r: 255, g: 120, b: 120 }, narrow: 0.7 });
} else {
  await sheet('hero_walk_sheet.png', 2, 2, 512, 512);
}
