// 素材处理脚本：把 03-素材 里的原图缩放、切图、对齐后输出到 public/assets/，并生成 manifest.json。
// 原图只读，不改。public/assets/ 整个目录由本脚本生成，每次运行先清空，不要手动往里放文件。
//
// 用法：
//   npm run assets                       处理单图 + 逐帧动画（默认读 03-素材/1010-逐帧动画/）
//   npm run assets -- --no-anim          只处理单图，忽略所有动画（验证回退用）
//   npm run assets -- --anim-dir <目录>  从别的目录读动画四宫格（测试素材用）
//   npm run assets -- --only-sounds      只重新同步音效，不动图片（素材目录不在手边时也能跑）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.resolve(ROOT, '../../03-素材/1009-P0素材');
const DEFAULT_ANIM_DIR = path.resolve(ROOT, '../../03-素材/1010-逐帧动画');
const OUT_DIR = path.join(ROOT, 'public/assets');

const args = process.argv.slice(2);
const NO_ANIM = args.includes('--no-anim');
const ONLY_SOUNDS = args.includes('--only-sounds');
const animDirArg = args.indexOf('--anim-dir');
const ANIM_DIR = animDirArg >= 0 ? path.resolve(process.cwd(), args[animDirArg + 1]) : DEFAULT_ANIM_DIR;
// 动画目录下的覆盖子文件夹：里面的同名四宫格优先于动画目录本身的（美术出了新版又想保留旧版时用）。
// 按顺序，越靠后优先级越高。新增一个版本文件夹就在这里加一行。
// 覆盖目录：后面的优先（同名文件用后面目录里的）。主角4帧-v3 是改版 v3 重出的大幅度 4 帧走路，没出的方向退回主角8帧-v2
// 16 帧版（10/11）：一张 4×4 里画 16 帧，第 1、5、9、13 帧是关键姿势（着地、下蹲、换脚着地、腾空）。
// 主角16帧-测试 是第一张试验图（主角侧面）；之后主角和小怪的 16 帧图都放 16帧/，优先级最高
// 侧面8帧-v5（10/11）：小怪侧面 16 帧图腿几乎不动，重出 4×2 八帧侧面走路，同名覆盖 16帧/
// 主角攻击-v4（10/11）：主角挥砍的拖影帧版（第 2 帧换成拖影姿势），同名覆盖 主角8帧-v2 的攻击图
// 第二期美术（11/05）：伙伴、守门首领的去底定稿放在 1105-改造美术/定稿/，立绘和四宫格在同一个文件夹
const ANIM_OVERRIDE_DIRS = ['主角8帧-v2', '主角攻击-v4', '主角4帧-v3', '主角16帧-测试', '16帧', '侧面8帧-v5', '南瓜王', '../1105-改造美术/定稿'];

// ---------- 素材清单 ----------
// 尺寸按 2 倍渲染（1 格 = 屏幕上 128 物理像素）准备，显示时只缩小不放大。
// 角色：按脚底对齐放进正方形画布。size = 画布边长。
const ACTORS = [
  { key: 'hero', file: 'hero.png', size: 256 },
  { key: 'enemy_vampire', file: 'enemy_vampire.png', size: 256 },
  { key: 'enemy_zombie', file: 'enemy_zombie.png', size: 256 },
  { key: 'enemy_witch', file: 'enemy_witch.png', size: 256 },
  { key: 'enemy_skeleton', file: 'enemy_skeleton.png', size: 256 },
  { key: 'skeleton_pile', file: 'skeleton_pile.png', size: 256 },
  { key: 'boss_phase1', file: 'boss_phase1.png', size: 640 },
  { key: 'boss_phase2', file: 'boss_phase2.png', size: 640 },
  // 第二期美术（11/05）：三位伙伴，立绘用在对话头像、营地和救援笼子，营地里播 _idle
  { key: 'neep', file: '../1105-改造美术/定稿/neep.png', size: 256 },
  { key: 'mangel', file: '../1105-改造美术/定稿/mangel.png', size: 256 },
  { key: 'wick', file: '../1105-改造美术/定稿/wick.png', size: 256 },
  // 第二期批次 2：两位守门首领，有走路、侧面走路和攻击四宫格；首领在游戏里放大 1.8～1.9 倍，所以画布用 384
  { key: 'warden', file: '../1105-改造美术/定稿/warden.png', size: 384 },
  { key: 'hexmother', file: '../1105-改造美术/定稿/hexmother.png', size: 384 },
  // 第二期批次 4：第三关 The Candle Mill 的守门首领和两种小怪
  { key: 'waxmiller', file: '../1105-改造美术/定稿/waxmiller.png', size: 384 },
  { key: 'waxdrip', file: '../1105-改造美术/定稿/waxdrip.png', size: 256 },
  { key: 'candlemoth', file: '../1105-改造美术/定稿/candlemoth.png', size: 256 },
];

// 单个物件：裁掉透明边后，最长边缩到 max。
const ITEMS = [
  { key: 'hero_big', file: 'hero.png', max: 512 },  // 标题画面用的大图（没有 title_bg 时的退路）
  { key: 'title_logo', file: '../1011-启动界面/title_logo.png', max: 1024 },  // 标题 logo（白底，自动去底）
  { key: 'fx_ember', file: '../1011-翻滚火焰/1011-翻滚火焰.png', max: 192 },
  { key: 'gate_closed', file: 'gate_closed.png', max: 384 },
  { key: 'gate_open', file: 'gate_open.png', max: 384 },
  { key: 'proj_bone', file: 'projectile_bone.png', max: 96 },
  { key: 'boss_bomb_armed', file: 'boss_bomb_armed.png', max: 128 },
  { key: 'card_common', file: 'card_common.png', max: 768 },
  { key: 'card_rare', file: 'card_rare.png', max: 768 },
  { key: 'slot_machine', file: 'slot_machine.png', max: 768 },
  { key: 'weapon_sword_plus', file: 'weapon_sword_plus.png', max: 320 },
  { key: 'weapon_bow_plus', file: 'weapon_bow_plus.png', max: 320 },
  { key: 'weapon_axe_plus', file: 'weapon_axe_plus.png', max: 320 },
  { key: 'weapon_hammer_plus', file: 'weapon_hammer_plus.png', max: 320 },
  { key: 'weapon_staff_plus', file: 'weapon_staff_plus.png', max: 320 },
];

// 成对的物件（改版 v3 侧门）：几张图用同一个裁切框，保证切换时（关门 → 开门）柱子位置不跳。
// 开门版门板往右甩出去，比关门版宽；各自裁边的话两张图的大小、柱子位置都会不一样。
const PAIRS = [
  { keys: ['gate_side_closed', 'gate_side_open'], files: ['gate_side_closed.png', 'gate_side_open.png'], max: 384 },
];

