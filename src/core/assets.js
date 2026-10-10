// 素材加载：按 public/assets/manifest.json 加载（由 tools/build-assets.mjs 生成）。
// 清单里有什么就加载什么；代码里引用了清单里没有的 key，会自动换成一个占位图，不会崩。

let manifest = { images: {}, anims: {} };
const MISSING = '__missing';

/** 第一步：在 Boot 场景 preload 里调用，先加载清单，清单加载完自动排队加载所有图片 */
export function loadManifestAndAssets(scene) {
  scene.load.json('manifest', 'assets/manifest.json');
  scene.load.once('filecomplete-json-manifest', (key, type, data) => {
    manifest = data || manifest;
    for (const [k, v] of Object.entries(manifest.images)) scene.load.image(k, v.url);
    for (const [k, v] of Object.entries(manifest.anims)) {
      scene.load.spritesheet(k, v.url, { frameWidth: v.frameWidth, frameHeight: v.frameHeight });
    }
  });
}

/** 第二步：在 Boot 场景 create 里调用，注册动画和占位图 */
export function registerAnims(scene) {
  for (const [k, v] of Object.entries(manifest.anims)) {
    if (scene.anims.exists(k)) continue;
    scene.anims.create({ key: k, frames: scene.anims.generateFrameNumbers(k, { start: 0, end: v.frames - 1 }), frameRate: v.fps, repeat: -1 });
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

/** 角色 baseKey 的走路动画 key（清单里有 `${baseKey}_walk` 才返回），没有返回 null */
export function walkAnim(baseKey, variant = '') {
  const k = `${baseKey}_walk${variant ? '_' + variant : ''}`;
  return manifest.anims[k] ? k : null;
}

/** 清单里所有动画 key（调试用） */
export function animKeys() { return Object.keys(manifest.anims); }
