// 坐标和单位。数值测试机和设计文档的距离单位都是「格」，游戏里统一换算成像素。
// 测试机里 1 格 = 60 像素，游戏里 1 格 = 64 像素；配置里只写「格」，换算只在这里做。

/** 1 格 = 64 像素 */
export const CELL = 64;
/** 房间 15×10 格 */
export const ROOM_COLS = 15;
export const ROOM_ROWS = 10;
/** 画面分辨率 = 房间大小 960×640（3:2，和地面图比例一致） */
export const GAME_W = CELL * ROOM_COLS;
export const GAME_H = CELL * ROOM_ROWS;

/** 格 → 像素 */
export const cells = (n) => n * CELL;
/** 像素 → 格 */
export const toCells = (px) => px / CELL;

/**
 * 渲染倍率：游戏逻辑坐标始终是 960×640，但画布按 2 倍（1920×1280）渲染，摄像机放大 2 倍，
 * 这样网页放大显示时不会糊。素材按物理像素准备（例如 1 格在屏幕上是 128 物理像素）。
 */
export const RENDER_SCALE = 2;