// 图集：按连通区域切开。order：x = 从左到右，y = 从上到下。keys 的顺序就是切出来的顺序。
const SHEETS = [
  { file: 'weapons_sheet.png', order: 'x', max: 256,
    keys: ['weapon_sword', 'weapon_bow', 'weapon_axe', 'weapon_hammer', 'weapon_staff'] },
  { file: 'projectiles_sheet.png', order: 'x', max: 96,
    keys: ['proj_arrow', 'proj_orb', 'proj_hex', 'proj_bomb', 'proj_seed', 'fx_slash'], maxOverride: { fx_slash: 192 } },
  { file: 'obstacles_solid.png', order: 'x', max: 320, keys: ['obs_boulder', 'obs_stump', 'obs_wall'] },
  { file: 'obstacles_breakable.png', order: 'x', max: 320, keys: ['obs_hay', 'obs_crate', 'obs_basket', 'obs_scarecrow'] },
  // 美术 v4：围墙套件、堆放组合（每张一排，从左到右）、地面贴花（2 行 × 4）
  { file: 'walls_kit.png', order: 'x', max: 448,
    keys: ['obs_wall_long', 'obs_wall_short', 'obs_wall_vert', 'obs_wall_ruin', 'obs_pillar'] },
  { file: 'piles_a.png', order: 'x', max: 416, keys: ['obs_pile_pumpkin', 'obs_pile_rutabaga', 'obs_cart'] },
  { file: 'piles_b.png', order: 'x', max: 416, keys: ['obs_pile_hay', 'obs_pile_crates', 'obs_pile_logs'] },
  { file: 'ground_decals.png', order: 'grid', max: 224, defringe: 3,
    keys: ['decal_grass', 'decal_leaves', 'decal_sprouts', 'decal_puddle', 'decal_straw', 'decal_mushrooms', 'decal_ruts', 'decal_seeds'] },
  // 可破坏物两态（美术 v4）：上排完好、下排打坏。和旧图集同名的 key 以这里为准（排在旧图集后面，覆盖）
  { file: 'breakables_v2.png', order: 'grid', max: 320,
    keys: ['obs_hay', 'obs_crate', 'obs_scarecrow', 'obs_bomb', 'obs_hay_hit', 'obs_crate_hit', 'obs_scarecrow_hit', 'obs_bomb_lit'] },
  // 木栅栏、荆棘篱笆套件（一排五件）、门牌木牌（一排三块）
  { file: 'fences_kit.png', order: 'x', max: 448,
    keys: ['obs_fence_long', 'obs_fence_short', 'obs_fence_vert', 'obs_hedge', 'obs_hedge_corner'] },
  { file: 'ui_signs.png', order: 'x', max: 384, keys: ['sign_plain', 'sign_treasure', 'sign_elite'] },
  { file: 'drops_sheet.png', order: 'x', max: 128, keys: ['pickup_pumpkin', 'pickup_heart'] },
  { file: 'card_icons.png', order: 'x', max: 192, keys: ['icon_hp', 'icon_crit', 'icon_spd', 'icon_atk', 'icon_aspd'] },
  { file: 'ui_frames.png', order: 'y', max: 768, keys: ['ui_hpbar', 'ui_bossbar', 'ui_slot'],
    maxOverride: { ui_hpbar: 512, ui_slot: 128 } },
];

// 地面：优先用去掉内侧装饰的 clean 版。
const GROUNDS = [
  { key: 'ground_level1', files: ['ground_level1-three-sided-gates-v4.png', 'ground_level1_clean.png', 'ground_level1.png'], width: 1536, height: 1024 },
  { key: 'ground_level2', files: ['ground_level2-three-sided-gates-v4.png', 'ground_level2-three-sided-v3.png', 'ground_level2.png'], width: 1536, height: 1024 },
  { key: 'ground_level3', files: ['ground_level3-three-sided-gates-v4.png', 'ground_level3-three-sided-v3.png', 'ground_level3.png'], width: 1536, height: 1024 },
  // 第二期批次 4：第三关 The Candle Mill 的地面，以 ground_level3 的三面门洞版为参考改的，门洞和灯柱位置不变
  { key: 'ground_level4', files: ['../1105-改造美术/定稿/ground_level4.png'], width: 1536, height: 1024 },
  // 标题画面主视觉（10/11），和地面一样整张铺满画面
  { key: 'title_bg', files: ['../1011-启动界面/title_keyart.png'], width: 1536, height: 1024 },
  // 开场故事的 4 张分镜（10/12）
  ...[1, 2, 3, 4].map((i) => ({ key: `intro_${i}`, files: [`../1012-开场动画/intro_${i}.png`], width: 1536, height: 1024 })),
  // 通关画面的结尾图（10/12）
  { key: 'ending_1', files: ['../1012-结束画面/ending_1.png'], width: 1536, height: 1024 },
  // 第二期批次 3（11/05）：营地背景和章节字卡底图。chapter_3 是第 4 章方案里新插的 The Candle Mill，chapter_4 是顺延后的 Manor
  { key: 'cellar_bg', files: ['../1105-改造美术/定稿/cellar_bg.png'], width: 1536, height: 1024 },
  ...[1, 2, 3, 4].map((i) => ({ key: `chapter_${i}`, files: [`../1105-改造美术/定稿/chapter_${i}.png`], width: 1536, height: 1024 })),
];

// 特效帧动画（美术 v4）：03-素材/1010-逐帧动画/特效/<key>_sheet.png，按格子切（正方形 2×2、横版 4×2），
// 不裁边、不按脚对齐，每帧保持格子中心 = 特效中心。size：输出帧的长边（像素）；fps：播放帧率（播一次）
const FX = {
  fx_explosion: { size: 320, fps: 16 },
  fx_hit: { size: 192, fps: 24 },
  fx_dust: { size: 160, fps: 14 },
  fx_smash: { size: 256, fps: 12 },
  fx_shockwave: { size: 640, fps: 12 },
  // 武器个性（10/11）：拖尾图统一画成凸面朝右，游戏里按攻击方向旋转；裂纹是扁椭圆，落在地上
  fx_slash_sword: { size: 256, fps: 24 },
  fx_slash_axe: { size: 256, fps: 22 },
  fx_crack: { size: 320, fps: 14 },
  fx_magic: { size: 256, fps: 20 },
  fx_arrow_hit: { size: 192, fps: 20 },
};

// 小怪出招帧按哪一帧定大小（默认最后一帧收势，接近站姿）。僵尸第 4 帧是撞晕坐地，用第 1 帧。
// 小怪只在量不出南瓜头大小时用（见 headSize），正常情况下按南瓜头对齐；守门首领 warden 沿用僵尸 AI，第 4 帧同样是撞晕坐地
const ATTACK_REF_FRAME = { enemy_zombie: 0, warden: 0, waxdrip: 0 };
// 不找手心标记的角色（攻击图里本来就有洋红、紫色的火光）
const NO_HAND_MARKER = new Set(['warden', 'hexmother']);

// 南瓜头大小：最大一块橙色连通区域面积的平方根（帧内像素）。小怪都顶着橙色南瓜头，出招时举手、弯腰、
// 甩扫帚会让包围盒变高变宽，但头的大小不变，所以出招帧按「头和走路时一样大」来缩放。量不出来返回 0
function headSize(img) {
  const { data, width: w, height: h } = img;
  const orange = (p) => {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    return data[i + 3] > 128 && r > 190 && g > 80 && g < 200 && b < 100 && r - g > 45;
  };
  const seen = new Uint8Array(w * h);
  let best = 0;
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !orange(p)) continue;
    let n = 0; const st = [p]; seen[p] = 1;
    while (st.length) {
      const q = st.pop(); n++;
      const x = q % w, y = (q / w) | 0;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1]) {
        if (r >= 0 && !seen[r] && orange(r)) { seen[r] = 1; st.push(r); }
      }
    }
    best = Math.max(best, n);
  }
  return Math.sqrt(best);
}

