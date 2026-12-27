// 素材加载：按 public/assets/manifest.json 加载（由 tools/build-assets.mjs 生成）。
// 首页与故事优先，其余清单素材后台加载；缺少清单 key 时用占位图。
import { CONFIG } from '../config/index.js';

let manifest = { images: {}, anims: {}, audio: {} };
const MISSING = '__missing';

const STARTUP_KEYS = new Set(['title_bg', 'title_logo', 'intro_1', 'intro_2', 'intro_3', 'intro_4']);

/** Queue only missing textures. The title and story can display while gameplay loads separately. */
export function queueManifestAssets(scene, startupOnly = false) {
  if (!startupOnly && !scene.textures.exists('lantern_icon')) scene.load.image('lantern_icon', 'lantern.png');
  if (!startupOnly && !scene.textures.exists('route_night')) scene.load.image('route_night', 'route-night.webp');
  const include = (key) => !startupOnly || STARTUP_KEYS.has(key) ||
    (!manifest.images.title_bg && key === 'ground_level1');
  for (const [key, value] of Object.entries(manifest.images)) {
    if (include(key) && !scene.textures.exists(key)) scene.load.image(key, value.url);
  }
  for (const [key, value] of Object.entries(manifest.anims)) {
    if (include(key) && !scene.textures.exists(key)) {
      scene.load.spritesheet(key, value.url, { frameWidth: value.frameWidth, frameHeight: value.frameHeight });
    }
  }
}

/** First load the manifest, then the title/story assets (or everything for direct debug entry). */
export function loadManifestAndAssets(scene, startupOnly = false) {
  scene.load.json('manifest', 'assets/manifest.json');
  scene.load.once('filecomplete-json-manifest', (key, type, data) => {
    manifest = data || manifest;
    queueManifestAssets(scene, startupOnly);
  });
}

/** 走路动画的基础帧率：按帧数读 CONFIG.anim.fps，网址参数 ?walkfps=N 可以临时覆盖 8 帧动画的帧率 */
function walkFps(frames) {
  const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('walkfps') : null;
  if (q && frames >= 8) return Math.max(1, +q);
  return CONFIG.anim.fps[frames] ?? frames * 1.5;
}

/** 第二步：在 Boot 场景 create 里调用，注册动画和占位图 */
export function registerAnims(scene) {
  for (const [k, v] of Object.entries(manifest.anims)) {
    // 招式帧、死亡帧由状态机直接选择，不注册成循环动画。
    if (v.kind === 'pose' || v.kind === 'death') continue;
    if (scene.anims.exists(k) || !scene.textures.exists(k)) continue;
    // 特效播一次；待机慢放循环；其余（走路）按帧数取帧率循环
    const fx = v.kind === 'fx', idle = v.kind === 'idle';
    const frameRate = fx ? v.fps : idle ? CONFIG.anim.idleFps : walkFps(v.frames);
    scene.anims.create({ key: k, frames: scene.anims.generateFrameNumbers(k, { start: 0, end: v.frames - 1 }), frameRate, repeat: fx ? 0 : -1 });
  }
  if (!scene.textures.exists(MISSING)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xff00ff, 1).fillCircle(32, 32, 30).lineStyle(4, 0x000000, 1).strokeCircle(32, 32, 30);
    g.generateTexture(MISSING, 64, 64);
    g.destroy();
  }
}

/** 清单里的图片信息 { url, w, h, kind, originX?, originY? }，没有返回 null */
export function imageInfo(key) { return manifest.images[key] || null; }

/** 这个 key 的图片是否存在 */
export function hasImage(scene, key) { return scene.textures.exists(key) && key !== MISSING; }

/** 返回可用的贴图 key：key 不存在就依次试 fallbacks，最后用洋红色占位图 */
export function tex(scene, key, ...fallbacks) {
  for (const k of [key, ...fallbacks]) if (k && scene.textures.exists(k)) return k;
  if (!warned.has(key)) { warned.add(key); console.warn(`[assets] 缺少图片 ${key}，用占位图代替`); }
  return MISSING;
}
const warned = new Set();

/**
 * 角色 baseKey 的走路动画 key。dir：'down' 正面（默认）/ 'up' 背面 / 'side' 侧面；variant：变体（如骷髅 'empty'）。
 * 找不到时依次退回：同变体的正面 → 不带变体的同方向 → 不带变体的正面；都没有返回 null。
 */
export function walkAnim(baseKey, variant = '', dir = 'down') {
  const key = (v, d) => `${baseKey}_walk${v ? '_' + v : ''}${d && d !== 'down' ? '_' + d : ''}`;
  for (const k of [key(variant, dir), key(variant, 'down'), key('', dir), key('', 'down')]) if (manifest.anims[k]) return k;
  return null;
}

/**
 * 角色的攻击动画 key（挥砍四帧：蓄力、挥出、挥过头、收势）。dir 同 walkAnim；缺方向时退回正面；没有返回 null。
 */
export function attackAnim(baseKey, dir = 'down') {
  for (const k of [`${baseKey}_attack${dir && dir !== 'down' ? '_' + dir : ''}`, `${baseKey}_attack`]) if (manifest.anims[k]) return k;
  return null;
}

/** Boss 的指定招式；二阶段缺图时退回一阶段，不影响招式状态和判定。 */
export function poseAnim(baseKey, move) {
  for (const k of [`${baseKey}_${move}`, ...(baseKey === 'boss_phase2' ? [`boss_phase1_${move}`] : [])]) {
    if (manifest.anims[k]?.kind === 'pose') return k;
  }
  return null;
}

/** 角色的待机动画 key（美术 v4，只有正面），没有返回 null */
export function idleAnim(baseKey) { return manifest.anims[`${baseKey}_idle`] ? `${baseKey}_idle` : null; }

/** 角色的翻滚动画 key（美术 v4，侧面朝右，朝左镜像），没有返回 null */
export function rollAnim(baseKey) {
  for (const k of [`${baseKey}_roll_side`, `${baseKey}_roll`]) if (manifest.anims[k]) return k;
  return null;
}

/** 角色的死亡四帧 key（受击、倒下、躺地、灯灭，倒向画面右边，朝左镜像），没有返回 null */
export function deathAnim(baseKey) { return manifest.anims[`${baseKey}_death`] ? `${baseKey}_death` : null; }

/** 攻击帧第 i 帧的手心位置（帧内 0～1 坐标）：优先 config/anim.js 的 attackHands 手填值，其次脚本从洋红标记点读出的值；都没有返回 null */
export function attackHand(key, i) {
  return CONFIG.anim.attackHands?.[key]?.[i] || manifest.anims[key]?.hands?.[i] || null;
}

/** 动画的清单信息 { frames, fps, idleFrame, liftFrame, ... } */
export function animInfo(key) { return manifest.anims[key] || null; }

/** 清单里所有动画 key（调试用） */
export function animKeys() { return Object.keys(manifest.anims); }

/**
 * 清单里的音效信息 { url, kind, dur }，没有返回 null。
 * 音效不走 Phaser 的加载器（一个实例同时在放只有一路，脚步声要能叠），
 * 由 core/steps.js 拿 url 自己 fetch + decodeAudioData。
 */
export function audioInfo(key) { return manifest.audio?.[key] || null; }

/** 按前缀预热音效，清单是唯一来源，新增素材不用再维护一份加载列表。 */
export function audioKeys(prefix = '') { return Object.keys(manifest.audio || {}).filter((key) => key.startsWith(prefix)); }
