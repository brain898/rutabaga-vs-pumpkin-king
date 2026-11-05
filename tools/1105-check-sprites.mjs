// 角色原图验收（第二期美术，11/05）：去底后的图在进 build-assets 之前先过一遍。
// 检查：四角 alpha=0；四宫格（文件名以 _sheet.png 结尾）每格恰好 1 个主体、主体不跨格、四帧脚底在同一条基线上。
// 主体 = alpha>16 的 8 连通区域里面积不小于 MAJOR_FRAC × 格子面积的块（和 build-assets 找角色的阈值一致）；更小的算碎屑，只报数量。
//
// 用法：node tools/1105-check-sprites.mjs <png...>   有一项不合格时退出码为 1
import path from 'node:path';
import sharp from 'sharp';

const ALPHA = 16, MAJOR_FRAC = 0.004, BASE_TOL = 0.03;
let failed = 0;

for (const file of process.argv.slice(2)) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const a = (x, y) => data[(y * W + x) * 4 + 3];
  const corners = [a(0, 0), a(W - 1, 0), a(0, H - 1), a(W - 1, H - 1)];
  const sheet = /_sheet2?\.png$/i.test(file);
  const [cols, rows] = sheet ? (W >= H * 1.3 ? [4, 2] : [2, 2]) : [1, 1];
  const cw = W / cols, ch = H / rows;

  // 连通区域
  const label = new Int32Array(W * H).fill(-1);
  const comps = [];
  for (let p = 0; p < W * H; p++) {
    if (label[p] >= 0 || data[p * 4 + 3] <= ALPHA) continue;
    const c = { area: 0, x0: W, y0: H, x1: 0, y1: 0 }, id = comps.length;
    const stack = [p]; label[p] = id;
    while (stack.length) {
      const s = stack.pop(), x = s % W, y = (s - x) / W;
      c.area++; if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (label[q] < 0 && data[q * 4 + 3] > ALPHA) { label[q] = id; stack.push(q); }
      }
    }
    comps.push(c);
  }
  const major = comps.filter((c) => c.area >= MAJOR_FRAC * cw * ch);
  const problems = [];
  if (corners.some((v) => v !== 0)) problems.push(`四角 alpha 不为 0：${corners}`);

  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = c * cw, y0 = r * ch, x1 = x0 + cw, y1 = y0 + ch;
    const inCell = major.filter((m) => (m.x0 + m.x1) / 2 >= x0 && (m.x0 + m.x1) / 2 < x1 && (m.y0 + m.y1) / 2 >= y0 && (m.y0 + m.y1) / 2 < y1);
    // 主体 = 格子里最大的块；同一格里其它够大的块（漂浮的火苗、掉落的叶子）也算进这一帧，但要报出来
    const crosses = inCell.filter((m) => m.x0 < x0 || m.x1 >= x1 || m.y0 < y0 || m.y1 >= y1);
    const bottom = inCell.length ? Math.max(...inCell.map((m) => m.y1)) - y0 : null;
    cells.push({ n: inCell.length, bottom, cross: crosses.length });
    if (sheet) {
      if (inCell.length !== 1) problems.push(`格 ${cells.length}：主体块数 ${inCell.length}`);
      if (crosses.length) problems.push(`格 ${cells.length}：主体跨出格子`);
    }
  }
  let baseline = null;
  if (sheet) {
    const b = cells.map((c) => c.bottom).filter((v) => v != null);
    baseline = { bottoms: b, spread: Math.max(...b) - Math.min(...b), tol: Math.round(ch * BASE_TOL) };
    if (baseline.spread > baseline.tol) problems.push(`脚底基线相差 ${baseline.spread}px（允许 ${baseline.tol}）`);
  } else if (major.length !== 1) problems.push(`主体块数 ${major.length}`);

  const specks = comps.length - major.length;
  console.log(`${problems.length ? '不合格' : '合格  '} ${path.basename(file)}  ${W}x${H}  四角alpha=${corners.join('/')}  ` +
    (sheet ? `每格主体=${cells.map((c) => c.n).join('/')}  脚底y=${baseline.bottoms.join('/')}（差 ${baseline.spread}px）` :
      `主体=${major.length}  包围盒=${major.map((m) => `${m.x0},${m.y0}-${m.x1},${m.y1}`).join(' ')}`) +
    `  碎屑=${specks}`);
  for (const p of problems) console.log(`         - ${p}`);
  if (problems.length) failed++;
}
process.exit(failed ? 1 : 0);