/** 南瓜头的水平中心：橙色像素的平均 x（帧内像素），量不出来返回 null。判定和 headSize 一样 */
function headCenterX(img) {
  const { data, width: w, height: h } = img;
  let sx = 0, n = 0;
  for (let p = 0; p < w * h; p++) {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (data[i + 3] > 128 && r > 190 && g > 80 && g < 200 && b < 100 && r - g > 45) { sx += p % w; n++; }
  }
  return n ? sx / n : null;
}

/** 南瓜头的高度：最大一块橙色连通区域的包围盒高度（帧内像素），量不出来返回 0。
 * 正面的脸是黄色发光、会挖掉一块橙色，按面积比正面和侧面会偏；头的高度从正面、侧面看都差不多 */
function headHeight(img) {
  const { data, width: w, height: h } = img;
  const orange = (p) => {
    const i = p * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    return data[i + 3] > 128 && r > 190 && g > 80 && g < 200 && b < 100 && r - g > 45;
  };
  const seen = new Uint8Array(w * h);
  let best = 0, bestH = 0;
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !orange(p)) continue;
    let n = 0, y0 = h, y1 = 0; const st = [p]; seen[p] = 1;
    while (st.length) {
      const q = st.pop(); n++;
      const x = q % w, y = (q / w) | 0;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const r of [x > 0 ? q - 1 : -1, x < w - 1 ? q + 1 : -1, y > 0 ? q - w : -1, y < h - 1 ? q + w : -1]) {
        if (r >= 0 && !seen[r] && orange(r)) { seen[r] = 1; st.push(r); }
      }
    }
    if (n > best) { best = n; bestH = y1 - y0 + 1; }
  }
  return bestH;
}
// 按南瓜头对齐之后再乘的修正：骷髅出招图的四肢画得比走路图长一截，头一样大时整个身体显得大一圈
const ATTACK_HEAD_FIX = { enemy_skeleton: 0.9 };
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

// 裂纹会把 Boss 身体切成很多块，量全身橙色面积，避免只量最大连通块造成突然放大。
function bossBodySize(img) {
  let area = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const r = img.data[i], g = img.data[i + 1], b = img.data[i + 2], a = img.data[i + 3];
    if (a > 128 && r > 160 && g > 45 && g < 210 && b < 110 && r - g > 40) area++;
  }
  return Math.sqrt(area);
}

const ANIM_FPS_PER_FRAME = 1.5; // 清单里写的参考帧率；游戏实际帧率以 src/config/anim.js 为准
const BASELINE = 0.97; // 脚底在画布高度的 97% 处

// ---------- 图像工具（RGBA raw buffer） ----------
async function loadRGBA(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function isOpaque(img) {
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 250) return false;
  return true;
}

// 白底去背景：从四条边开始泛洪，把和边缘连通的近白色像素变透明。
// 只处理连通到边缘的白色，角色身上的白色高光不会被抠掉（粗黑描边把它们隔开了）。
function removeWhiteBackground(img) {
  const { data, width: w, height: h } = img;
  const near = (i) => {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    return r >= 232 && g >= 232 && b >= 232 && Math.max(r, g, b) - Math.min(r, g, b) < 24;
  };
  const seen = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    const p = y * w + x;
    if (seen[p]) return;
    seen[p] = 1;
    if (near(p * 4)) stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop();
    data[p * 4 + 3] = 0;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(x - 1, y);
    if (x < w - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < h - 1) push(x, y + 1);
  }
  // 边缘一圈半透明，减轻白边
  for (let p = 0; p < w * h; p++) {
    if (data[p * 4 + 3] === 0) continue;
    const x = p % w, y = (p / w) | 0;
    const nb = (x > 0 && data[(p - 1) * 4 + 3] === 0) || (x < w - 1 && data[(p + 1) * 4 + 3] === 0) ||
      (y > 0 && data[(p - w) * 4 + 3] === 0) || (y < h - 1 && data[(p + w) * 4 + 3] === 0);
    if (nb && near(p * 4)) data[p * 4 + 3] = 96;
  }
  return img;
}

// 去白边：贴花这类没有粗黑描边的图，去白底后边缘还留一圈「泥土色 + 白色」混出来的浅色像素。
// 从透明处往里剥 passes 层：贴着透明像素、而且偏亮的像素直接去掉；最后外圈留一层半透明。
function defringe(img, passes) {
  const { data, width: w, height: h } = img;
  const lum = (i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2];
  const edge = (p) => {
    const x = p % w, y = (p / w) | 0;
    return (x > 0 && data[(p - 1) * 4 + 3] === 0) || (x < w - 1 && data[(p + 1) * 4 + 3] === 0) ||
      (y > 0 && data[(p - w) * 4 + 3] === 0) || (y < h - 1 && data[(p + w) * 4 + 3] === 0);
  };
  for (let k = 0; k < passes; k++) {
    const kill = [];
    for (let p = 0; p < w * h; p++) if (data[p * 4 + 3] > 0 && edge(p) && (lum(p * 4) > 135 || data[p * 4 + 3] < 200)) kill.push(p);
    for (const p of kill) data[p * 4 + 3] = 0;
  }
  for (let p = 0; p < w * h; p++) if (data[p * 4 + 3] > 0 && edge(p)) data[p * 4 + 3] = 150;
  return img;
}

async function loadSprite(file) {
  const img = await loadRGBA(file);
  if (isOpaque(img)) {
    console.log(`  去白底：${path.basename(file)}`);
    removeWhiteBackground(img);
  }
  return img;
}

function bbox(img, rect = { x: 0, y: 0, w: img.width, h: img.height }, thresh = 16) {
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > thresh) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function crop(img, r) {
  const out = Buffer.alloc(r.w * r.h * 4);
  for (let y = 0; y < r.h; y++) {
    img.data.copy(out, y * r.w * 4, ((r.y + y) * img.width + r.x) * 4, ((r.y + y) * img.width + r.x + r.w) * 4);
  }
  return { data: out, width: r.w, height: r.h };
}

async function resizeRGBA(img, w, h) {
  const { data, info } = await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } })
    .resize(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { fit: 'fill', kernel: 'lanczos3' })
    .raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function blank(w, h) { return { data: Buffer.alloc(w * h * 4), width: w, height: h }; }

function blit(dst, src, dx, dy) {
  for (let y = 0; y < src.height; y++) {
    const ty = dy + y;
    if (ty < 0 || ty >= dst.height) continue;
    for (let x = 0; x < src.width; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= dst.width) continue;
      const si = (y * src.width + x) * 4, di = (ty * dst.width + tx) * 4;
      const a = src.data[si + 3] / 255;
      if (a === 0) continue;
      const da = dst.data[di + 3] / 255, oa = a + da * (1 - a);
      for (let c = 0; c < 3; c++) {
        dst.data[di + c] = Math.round((src.data[si + c] * a + dst.data[di + c] * da * (1 - a)) / oa);
      }
      dst.data[di + 3] = Math.round(oa * 255);
    }
  }
}

async function writePNG(img, name) {
  const file = path.join(OUT_DIR, name);
  await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 4 } })
    .png({ palette: true, quality: 92, effort: 8, compressionLevel: 9 })
    .toFile(file);
  return file;
}

