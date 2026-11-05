// 去底脚本（第二期美术，11/05）：出图接口不支持透明背景，提示词统一要求纯绿底 #00FF00，这里把底色抠成真透明。
// 只从画布边缘做连通填充，不按颜色全图替换（角色身上有蓝绿叶子，全图替换会被一起抠掉）。
// 被身体围住的小块底色（手臂和身体之间的空隙）连不到边缘，第二步只抠「几乎就是纯底色」的封闭块，容差更严。
// 最后把贴着透明区的几圈像素去溢色（despill），去掉描边外侧的绿边。
//
// 用法：node tools/1105-chroma-key.mjs <输入.png> <输出.png> [--tol 60] [--inner-tol 36] [--key auto|#00ff00] [--align-feet]
//   --key auto（默认）：取画布四条边的中位色当底色，绿底和灰底样图都能处理
//   --align-feet：只用于 2×2 四宫格。模型常把上下两排画在不同高度，这里把每格内容整体往下平移，
//     让四帧的脚底（alpha>16 包围盒下沿）落到最低那一帧的高度。只挪位置，不改角色像素
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const args = process.argv.slice(2);
const [input, output] = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const TOL = +opt('tol', 60), INNER_TOL = +opt('inner-tol', 36), KEY = opt('key', 'auto');
const DESPILL_BAND = 3, INNER_MIN_AREA = 24;
if (!input || !output) { console.error('用法：node tools/1105-chroma-key.mjs <输入.png> <输出.png> [--tol 60]'); process.exit(1); }

const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height, N = W * H;

// 底色：四条边像素的逐通道中位数
function borderKey() {
  const ch = [[], [], []];
  const push = (x, y) => { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) ch[c].push(data[i + c]); };
  for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
  for (let y = 1; y < H - 1; y++) { push(0, y); push(W - 1, y); }
  return ch.map((a) => a.sort((p, q) => p - q)[a.length >> 1]);
}
const key = KEY === 'auto' ? borderKey() : [1, 3, 5].map((k) => parseInt(KEY.replace('#', '').slice(k - 1, k + 1), 16));
const dist = (p) => { const i = p * 4; return Math.hypot(data[i] - key[0], data[i + 1] - key[1], data[i + 2] - key[2]); };
const isGreenKey = key[1] > 150 && key[1] - Math.max(key[0], key[2]) > 80;

// 1. 从边缘连通填充
const bg = new Uint8Array(N);
const stack = [];
const seed = (p) => { if (!bg[p] && dist(p) <= TOL) { bg[p] = 1; stack.push(p); } };
for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
const flood = (mark, test) => {
  while (stack.length) {
    const p = stack.pop(), x = p % W, y = (p - x) / W;
    for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
      if (q >= 0 && !mark[q] && test(q)) { mark[q] = 1; stack.push(q); }
    }
  }
};
flood(bg, (q) => dist(q) <= TOL);
let edgeCount = bg.reduce((s, v) => s + v, 0);

// 2. 封闭的小块底色：严格容差，面积够大才抠（防止误伤角色身上偶然接近底色的几个像素）
const seen = new Uint8Array(N);
let innerBlobs = 0, innerPx = 0;
for (let p = 0; p < N; p++) {
  if (bg[p] || seen[p] || dist(p) > INNER_TOL) continue;
  const blob = [p]; seen[p] = 1; stack.push(p);
  while (stack.length) {
    const s = stack.pop(), x = s % W, y = (s - x) / W;
    for (const q of [x > 0 ? s - 1 : -1, x < W - 1 ? s + 1 : -1, y > 0 ? s - W : -1, y < H - 1 ? s + W : -1]) {
      if (q >= 0 && !seen[q] && !bg[q] && dist(q) <= INNER_TOL) { seen[q] = 1; stack.push(q); blob.push(q); }
    }
  }
  if (blob.length >= INNER_MIN_AREA) { for (const q of blob) bg[q] = 1; innerBlobs++; innerPx += blob.length; }
}

// 3. 透明 + 去溢色：离透明区 DESPILL_BAND 像素以内的点
const out = Buffer.from(data);
for (let p = 0; p < N; p++) if (bg[p]) { out[p * 4] = out[p * 4 + 1] = out[p * 4 + 2] = 0; out[p * 4 + 3] = 0; }
let band = new Uint8Array(bg);
let despilled = 0;
for (let r = 0; r < DESPILL_BAND; r++) {
  const next = new Uint8Array(band);
  for (let p = 0; p < N; p++) {
    if (band[p]) continue;
    const x = p % W, y = (p - x) / W;
    if ((x > 0 && band[p - 1]) || (x < W - 1 && band[p + 1]) || (y > 0 && band[p - W]) || (y < H - 1 && band[p + W])) next[p] = 1;
  }
  for (let p = 0; p < N; p++) {
    if (!next[p] || band[p]) continue;
    const i = p * 4, R = out[i], G = out[i + 1], B = out[i + 2];
    if (isGreenKey) {
      const lim = Math.max(R, B);
      if (G > lim) { out[i + 1] = lim; despilled++; }
      // 第一圈：和底色很接近的半透明抗锯齿点，按接近程度降低不透明度
      if (r === 0) { const d = dist(p); if (d < TOL * 2) out[i + 3] = Math.round(255 * Math.min(1, (d - TOL) / TOL)); }
    } else if (r === 0) {
      const d = dist(p);
      if (d < TOL * 2) { out[i + 3] = Math.round(255 * Math.min(1, (d - TOL) / TOL)); despilled++; }
    }
  }
  band = next;
}

// 4. 四宫格脚底对齐：每格整体下移到同一条基线
let shifts = null;
if (args.includes('--align-feet')) {
  const cw = W / 2, ch = H / 2, cells = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
    let bottom = -1;
    for (let y = r * ch; y < (r + 1) * ch; y++) for (let x = c * cw; x < (c + 1) * cw; x++) if (out[(y * W + x) * 4 + 3] > 16) bottom = y - r * ch;
    cells.push({ r, c, bottom });
  }
  const target = Math.max(...cells.map((k) => k.bottom));
  shifts = cells.map((k) => (k.bottom < 0 ? 0 : target - k.bottom));
  const src = Buffer.from(out);
  cells.forEach((k, i) => {
    const d = shifts[i];
    if (!d) return;
    for (let y = (k.r + 1) * ch - 1; y >= k.r * ch; y--) for (let x = k.c * cw; x < (k.c + 1) * cw; x++) {
      const to = (y * W + x) * 4, sy = y - d;
      if (sy >= k.r * ch) src.copy(out, to, (sy * W + x) * 4, (sy * W + x) * 4 + 4);
      else out.fill(0, to, to + 4);
    }
  });
}

fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png().toFile(output);
const corners = [0, W - 1, (H - 1) * W, N - 1].map((p) => out[p * 4 + 3]);
console.log(JSON.stringify({
  input: path.basename(input), output: path.basename(output), size: `${W}x${H}`,
  key: `rgb(${key.join(',')})`, edgeFill: edgeCount, innerBlobs, innerPx, despilled, cornersAlpha: corners, ...(shifts && { feetShift: shifts }),
}));
