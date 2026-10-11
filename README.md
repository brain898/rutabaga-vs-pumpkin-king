# Rutabaga vs. the Pumpkin King

Ultimate AI-Powered Game Jam #5 参赛作品（72 小时，主题 PUMPKIN + RUTABAGA）。以撒式俯视房间肉鸽：芜菁甘蓝灯笼人打南瓜头小怪，3 关、每关 4 间房，每清完一间选一扇门（战斗 / 精英 / 宝箱 / 老虎机），赶在午夜前打完，最后打南瓜王。

技术栈：Phaser 3.90 + Vite + 纯 JavaScript。

## 下载和运行

需要先装 [Node.js](https://nodejs.org/)（20 以上，推荐 LTS）和 Git。

```bash
git clone https://github.com/brain898/rutabaga-vs-pumpkin-king.git
cd rutabaga-vs-pumpkin-king
npm install
npm run dev
```

浏览器打开终端里显示的地址（一般是 http://localhost:5173）。

更新到最新版：在项目目录里 `git pull`，如果 `package.json` 变了再 `npm install`。

## 操作

WASD 移动，鼠标瞄准，左键攻击（长剑按住是三连击），空格翻滚（短暂无敌），右键投掷（斧头），滚轮或 1、2 切换武器，E 使用（老虎机），M 开关声音。

背景音乐：把 `music_field.mp3`（战斗循环）和 `music_boss.mp3`（Boss）放进 `public/audio/` 就会自动播放，没有就静音。

## 试玩找 bug 用的网址参数

| 参数 | 作用 |
|---|---|
| `?level=2` | 直接从第 2 关第 1 间开始（1～3） |
| `?boss=1` | 直接进 Boss 房 |
| `?god=1` | 不掉血 |
| `?debug=1` | 显示碰撞框 |

可以组合，例如 http://localhost:5173/?boss=1&god=1 。

浏览器控制台（F12）里有 `__dev`：`__dev.killAll()` 清掉当前房间的怪，`__dev.give('axe')` 拿一把武器，`__dev.run.addPumpkins(20)` 加南瓜，`__dev.goto('treasure')` 直接进一间宝箱房（还有 combat / elite / slots / guard / boss），`__dev.midnight()` 把午夜时钟拨到最后 1 秒，`__dev.perk('jack')` 拿一张行为卡。

## 调数值

数值都在 `src/config/`。用[数值测试机](https://pumpkin-tuner.pages.dev)调好后，点「导出数值文本」，把整段粘贴到 `src/config/tuner-paste.js` 的反引号里，保存后刷新游戏就生效。

## 打包

```bash
npm run build    # 输出到 dist/，压成 zip 就能传 itch.io
npm run smoke    # 自动玩一遍主流程并截图（第一次要先 npx playwright install chromium）
```

## 给开发者

- 模块分工、接口、事件、坐标约定：`docs/接口约定.md`
- 各模块的任务说明：`docs/子agent任务卡.md`
- 游戏素材已经处理好放在 `public/assets/`，直接能玩。`npm run assets` 需要本仓库外的原始素材目录（`../../03-素材/`），只有主开发机器上能跑。