// 劈开相邻帧时，邻居帧的骨头尖这类边角可能留下几个像素的碎屑（和主体之间有缝）：
// 把实心面积不到最大连通块 2% 的游离小块抹掉。只对劈开过的图集用，别的图集里的火星、碎片是故意保留的。
function dropSpecks(img) {
  const { data, width: w, height: h } = img;
  const lab = new Int32Array(w * h).fill(-1), sizes = [], cells = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] >= 0 || data[s * 4 + 3] <= 128) continue;
    const id = sizes.length, st = [s], mem = [];
    lab[s] = id;
    while (st.length) {
      const p = st.pop(); mem.push(p);
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const q = yy * w + xx;
        if (lab[q] < 0 && data[q * 4 + 3] > 128) { lab[q] = id; st.push(q); }
      }
    }
    sizes.push(mem.length); cells.push(mem);
  }
  const big = Math.max(0, ...sizes);
  sizes.forEach((n, id) => {
    if (n >= big * 0.02) return;
    for (const p of cells[id]) {
      const x = p % w, y = (p / w) | 0;
      // 连同周围 3 像素内的半透明边一起抹掉
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && lab[yy * w + xx] < 0) data[(yy * w + xx) * 4 + 3] = 0;
      }
      data[p * 4 + 3] = 0;
    }
  });
}

// ---------- 连通区域切图 ----------
// 图集里物件间距只有 5～40 像素，有的还被半透明描边粘在一起，所以：
// 1. 按 2×2 降采样，只用实心像素（alpha > 128）找 8 连通区域；
// 2. 面积最大的 expected 个是主体，火星、闪光这类小碎片并入离它最近的主体（60 像素内），更远的丢掉；
// 3. 半透明的边缘像素归给最近的区域（从实心区域向外逐层扩散）。
// 裁切时只拷贝属于自己的像素，不会带进邻居的边角。
function components(img, expected, order, rows = 2) {
  const f = 2;
  const gw = Math.ceil(img.width / f), gh = Math.ceil(img.height / f);
  const mask = new Uint8Array(gw * gh), soft = new Uint8Array(gw * gh);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const a = img.data[(y * img.width + x) * 4 + 3], p = ((y / f) | 0) * gw + ((x / f) | 0);
      if (a > 128) mask[p] = 1;
      if (a > 4) soft[p] = 1;
    }
  }
  // 8 连通区域标记；cut 是一组要在 mask 里抹掉的整行 / 整列（降采样坐标），用来把粘在一起的相邻帧劈开
  const labelAll = (cutRows, cutCols) => {
    const m = mask.slice();
    for (const y of cutRows) for (let x = 0; x < gw; x++) m[y * gw + x] = 0;
    for (const x of cutCols) for (let y = 0; y < gh; y++) m[y * gw + x] = 0;
    const lab = new Int32Array(gw * gh).fill(-1), cs = [];
    for (let s = 0; s < gw * gh; s++) {
      if (!m[s] || lab[s] >= 0) continue;
      const c = { id: cs.length, x0: Infinity, y0: Infinity, x1: -1, y1: -1, n: 0 };
      const st = [s]; lab[s] = c.id;
      while (st.length) {
        const p = st.pop(), x = p % gw, y = (p / gw) | 0;
        c.n++; c.x0 = Math.min(c.x0, x); c.x1 = Math.max(c.x1, x); c.y0 = Math.min(c.y0, y); c.y1 = Math.max(c.y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const q = yy * gw + xx;
          if (m[q] && lab[q] < 0) { lab[q] = c.id; st.push(q); }
        }
      }
      cs.push(c);
    }
    return { lab, cs };
  };
  let { lab: label, cs: comps } = labelAll([], []);
  // 相邻两帧的边角粘在一起（16 帧版相邻帧间隙很小）会让区域数少于 expected：
  // 在每条行 / 列分界线附近（±25%）找实心像素最少的一行 / 一列抹掉，再重新标记
  let cutUsed = false;
  if (order === 'grid' && comps.length < expected) {
    const cols = Math.round(expected / rows);
    const valley = (n, len, count) => {
      const out = [];
      for (let k = 1; k < n; k++) {
        const mid = Math.round((len * k) / n), win = Math.round(len / n * 0.25);
        let best = mid, bv = Infinity;
        for (let i = mid - win; i <= mid + win; i++) {
          let v = 0;
          for (let j = 0; j < count; j++) v += count === gw ? mask[i * gw + j] : mask[j * gw + i];
          if (v < bv) { bv = v; best = i; }
        }
        out.push(best);
      }
      return out;
    };
    const cutRows = valley(rows, gh, gw), cutCols = valley(cols, gw, gh);
    const r = labelAll(cutRows, cutCols);
    if (r.cs.length >= expected) { label = r.lab; comps = r.cs; cutUsed = true; }
  }
  const main = comps.slice().sort((a, b) => b.n - a.n).slice(0, expected);
  const owner = new Int32Array(comps.length).fill(-1);
  main.forEach((m, i) => { owner[m.id] = i; m.members = [m.id]; });
  const gap = (a, b) => Math.max(0, a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1);
  // 劈开过的图：劈线两侧的碎片（比如被劈掉的骨头尖）要按像素距离归给最近的主体，用包围盒距离会把它判给隔壁帧。
  // 从所有主体的实心像素向外逐层扩散（8 邻域，60 像素内），记下每个格子最先被谁够到
  let reach = null;
  if (cutUsed) {
    reach = new Int32Array(gw * gh).fill(-1);
    let fr = [];
    for (let p = 0; p < gw * gh; p++) if (label[p] >= 0 && owner[label[p]] >= 0) { reach[p] = owner[label[p]]; fr.push(p); }
    for (let step = 0; step < 60 / f && fr.length; step++) {
      const nx = [];
      for (const p of fr) {
        const x = p % gw, y = (p / gw) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
          const q = yy * gw + xx;
          if (reach[q] < 0) { reach[q] = reach[p]; nx.push(q); }
        }
      }
      fr = nx;
    }
  }
  for (const c of comps) {
    if (owner[c.id] >= 0) continue;
    let best = -1, bd = 60 / f;
    if (reach) {
      // 碎片自己的像素最先被哪个主体够到，就归谁（先到先得 = 像素距离最近）
      const votes = new Map();
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) {
        const q = y * gw + x;
        if (label[q] === c.id && reach[q] >= 0) votes.set(reach[q], (votes.get(reach[q]) || 0) + 1);
      }
      let bv = 0;
      for (const [i, v] of votes) if (v > bv) { bv = v; best = i; }
    } else main.forEach((m, i) => { const d = gap(c, m); if (d <= bd) { bd = d; best = i; } });
    if (best >= 0) {
      const m = main[best];
      owner[c.id] = best; m.members.push(c.id);
      m.x0 = Math.min(m.x0, c.x0); m.x1 = Math.max(m.x1, c.x1); m.y0 = Math.min(m.y0, c.y0); m.y1 = Math.max(m.y1, c.y1);
    }
  }
  // 半透明边缘：从已归属的格子向外逐层扩散
  let frontier = [];
  for (let p = 0; p < gw * gh; p++) if (label[p] >= 0 && owner[label[p]] >= 0) frontier.push(p);
  while (frontier.length) {
    const next = [];
    for (const p of frontier) {
      const x = p % gw, y = (p / gw) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < gw - 1 ? p + 1 : -1, y > 0 ? p - gw : -1, y < gh - 1 ? p + gw : -1]) {
        if (q < 0 || !soft[q] || label[q] >= 0) continue;
        label[q] = label[p];
        next.push(q);
      }
    }
    frontier = next;
  }
  const groups = main.map((m, i) => ({
    index: i,
    // 外扩 4 格，留出半透明边缘，之后再按 alpha 裁紧
    rect: (() => {
      const x0 = Math.max(0, (m.x0 - 4) * f), y0 = Math.max(0, (m.y0 - 4) * f);
      return { x: x0, y: y0, w: Math.min(img.width, (m.x1 + 5) * f) - x0, h: Math.min(img.height, (m.y1 + 5) * f) - y0 };
    })(),
  }));
  if (order === 'grid') {
    // 四宫格：按中心点所在的行排，同一行从左到右（rows 行）
    const rowOf = (g) => Math.floor(((g.rect.y + g.rect.h / 2) / img.height) * rows);
    groups.sort((a, b) => rowOf(a) - rowOf(b) || a.rect.x - b.rect.x);
  } else groups.sort((a, b) => order === 'y' ? a.rect.y - b.rect.y : a.rect.x - b.rect.x);
  // 只拷贝属于该物件的像素
  return groups.map((g) => {
    const out = Buffer.alloc(g.rect.w * g.rect.h * 4);
    for (let y = 0; y < g.rect.h; y++) for (let x = 0; x < g.rect.w; x++) {
      const sx = g.rect.x + x, sy = g.rect.y + y;
      const l = label[((sy / f) | 0) * gw + ((sx / f) | 0)];
      if (l < 0 || owner[l] !== g.index) continue;
      img.data.copy(out, (y * g.rect.w + x) * 4, (sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4);
    }
    const piece = { data: out, width: g.rect.w, height: g.rect.h };
    if (cutUsed) dropSpecks(piece);
    return crop(piece, bbox(piece));
  });
}

