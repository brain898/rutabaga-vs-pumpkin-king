// 把 public/assets 里的所有图拼成一张总览图，方便人眼检查切图结果。
// 用法：node tools/preview-assets.mjs [输出路径]（默认 tools/test/preview.png，tools/test/ 不进 git）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'public/assets');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'tools/test/preview.png'));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'));
const entries = [
  ...Object.entries(manifest.images).filter(([, v]) => v.kind !== 'ground'),
  ...Object.entries(manifest.anims),
];
const T = 200, COLS = 8, LABEL = 18;
const rows = Math.ceil(entries.length / COLS);
const tiles = [];
for (let i = 0; i < entries.length; i++) {
  const [key, v] = entries[i];
  const w = v.frames ? T * 2 : T;
  const buf = await sharp(path.join(ROOT, 'public', v.url)).resize(w - 8, T - LABEL - 8, { fit: 'inside' }).png().toBuffer();
  const label = Buffer.from(`<svg width="${T}" height="${LABEL}"><text x="4" y="14" font-size="13" font-family="sans-serif" fill="#fff">${key}</text></svg>`);
  tiles.push({ input: buf, left: (i % COLS) * T + 4, top: Math.floor(i / COLS) * T + LABEL + 4 });
  tiles.push({ input: label, left: (i % COLS) * T, top: Math.floor(i / COLS) * T });
}
fs.mkdirSync(path.dirname(out), { recursive: true });
await sharp({ create: { width: T * COLS, height: T * rows, channels: 4, background: '#4f7a4f' } }).composite(tiles).png().toFile(out);
console.log('预览图：' + out);
