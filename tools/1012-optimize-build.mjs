// Optimise copied build assets. Original public/ artwork is never modified.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const manifestPath = path.join(root, 'assets/manifest.json');
const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const converted = new Map();
let before = 0, after = 0;
await fs.mkdir(path.join(root, 'assets/optimized'), { recursive: true });
for (const asset of [...Object.values(manifest.images), ...Object.values(manifest.anims)]) {
  if (!/\.(png|jpe?g)$/i.test(asset.url)) continue;
  const sourceUrl = asset.url;
  if (!converted.has(sourceUrl)) {
    const sourcePath = path.resolve(root, sourceUrl);
    if (!sourcePath.startsWith(root + path.sep)) throw new Error(`Asset outside dist: ${sourceUrl}`);
    const source = await fs.readFile(sourcePath);
    // PNG sprites remain lossless, including the alpha layer and transparent RGB.
    const webp = await sharp(source).webp(/\.png$/i.test(sourceUrl)
      ? { lossless: true, exact: true, effort: 4 }
      : { quality: 90, alphaQuality: 100, effort: 4 }).toBuffer();
    before += source.length;
    if (webp.length < source.length) {
      const hash = createHash('sha256').update(webp).digest('hex').slice(0, 12);
      const stem = path.basename(sourceUrl, path.extname(sourceUrl));
      const outputUrl = `assets/optimized/${stem}.${hash}.webp`;
      await fs.writeFile(path.join(root, outputUrl), webp);
      converted.set(sourceUrl, outputUrl);
      // Only remove this build's copied source after its replacement is written.
      await fs.unlink(sourcePath);
      after += webp.length;
    } else {
      converted.set(sourceUrl, sourceUrl);
      after += source.length;
    }
  }
  asset.url = converted.get(sourceUrl);
}
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
// Hashes change whenever image content changes, so long browser caching is safe.
const headersPath = path.join(root, '_headers');
const existing = await fs.readFile(headersPath, 'utf8').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
await fs.writeFile(headersPath, existing + '\n/assets/optimized/*\n  Cache-Control: public, max-age=31536000, immutable\n', 'utf8');
console.log(`[assets] ${converted.size} images: ${(before / 1e6).toFixed(2)} MB -> ${(after / 1e6).toFixed(2)} MB (${Math.round((1 - after / before) * 100)}% smaller)`);