// ---------- 角色对齐 ----------
// frames：已裁掉透明边的若干帧。所有帧用同一个缩放倍数，水平居中，脚底（包围盒下沿）对齐到同一条基线。
function actorScale(frames, size) {
  const pad = Math.round(size * 0.03);
  const maxW = Math.max(...frames.map((f) => f.width));
  const maxH = Math.max(...frames.map((f) => f.height));
  return Math.min((size - 2 * pad) / maxW, (size * BASELINE - pad) / maxH);
}

async function placeActor(frame, k, size) {
  const r = await resizeRGBA(frame, frame.width * k, frame.height * k);
  const canvas = blank(size, size);
  blit(canvas, r, Math.round((size - r.width) / 2), Math.round(size * BASELINE - r.height));
  return canvas;
}

// ---------- 主流程 ----------
const manifest = { generated: new Date().toISOString(), images: {}, anims: {}, audio: {} };
let totalBytes = 0;

function record(key, file, extra) {
  const stat = fs.statSync(file);
  totalBytes += stat.size;
  manifest.images[key] = { url: 'assets/' + path.basename(file), ...extra };
}

async function processActors(animByBase) {
  for (const a of ACTORS) {
    const src = path.join(SRC_DIR, a.file);
    if (!fs.existsSync(src)) { console.warn(`  缺少 ${a.file}，跳过`); continue; }
    const img = await loadSprite(src);
    const frame = crop(img, bbox(img));
    let k = actorScale([frame], a.size);
    const anim = animByBase[a.key];
    if (anim) {
      // 有走路动画时，站立帧缩放到和走路帧一样高，保证站着和走路时大小一致
      k = Math.min(k, anim.meanHeight / frame.height);
    }
    const out = await placeActor(frame, k, a.size);
    const file = await writePNG(out, a.key + '.png');
    record(a.key, file, { kind: 'actor', w: a.size, h: a.size, originX: 0.5, originY: BASELINE });
  }
}

async function processItems() {
  for (const it of ITEMS) {
    const src = path.join(SRC_DIR, it.file);
    if (!fs.existsSync(src)) { console.warn(`  缺少 ${it.file}，跳过`); continue; }
    const img = await loadSprite(src);
    const c = crop(img, bbox(img));
    const k = Math.min(1, it.max / Math.max(c.width, c.height));
    const r = await resizeRGBA(c, c.width * k, c.height * k);
    const file = await writePNG(r, it.key + '.png');
    record(it.key, file, { kind: 'item', w: r.width, h: r.height });
  }
}

async function processPairs() {
  for (const pr of PAIRS) {
    const srcs = pr.files.map((f) => path.join(SRC_DIR, f));
    if (srcs.some((f) => !fs.existsSync(f))) { console.warn(`  缺少 ${pr.files.join(' / ')} 其中一张，跳过`); continue; }
    const imgs = [];
    for (const f of srcs) imgs.push(await loadSprite(f));
    if (imgs.some((im) => im.width !== imgs[0].width || im.height !== imgs[0].height)) { console.warn(`  ${pr.files.join(' / ')} 尺寸不一致，跳过`); continue; }
    const bs = imgs.map((im) => bbox(im));
    const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
    const x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
    const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const k = Math.min(1, pr.max / Math.max(box.w, box.h));
    for (let i = 0; i < imgs.length; i++) {
      const r = await resizeRGBA(crop(imgs[i], box), box.w * k, box.h * k);
      const file = await writePNG(r, pr.keys[i] + '.png');
      record(pr.keys[i], file, { kind: 'item', w: r.width, h: r.height });
    }
    console.log(`  成对物件 ${pr.keys.join(' / ')}：共用裁切框 ${box.w}×${box.h}`);
  }
}

async function processSheets() {
  for (const sh of SHEETS) {
    const src = path.join(SRC_DIR, sh.file);
    if (!fs.existsSync(src)) { console.warn(`  缺少 ${sh.file}，跳过`); continue; }
    const img = await loadSprite(src);
    if (sh.defringe) defringe(img, sh.defringe);
    const pieces = components(img, sh.keys.length, sh.order);
    if (pieces.length !== sh.keys.length) {
      console.warn(`  ${sh.file}：期望 ${sh.keys.length} 个物件，实际找到 ${pieces.length} 个，请检查`);
    }
    for (let i = 0; i < Math.min(pieces.length, sh.keys.length); i++) {
      const key = sh.keys[i];
      const max = (sh.maxOverride && sh.maxOverride[key]) || sh.max;
      const c = pieces[i];
      const k = Math.min(1, max / Math.max(c.width, c.height));
      const r = await resizeRGBA(c, c.width * k, c.height * k);
      const file = await writePNG(r, key + '.png');
      record(key, file, { kind: 'item', w: r.width, h: r.height });
    }
  }
}

async function processGrounds() {
  for (const g of GROUNDS) {
    const name = g.files.find((f) => fs.existsSync(path.join(SRC_DIR, f)));
    if (!name) { console.warn(`  缺少 ${g.key} 地面图，跳过`); continue; }
    const file = path.join(OUT_DIR, g.key + '.jpg');
    await sharp(path.join(SRC_DIR, name)).resize(g.width, g.height, { fit: 'fill' }).jpeg({ quality: 84, mozjpeg: true }).toFile(file);
    record(g.key, file, { kind: 'ground', w: g.width, h: g.height, source: name });
  }
}

