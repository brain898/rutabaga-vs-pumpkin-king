// 检查一条走路动画横条：每帧角色的脚底（不透明像素最下沿）、水平中心、高度，以及和站立单图是否一致。
// 用法：node tools/check-anim.mjs hero_walk
// 判定：所有帧脚底高度相差 ≤ 2 像素，站立图脚底和走路帧一致，站立图高度和走路帧平均高度相差 ≤ 3%。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const key = process.argv[2] || 'hero_walk';
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/manifest.json'), 'utf8'));
const anim = manifest.anims[key];
if (!anim) { console.log(`清单里没有动画 ${key}`); process.exit(1); }

async function measure(file, x0, w) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let top = Infinity, bottom = -1, left = Infinity, right = -1;
  for (let y = 0; y < info.height; y++) for (let x = x0; x < x0 + w; x++) {
    if (data[(y * info.width + x) * 4 + 3] > 16) {
      top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x - x0); right = Math.max(right, x - x0);
    }
  }
  return { bottom, height: bottom - top + 1, centerX: (left + right) / 2 };
}

const strip = path.join(ROOT, 'public', anim.url);
const frames = [];
for (let i = 0; i < anim.frames; i++) frames.push(await measure(strip, i * anim.frameWidth, anim.frameWidth));
const idle = await measure(path.join(ROOT, 'public', manifest.images[anim.base].url), 0, anim.frameWidth);
frames.forEach((f, i) => console.log(`帧 ${i + 1}：脚底 y=${f.bottom}  高 ${f.height}  中心 x=${f.centerX.toFixed(1)}`));
console.log(`站立：脚底 y=${idle.bottom}  高 ${idle.height}  中心 x=${idle.centerX.toFixed(1)}`);
const bottoms = frames.map((f) => f.bottom);
const meanH = frames.reduce((s, f) => s + f.height, 0) / frames.length;
const okFeet = Math.max(...bottoms) - Math.min(...bottoms) <= 2;
const okIdleFeet = Math.abs(idle.bottom - bottoms[0]) <= 2;
const okIdleSize = Math.abs(idle.height - meanH) / meanH <= 0.03;
console.log(`${okFeet ? 'OK  ' : 'FAIL'} ${frames.length} 帧脚底对齐（相差 ${Math.max(...bottoms) - Math.min(...bottoms)} 像素）`);
console.log(`${okIdleFeet ? 'OK  ' : 'FAIL'} 站立图脚底和走路帧对齐`);
console.log(`${okIdleSize ? 'OK  ' : 'FAIL'} 站立图高度 ${idle.height} ≈ 走路帧平均高度 ${meanH.toFixed(1)}`);
process.exit(okFeet && okIdleFeet && okIdleSize ? 0 : 1);
