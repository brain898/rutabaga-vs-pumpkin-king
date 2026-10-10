// 高分辨率渲染：每个场景 create 开头调用 setupCamera(this)，逻辑坐标保持 960×640。
// 文字要清晰，样式里加 resolution: RENDER_SCALE（ui/style.js 的 text() 和 core/fx.js 已经加了）。
import { GAME_W, GAME_H, RENDER_SCALE } from '../config/index.js';

export function setupCamera(scene) {
  scene.cameras.main.setZoom(RENDER_SCALE).centerOn(GAME_W / 2, GAME_H / 2);
}

export { RENDER_SCALE };