// 逐帧动画：*_walk[_变体][_方向]_sheet.png → *_walk[_变体][_方向].png（横条）
// 版式按图片比例自动判断：正方形 = 2×2 共 4 帧；横版（宽 ≥ 高 × 1.3，如 1536×1024）= 4 列 × 2 行共 8 帧。
//   读帧顺序都是先第一行从左到右，再第二行从左到右。
// 方向：不带方向 = 正面（朝下走），_up = 背面（朝上走），_side = 侧面（画成朝右，朝左时程序镜像）。
// 可选补间：*_sheet2.png（帧数和主图相同），画相邻两帧之间的过渡，交错拼成双倍帧数（1、补1、2、补2……）。
// 大小：同一个角色所有方向、变体的走路帧，都缩放到和正面走路帧一样高（没有正面走路就和站立单图一样高），脚底对齐。
async function readSheetFrames(file) {
  const img = await loadSprite(file);
  // 文件夹名带「16帧」的是 4×4 共 16 帧，其余按比例：横版 4×2、正方形 2×2
  const [cols, rows] = /16帧/.test(file) ? [4, 4] : img.width >= img.height * 1.3 ? [4, 2] : [2, 2];
  // 改版 v3 重出的帧动作幅度大，下排角色的叶子会伸进上排的格子：按连通区域找角色，不按格子硬切
  if (/4帧-v3|16帧/.test(file) || /^enemy_.*_(side|attack)_sheet2?\.png$/i.test(path.basename(file))) {
    const pieces = components(img, cols * rows, 'grid', rows);
    if (pieces.length === cols * rows) return pieces;
    console.warn(`  ${path.basename(file)}：按连通区域只找到 ${pieces.length} 个角色，退回按格子切`);
  }
  const cw = Math.floor(img.width / cols), ch = Math.floor(img.height / rows);
  const frames = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const b = bbox(img, { x: c * cw, y: r * ch, w: cw, h: ch });
      if (!b) return null;
      frames.push(crop(img, b));
    }
  }
  return frames;
}

const meanH = (frames) => frames.reduce((s, f) => s + f.height, 0) / frames.length;

// ---------- 攻击帧：手心标记点、按脚对齐 ----------
// 攻击帧里主角空手握拳，美术在拳心点一个纯洋红色（#FF00FF）小圆点。脚本找到它当作「手的位置」写进清单，
// 再用周围的颜色把它盖掉。找不到就记 null，游戏里退回代码算的手位置（或 config/anim.js 里手填的坐标）。
const isMagenta = (d, i) => d[i + 3] > 128 && d[i] > 200 && d[i + 2] > 200 && d[i + 1] < 70;

function findMarker(img) {
  const { data, width: w, height: h } = img;
  const seen = new Uint8Array(w * h);
  let best = null;
  for (let p = 0; p < w * h; p++) {
    if (seen[p] || !isMagenta(data, p * 4)) continue;
    const blob = [], st = [p];
    seen[p] = 1;
    while (st.length) {
      const q = st.pop(); blob.push(q);
      const x = q % w, y = (q / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy, r = yy * w + xx;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || seen[r] || !isMagenta(data, r * 4)) continue;
        seen[r] = 1; st.push(r);
      }
    }
    if (!best || blob.length > best.length) best = blob;
  }
  if (!best || best.length < 12) return null;
  let sx = 0, sy = 0;
  for (const q of best) { sx += q % w; sy += (q / w) | 0; }
  const cx = sx / best.length, cy = sy / best.length;
  // 盖掉标记：标记点和它外面一圈偏洋红的过渡色，换成半径 8 像素内非洋红像素的平均色
  const R = Math.ceil(Math.sqrt(best.length / Math.PI)) + 3;
  const near = (i) => data[i + 3] > 100 && data[i] > 150 && data[i + 2] > 150 && data[i + 1] < 120;
  const fix = [];
  for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y++)
    for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++)
      if (near((y * w + x) * 4)) fix.push(y * w + x);
  for (const q of fix) {
    const x = q % w, y = (q / w) | 0;
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = Math.max(0, y - 8); yy <= Math.min(h - 1, y + 8); yy++)
      for (let xx = Math.max(0, x - 8); xx <= Math.min(w - 1, x + 8); xx++) {
        const i = (yy * w + xx) * 4;
        if (data[i + 3] > 200 && !near(i)) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
      }
    if (n) { const i = q * 4; data[i] = r / n; data[i + 1] = g / n; data[i + 2] = b / n; }
  }
  return { x: cx, y: cy };
}

/** 脚的水平中心：最下面 15% 行里不透明像素的平均 x（攻击帧手臂伸出去时，包围盒中心会偏，用脚对齐身体才不会左右跳） */
function footCenterX(img) {
  const { data, width: w, height: h } = img;
  let sx = 0, n = 0;
  for (let y = Math.floor(h * 0.85); y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 128) { sx += x; n++; }
  return n ? sx / n : w / 2;
}

/** 放进画布：脚底在基线上，水平按 centerX（帧内坐标）对齐到画布中线。返回画布和偏移，用来换算标记点 */
async function placeActorAt(frame, k, size, centerX) {
  const r = await resizeRGBA(frame, frame.width * k, frame.height * k);
  const canvas = blank(size, size);
  const ox = Math.round(size / 2 - centerX * (r.width / frame.width)), oy = Math.round(size * BASELINE - r.height);
  blit(canvas, r, ox, oy);
  return { canvas, ox, oy, sx: r.width / frame.width, sy: r.height / frame.height };
}

