// 特效帧动画（美术 v4）：爆炸、命中火花、尘土、南瓜碎裂。素材见 tools/build-assets.mjs 的 FX，清单里 kind = 'fx'。
// 播一次就销毁。清单里没有这个特效时返回 null，调用方保留原来的代码特效当后备。
import { animInfo } from './assets.js';
import { DEPTH } from './actor-view.js';

/** 特效默认深度：压在夜色层上面（亮的东西不被夜色压暗），在 HUD、伤害数字下面。
 *  用函数而不是常量：actor-view.js 也引用本文件，模块加载时 DEPTH 可能还没初始化 */
export const fxDepth = () => DEPTH.hud - 150;

/**
 * 在 (x, y) 播一个特效。size：显示时的长边（像素）。
 * o.depth 深度（默认 fxDepth()）；o.rot 旋转（弧度）；o.flip 水平镜像；o.alpha 透明度；o.origin [ox, oy]（默认中心）；o.speed 播放速度倍率
 */
export function playFx(scene, key, x, y, size, o = {}) {
  const info = animInfo(key);
  if (!info || !scene.anims.exists(key)) return null;
  const [ox, oy] = o.origin || [0.5, 0.5];
  const s = scene.add.sprite(x, y, key, 0).setOrigin(ox, oy).setDepth(o.depth ?? fxDepth())
    .setScale(size / Math.max(info.frameWidth, info.frameHeight)).setRotation(o.rot || 0).setFlipX(!!o.flip).setAlpha(o.alpha ?? 1);
  s.play({ key, timeScale: o.speed || 1 });
  s.once('animationcomplete', () => s.destroy());
  return s;
}