async function processAnims() {
  const animByBase = {};
  if (NO_ANIM) { console.log('跳过动画（--no-anim）'); return animByBase; }
  if (!fs.existsSync(ANIM_DIR)) { console.log(`动画目录不存在，跳过：${ANIM_DIR}`); return animByBase; }
  // 文件名 → 完整路径；覆盖子文件夹里的同名文件替换掉动画目录本身的
  const isSheet = (f) => /_(walk|attack|idle|roll|death|charge|stomp|bomb|special)(_[a-z0-9]+)*_sheet2?\.png$/i.test(f);
  const srcOf = new Map();
  for (const dir of [ANIM_DIR, ...ANIM_OVERRIDE_DIRS.map((d) => path.join(ANIM_DIR, d))]) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (isSheet(f)) srcOf.set(f, path.join(dir, f));
  }
  const files = [...srcOf.keys()].filter((f) => /_sheet\.png$/i.test(f)).sort();
  if (!files.length) { console.log('动画目录里没有 *_walk_sheet.png，全部角色用单图'); return animByBase; }

  // 1. 读所有四宫格，按角色分组
  const byActor = new Map();
  for (const f of files) {
    const animKey = f.replace(/_sheet\.png$/i, '');
    // idle 待机、roll 翻滚（美术 v4）按走路帧的方式对齐、定大小
    const pose = /^boss_phase[12]_(charge|stomp|bomb|special)$/.test(animKey);
    const kind = pose ? 'pose' : /_attack(_|$)/.test(animKey) ? 'attack' : /_idle(_|$)/.test(animKey) ? 'idle' : /_roll(_|$)/.test(animKey) ? 'roll' : /_death(_|$)/.test(animKey) ? 'death' : 'walk';
    const actor = ACTORS.filter((a) => animKey.startsWith(`${a.key}_${pose ? '' : kind}`)).sort((a, b) => b.key.length - a.key.length)[0];
    if (!actor) { console.warn(`  ${f}：找不到对应角色（文件名要以角色 key 开头，如 hero_walk_sheet.png），跳过`); continue; }
    const main = await readSheetFrames(srcOf.get(f));
    if (!main) { console.warn(`  ${f}：有空白格子，跳过`); continue; }
    const rel = (k) => path.relative(ANIM_DIR, srcOf.get(k));
    if (!byActor.has(actor)) byActor.set(actor, []);
    if (pose || kind === 'death') {
      byActor.get(actor).push({ kind, animKey, frames: main, src: rel(f) });
      continue;
    }
    if (kind === 'attack') {
      // 攻击帧：蓄力、挥出、挥过头、收势；第 4 帧接近站姿，用它定大小
      // 首领的紫火、洋红光会被误认成手心标记并被涂掉，它们不拿武器，不找标记
      const hands = NO_HAND_MARKER.has(actor.key) ? main.map(() => null) : main.map((fr) => findMarker(fr));
      byActor.get(actor).push({ kind, animKey, frames: main, hands, src: rel(f) });
      continue;
    }
    // 走路帧序：老的 2×2 四帧 = 抬左脚、落地、抬右脚、落地（站立帧 1，最高帧 0）；
    // 新的 4×2 八帧 = 左脚着地、下蹲、右脚抬起、最高、右脚着地、下蹲、左脚抬起、最高（站立帧 0，最高帧 3）
    // 改版 v3 重出的 4 帧（主角4帧-v3/）= 着地、下蹲、换脚着地、腾空（站立帧 2 倾斜最小，最高帧 3）
    const v3 = /4帧-v3/.test(srcOf.get(f));
    let idleFrame = main.length === 4 ? (v3 ? 2 : 1) : 0, liftFrame = main.length === 4 ? (v3 ? 3 : 0) : 3;
    // 16 帧版：关键姿势在第 1、5、9、13 帧（着地、下蹲、换脚着地、腾空），站立用换脚着地，最高用腾空
    if (main.length === 16) { idleFrame = 8; liftFrame = 12; }
    // Boss 八帧：抬左脚、前伸、落地、过渡、抬右脚、前伸、落地、过渡。
    if (actor.key.startsWith('boss_') && main.length === 8) { idleFrame = 2; liftFrame = 0; }
    let frames = main;
    const f2 = f.replace(/_sheet\.png$/i, '_sheet2.png');
    // 补间图必须和主图在同一个文件夹（16 帧版不能拿 4帧-v3 的补间去交错）
    if (srcOf.has(f2) && path.dirname(srcOf.get(f2)) === path.dirname(srcOf.get(f))) {
      const tween = await readSheetFrames(srcOf.get(f2));
      if (tween && tween.length === main.length) { frames = main.flatMap((fr, i) => [fr, tween[i]]); idleFrame *= 2; liftFrame *= 2; }
      else console.warn(`  ${f2}：帧数和主图不一致或有空白格子，忽略补间帧`);
    }
    byActor.get(actor).push({ kind, animKey, frames, idleFrame, liftFrame, src: rel(f) + (frames.length > main.length ? ' + ' + rel(f2) : '') });
  }

  // 2. 每个角色定一个基准高度，所有方向的走路帧、攻击帧都缩放到这个高度
  for (const [actor, list] of byActor) {
    const size = actor.size;
    const down = list.find((s) => s.animKey === actor.key + '_walk');
    let refH;
    if (down) refH = meanH(down.frames) * actorScale(down.frames, size);
    else {
      const img = await loadSprite(path.join(SRC_DIR, actor.file));
      const idle = crop(img, bbox(img));
      refH = idle.height * actorScale([idle], size);
    }
    for (const s of list) {
      const n = s.frames.length;
      let strip = blank(size * n, size);
      const entry = { url: 'assets/' + s.animKey + '.png', base: actor.key, kind: s.kind, frameWidth: size, frameHeight: size, frames: n };
      if (s.kind === 'pose') {
        // 收势帧的身体和走路对齐；special 用裂开帧定大小，残骸保留本来的矮形态。
        const ref = s.frames[s.animKey.endsWith('_special') ? 1 : n - 1];
        const reference = down ? median(down.frames.map(bossBodySize)) * actorScale(down.frames, size) : 0;
        const body = bossBodySize(ref);
        const k = reference > 0 && body > 0 ? reference / body : refH / ref.height;
        const pad = Math.round(size * 0.03);
        const S = Math.max(size, Math.ceil(Math.max(...s.frames.map((f) => {
          const cx = footCenterX(f) * k;
          return Math.max(2 * Math.max(cx, f.width * k - cx) + 2 * pad, (f.height * k + pad) / BASELINE);
        })) / 2) * 2);
        strip = blank(S * n, S);
        Object.assign(entry, { frameWidth: S, frameHeight: S });
        for (let i = 0; i < n; i++) {
          const placed = await placeActorAt(s.frames[i], k, S, footCenterX(s.frames[i]));
          blit(strip, placed.canvas, i * S, 0);
        }
        console.log(`  招式 ${s.animKey}：${n} 帧，身体大小及脚底对齐，来自 ${s.src}`);
      } else if (s.kind === 'death') {
        // 死亡四帧（11/05 美术精修）：受击、倒下、躺地、灯灭。第 1 帧还站着，按它和站立一样高定大小，四帧同一个缩放；
        // 后两帧横躺很宽，格子放大到装得下（游戏里按像素等比显示，格子变大角色不变大）
        const k = refH / s.frames[0].height;
        const pad = Math.round(size * 0.03);
        const S = Math.max(size, Math.ceil(Math.max(...s.frames.map((f) => Math.max(f.width * k + 2 * pad, (f.height * k + pad) / BASELINE))) / 2) * 2);
        strip = blank(S * n, S);
        Object.assign(entry, { frameWidth: S, frameHeight: S });
        for (let i = 0; i < n; i++) blit(strip, (await placeActorAt(s.frames[i], k, S, s.frames[i].width / 2)).canvas, i * S, 0);
        console.log(`  死亡 ${s.animKey}：${n} 帧${S > size ? `（格子 ${S}）` : ''}，来自 ${s.src}`);
      } else if (s.kind === 'attack') {
        let k = Math.min(actorScale(s.frames, size), refH / s.frames[ATTACK_REF_FRAME[actor.key] ?? n - 1].height);
        let S = size;
        // 小怪：按南瓜头和正面走路一样大来缩放，不受格子宽度限制；格子放大到装得下（游戏里按走路图的比例显示，
        // 格子变大不会让角色变大，脚底仍在 BASELINE、水平居中）
        if (actor.key.startsWith('enemy_') && down) {
          const hw = median(down.frames.map(headSize)), ha = median(s.frames.map(headSize));
          if (hw > 0 && ha > 0) {
            k = actorScale(down.frames, size) * (hw / ha) * (ATTACK_HEAD_FIX[actor.key] ?? 1);
            const pad = Math.round(size * 0.03);
            const need = Math.max(...s.frames.map((f) => {
              const cx = footCenterX(f) * k, fw = f.width * k, fh = f.height * k;
              return Math.max(2 * Math.max(cx, fw - cx) + 2 * pad, (fh + pad) / BASELINE);
            }));
            S = Math.max(size, Math.ceil(need / 2) * 2);
            strip = blank(S * n, S);
            Object.assign(entry, { frameWidth: S, frameHeight: S });
          }
        }
        entry.hands = [];
        for (let i = 0; i < n; i++) {
          const fr = s.frames[i], placed = await placeActorAt(fr, k, S, footCenterX(fr));
          blit(strip, placed.canvas, i * S, 0);
          const m = s.hands[i];
          entry.hands.push(m ? [+((placed.ox + m.x * placed.sx) / S).toFixed(4), +((placed.oy + m.y * placed.sy) / S).toFixed(4)] : null);
        }
        const found = entry.hands.filter(Boolean).length;
        console.log(`  动画 ${s.animKey}：${n} 帧攻击${S > size ? `（格子 ${S}，按南瓜头对齐）` : ''}，手心标记找到 ${found}/${n}，来自 ${s.src}`);
      } else {
        // 翻滚的球形帧很矮，按最高那帧（起身拉长）对齐到比站立略高；其余按平均高度
        let k = Math.min(actorScale(s.frames, size), s.kind === 'roll' ? (refH * 1.05) / Math.max(...s.frames.map((f) => f.height)) : refH / meanH(s.frames));
        // 小怪侧面走路：大步帧的包围盒更宽，水平居中会让身体每帧左右跳，改成按南瓜头对齐（整体仍大致居中）
        const hx = actor.key.startsWith('enemy_') && /_side$/.test(s.animKey) ? s.frames.map(headCenterX) : null;
        // 侧面 8 帧（侧面8帧-v5）身体比例和正面不同，按高度缩放时头比正面小一圈，转身会忽大忽小；改成南瓜头和正面走路一样大
        if (hx && down) {
          const hw = median(down.frames.map(headHeight)), hs = median(s.frames.map(headHeight));
          const kd = Math.min(actorScale(down.frames, size), refH / meanH(down.frames));
          // 侧面腿画得比正面长（正面是矮胖比例），头一样大时整个人会高一截；取按身高、按头两种缩放的几何平均，两边各差一半
          if (hw > 0 && hs > 0) k = Math.sqrt((refH / meanH(s.frames)) * ((kd * hw) / hs));
        }
        if (hx && hx.every((x) => x != null)) {
          const d = hx.reduce((t, x, i) => t + x - s.frames[i].width / 2, 0) / n;
          // 大步帧放大后可能超出 size：和出招图一样把格子放大到装得下（游戏里按像素等比显示，格子变大角色不变大）
          const pad = Math.round(size * 0.03);
          const need = Math.max(...s.frames.map((f, i) => {
            const cx = (hx[i] - d) * k;
            return Math.max(2 * Math.max(cx, f.width * k - cx) + 2 * pad, (f.height * k + pad) / BASELINE);
          }));
          const S = Math.max(size, Math.ceil(need / 2) * 2);
          if (S > size) { strip = blank(S * n, S); Object.assign(entry, { frameWidth: S, frameHeight: S }); }
          for (let i = 0; i < n; i++) blit(strip, (await placeActorAt(s.frames[i], k, S, hx[i] - d)).canvas, i * S, 0);
        } else for (let i = 0; i < n; i++) blit(strip, await placeActor(s.frames[i], k, size), i * size, 0);
        Object.assign(entry, { fps: n * ANIM_FPS_PER_FRAME, idleFrame: s.idleFrame, liftFrame: s.liftFrame });
        console.log(`  动画 ${s.animKey}：${n} 帧，来自 ${s.src}`);
      }
      const file = await writePNG(strip, s.animKey + '.png');
      totalBytes += fs.statSync(file).size;
      manifest.anims[s.animKey] = entry;
    }
    // 正面走路决定站立单图的大小
    if (down) animByBase[actor.key] = { meanHeight: refH };
  }
  return animByBase;
}

async function processFx() {
  const dir = path.join(ANIM_DIR, '特效');
  if (NO_ANIM || !fs.existsSync(dir)) return;
  for (const [key, cfg] of Object.entries(FX)) {
    const src = path.join(dir, key + '_sheet.png');
    if (!fs.existsSync(src)) { console.warn(`  缺少特效 ${key}_sheet.png，跳过`); continue; }
    const img = await loadSprite(src);
    const [cols, rows] = img.width >= img.height * 1.3 ? [4, 2] : [2, 2];
    const cw = Math.floor(img.width / cols), ch = Math.floor(img.height / rows), n = cols * rows;
    const k = cfg.size / Math.max(cw, ch), fw = Math.round(cw * k), fh = Math.round(ch * k);
    const strip = blank(fw * n, fh);
    for (let i = 0; i < n; i++) {
      const cell = crop(img, { x: (i % cols) * cw, y: Math.floor(i / cols) * ch, w: cw, h: ch });
      blit(strip, await resizeRGBA(cell, fw, fh), i * fw, 0);
    }
    const file = await writePNG(strip, key + '.png');
    totalBytes += fs.statSync(file).size;
    manifest.anims[key] = { url: 'assets/' + key + '.png', kind: 'fx', frameWidth: fw, frameHeight: fh, frames: n, fps: cfg.fps };
    console.log(`  特效 ${key}：${n} 帧 ${fw}×${fh}`);
  }
}

// ---------- 音效 ----------
// 走路脚步声这类音效的源文件在 assets-src/audio/，由 tools/build-steps.mjs 从原始 foley 录音里切好。
// 这里只做「复制进 public/assets + 写清单」：切素材那一步在 build-steps.mjs，
// 因为原始录音有十几 MB，不进仓库，只有主开发机器上有。
const SOUND_DIR = path.join(ROOT, 'assets-src/audio');
/** key 去掉结尾序号后对应哪种音效（写进清单，游戏里可以按 kind 找） */
const SOUND_KINDS = { step_dirt: 'step', step_stone: 'step' };

/** 读 wav 头算时长（秒）：data 块字节数 ÷ 每秒字节数 */
function wavDuration(file) {
  const buf = fs.readFileSync(file);
  let byteRate = 0, dataSize = 0;
  for (let p = 12; p + 8 <= buf.length;) {
    const id = buf.toString('ascii', p, p + 4);
    const size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(p + 8 + 8);
    else if (id === 'data') { dataSize = size; break; }
    p += 8 + size + (size & 1);
  }
  return byteRate ? +(dataSize / byteRate).toFixed(3) : 0;
}

function processSounds() {
  if (!fs.existsSync(SOUND_DIR)) { console.log(`  没有音效源目录，跳过：${SOUND_DIR}`); return; }
  const files = fs.readdirSync(SOUND_DIR).filter((f) => f.endsWith('.wav')).sort();
  if (!files.length) { console.log('  音效源目录里没有 wav，跳过'); return; }
  for (const f of files) {
    const dst = path.join(OUT_DIR, f);
    fs.copyFileSync(path.join(SOUND_DIR, f), dst);
    const key = f.replace(/\.wav$/, '');
    const kind = SOUND_KINDS[key.replace(/_\d+$/, '')] || 'sfx';
    totalBytes += fs.statSync(dst).size;
    manifest.audio[key] = { url: 'assets/' + f, kind, dur: wavDuration(dst) };
    console.log(`  音效 ${key}：${manifest.audio[key].dur}s，来自 assets-src/audio/${f}`);
  }
}

async function main() {
  if (ONLY_SOUNDS) {
    // 只同步音效：图片、动画沿用现有清单，一个文件都不删
    const mf = path.join(OUT_DIR, 'manifest.json');
    if (fs.existsSync(mf)) Object.assign(manifest, JSON.parse(fs.readFileSync(mf, 'utf8')));
    manifest.audio = {};
    fs.mkdirSync(OUT_DIR, { recursive: true });
    processSounds();
    fs.writeFileSync(mf, JSON.stringify(manifest, null, 2));
    console.log(`完成（--only-sounds）：音效 ${Object.keys(manifest.audio).length} 个，共 ${(totalBytes / 1024).toFixed(0)} KB`);
    return;
  }
  console.log(`源目录：${SRC_DIR}`);
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const animByBase = await processAnims();
  await processFx();
  await processActors(animByBase);
  await processItems();
  await processPairs();
  await processSheets();
  await processGrounds();
  processSounds();
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`完成：${Object.keys(manifest.images).length} 张图，${Object.keys(manifest.anims).length} 个动画，` +
    `${Object.keys(manifest.audio).length} 个音效，共 ${(totalBytes / 1024).toFixed(0)} KB`);
}

main().catch((e) => { console.error(e); process.exit(1); });
