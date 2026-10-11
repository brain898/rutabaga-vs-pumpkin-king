// 冒烟测试：起一个 vite preview（用 dist/），用 Playwright 真实操作一遍主流程并截图。
// 用法：npm run build && npm run smoke [-- --headed]
// 截图存到 tools/test/shots/（不进 git）。任何一步失败或控制台有报错，退出码为 1。
//
// 流程：标题 → 开始 → 移动 → 挥剑打怪直到清场 → 门打开 → 走进门 → 结算选卡 → 下一个房间
//       → 死亡（把血设成 1 让怪打）→ GAME OVER → 回标题；最后用 ?room=9 跳到 Boss 房验证通关画面。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(ROOT, 'tools/test/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const headed = process.argv.includes('--headed');

const server = await preview({ root: ROOT, preview: { port: 4173, strictPort: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ headless: !headed, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));

// 数一下走路脚步声：脚步是「直接接到 GainNode 上的短素材」（武器音效是先过滤波器的合成音）
await page.addInitScript(() => {
  window.__steps = 0;
  const link = new WeakMap();
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dst, ...rest) {
    if (this instanceof AudioBufferSourceNode) link.set(this, dst);
    return origConnect.apply(this, [dst, ...rest]);
  };
  const origStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) {
    const dst = link.get(this), dur = this.buffer ? this.buffer.duration : 0;
    if (dst instanceof GainNode && dur > 0 && dur < 0.35) window.__steps++;
    return origStart.apply(this, a);
  };
});

const log = (...a) => console.log('[smoke]', ...a);
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const sleep = (ms) => page.waitForTimeout(ms);
const evalDev = (fn, arg) => page.evaluate(fn, arg);
const sceneKey = () => evalDev(() => window.__dev?.scene());
async function waitScene(key, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if ((await sceneKey()) === key) return true; await sleep(100); }
  throw new Error(`等待场景 ${key} 超时，当前 ${await sceneKey()}`);
}
// 画面坐标 → 页面坐标（画布是 FIT 缩放居中的）
async function toPage(x, y) {
  return evalDev(([x, y]) => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + (x / 960) * c.width, y: c.top + (y / 640) * c.height };
  }, [x, y]);
}
async function clickGame(x, y) { const p = await toPage(x, y); await page.mouse.click(p.x, p.y); }
const held = new Set();
async function setKeys(want) {
  for (const k of ['w', 'a', 's', 'd']) {
    if (want.includes(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
    if (!want.includes(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
  }
}
const state = () => evalDev(() => {
  const c = window.__dev.ctx();
  if (!c) return null;
  return {
    p: { x: c.player.x, y: c.player.y, dead: c.player.dead },
    enemies: c.enemies.filter((e) => e.alive).map((e) => ({ x: e.x, y: e.y, hp: e.hp, type: e.type })),
    hp: window.__dev.run.hp, pumpkins: window.__dev.run.pumpkins,
  };
});

/** 自动打一个房间：走近最近的怪，鼠标对准它按住左键 */
async function fightRoom(maxSec = 90, shotMid) {
  const t0 = Date.now();
  let mouseDown = false, midTaken = false;
  while (Date.now() - t0 < maxSec * 1000) {
    const s = await state();
    if (!s || !s.enemies.length) break;
    const e = s.enemies.reduce((a, b) => (Math.hypot(a.x - s.p.x, a.y - s.p.y) < Math.hypot(b.x - s.p.x, b.y - s.p.y) ? a : b));
    const dx = e.x - s.p.x, dy = e.y - s.p.y, d = Math.hypot(dx, dy);
    const keys = [];
    if (d > 80) {
      if (dx > 20) keys.push('d'); if (dx < -20) keys.push('a');
      if (dy > 20) keys.push('s'); if (dy < -20) keys.push('w');
    }
    await setKeys(keys);
    const mp = await toPage(e.x, e.y);
    await page.mouse.move(mp.x, mp.y);
    if (d < 160 && !mouseDown) { await page.mouse.down(); mouseDown = true; }
    if (d >= 160 && mouseDown) { await page.mouse.up(); mouseDown = false; }
    if (shotMid && !midTaken && d < 120 && Date.now() - t0 > 1500) { await shot(shotMid); midTaken = true; }
    await sleep(60);
  }
  if (mouseDown) await page.mouse.up();
  await setKeys([]);
  return (await state())?.enemies.length === 0;
}

async function walkTo(x, y, maxSec = 15, until) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxSec * 1000) {
    if (until && (await until())) break;
    const s = await state();
    if (!s) break;
    const dx = x - s.p.x, dy = y - s.p.y;
    if (Math.hypot(dx, dy) < 10) break;
    const keys = [];
    if (dx > 6) keys.push('d'); if (dx < -6) keys.push('a');
    if (dy > 6) keys.push('s'); if (dy < -6) keys.push('w');
    await setKeys(keys);
    await sleep(50);
  }
  await setKeys([]);
}

let ok = true;
const check = (cond, msg) => { log((cond ? 'OK  ' : 'FAIL') + ' ' + msg); if (!cond) ok = false; };

try {
  // 1. 标题
  await page.goto(base + '?god=1');
  await waitScene('Title');
  await sleep(500);
  await shot('01-title');
  // 按住「开始」不放直接进房间：点按钮走 pointerdown，那一刻左键还按着，新场景不该拿它当攻击输入
  const startP = await toPage(480, 520);
  await page.mouse.move(startP.x, startP.y);
  await page.mouse.down();
  await waitScene('Room');
  await sleep(350);
  const autoAtk = await evalDev(() => {
    const w = window.__dev.ctx()?.player?.weapon;
    return w ? { swung: !!w.chain, cd: Number((w.cd ?? 0).toFixed(3)) } : null;
  });
  check(autoAtk && !autoAtk.swung && autoAtk.cd <= 0, `进房间时左键还按着也不会自动攻击（swung ${autoAtk?.swung}，cd ${autoAtk?.cd}）`);
  await sleep(400); // 一直按着也不该出手
  const stillHeld = await evalDev(() => !!window.__dev.ctx()?.player?.weapon?.chain);
  check(!stillHeld, '一直按住不放也不会自动出手');
  await page.mouse.up();
  await sleep(100);
  await page.mouse.down(); // 松开后重新按下：正常攻击
  await sleep(250);
  const manualAtk = await evalDev(() => !!window.__dev.ctx()?.player?.weapon?.chain);
  check(manualAtk, '松开后重新按下能正常出手');
  await page.mouse.up();
  await sleep(700);
  await shot('02-room1');
  const anims = await evalDev(() => window.__dev.anims());
  log('清单里的动画：', anims.length ? anims.join(', ') : '（无，全部单图 + 弹跳）');

  // 2. 移动（同时检查动画：清单里有 hero_walk 就该在播走路动画，没有就是单图 + 弹跳）
  const s0 = await state();
  await setKeys(['d']); await sleep(400);
  const view = await evalDev(() => {
    const v = window.__dev.ctx().player.view;
    return { playing: v.sprite.anims.isPlaying, anim: v.sprite.anims.currentAnim?.key || null, texture: v.sprite.texture.key, y: v.sprite.y, flip: v.sprite.flipX };
  });
  await sleep(37);
  const viewY2 = await evalDev(() => window.__dev.ctx().player.view.sprite.y);
  // 有侧面动画时横着走播侧面，没有就播正面
  const sideAnim = anims.includes('hero_walk_side') ? 'hero_walk_side' : 'hero_walk';
  if (anims.includes('hero_walk')) check(view.playing && view.anim === sideAnim, `向右走时播放走路动画（${view.anim}）`);
  else check(!view.playing && view.texture === 'hero' && view.y !== viewY2, `没有动画：单图 + 弹跳（贴图 ${view.texture}，y ${view.y.toFixed(1)} → ${viewY2.toFixed(1)}）`);
  await shot('03a-walking');
  await setKeys(['a']); await sleep(250);
  const flipLeft = await evalDev(() => window.__dev.ctx().player.view.sprite.flipX);
  check(flipLeft !== view.flip, '朝左走时水平翻转');
  await setKeys(['w']); await sleep(300);
  const upAnim = await evalDev(() => window.__dev.ctx().player.view.sprite.anims.currentAnim?.key || null);
  if (anims.includes('hero_walk')) {
    const want = anims.includes('hero_walk_up') ? 'hero_walk_up' : 'hero_walk';
    check(upAnim === want, `向上走时播放 ${want}（实际 ${upAnim}）`);
  }
  await setKeys([]);
  await sleep(200);
  const idle = await evalDev(() => { const v = window.__dev.ctx().player.view; return { playing: v.sprite.anims.isPlaying, texture: v.sprite.texture.key, dir: v.dir }; });
  // 站着时朝向鼠标：正面用单图，背面、侧面有动画就用那条动画的站立帧
  const idleOk = idle.dir === 'down' || !anims.includes('hero_walk_' + idle.dir) ? idle.texture === 'hero' : idle.texture === 'hero_walk_' + idle.dir;
  check(!idle.playing && idleOk, `站着不动时停在站立帧（朝向 ${idle.dir}，贴图 ${idle.texture}）`);
  const s1 = await state();
  check(Math.hypot(s1.p.x - s0.p.x, s1.p.y - s0.p.y) > 60, `WASD 移动：(${s0.p.x | 0},${s0.p.y | 0}) → (${s1.p.x | 0},${s1.p.y | 0})`);
  // 上面走了大约 1 秒，脚步声应该响过几次（没声音说明落脚事件或素材加载断了）
  const steps = await evalDev(() => window.__steps);
  check(steps > 0, `走路有脚步声（这一秒响了 ${steps} 声）`);
  await shot('03-moved');

  // 3. 打怪
  log('房间 1 的怪：', s1.enemies.map((e) => e.type).join(', '));
  const cleared = await fightRoom(90, '04-fighting');
  check(cleared, '挥剑清场');
  await sleep(400);
  await shot('05-cleared-gate-open');
  const pk = (await state()).pumpkins;
  log('南瓜数：', pk);

  // 4. 走进门
  await walkTo(480, 40, 15, async () => (await sceneKey()) !== 'Room');
  await waitScene('Reward');
  await sleep(400);
  await shot('06-reward');
  // 先选第一张，再改选第三张（选中可以改），点 Continue 后才生效
  await clickGame(115, 265);
  await sleep(200);
  await clickGame(465, 265);
  await sleep(300);
  const before = await evalDev(() => window.__dev.run.cards.length);
  await shot('07-card-picked');
  const picked = await evalDev(() => window.__dev.game.scene.getScene('Reward').rewardUI?.picked);
  check(before === 0 && picked === 2, `选卡可以改选：先点第 1 张再点第 3 张，选中第 3 张（picked = ${picked}），确认前未生效`);
  await clickGame(480, 580);
  await waitScene('Room');
  const cards = await evalDev(() => window.__dev.run.cards.length);
  check(cards === 1, '点 Continue 后加上一张卡');
  await sleep(900);
  const room2 = await evalDev(() => window.__dev.run.roomIndex);
  check(room2 === 1, `进入下一个房间（roomIndex = ${room2}）`);
  await shot('08-room2');

  // 武器栏：拿第二把武器、按 1 切回
  await evalDev(() => window.__dev.give('axe'));
  await sleep(200);
  const w1 = await evalDev(() => ({ w: window.__dev.run.weapons.map((x) => x && x.id), a: window.__dev.run.activeSlot }));
  await page.keyboard.press('1');
  await sleep(150);
  const a2 = await evalDev(() => window.__dev.run.activeSlot);
  check(w1.w[1] === 'axe' && w1.a === 1 && a2 === 0, `武器栏：拿到第二把 ${w1.w.join('/')}，按 1 切回第一栏`);

  // 5. 死亡：关掉无敌，血设成 1，站着让怪打
  await evalDev(() => { window.__dev.run.god = false; window.__dev.run.hp = 1; });
  const tDie = Date.now();
  while (Date.now() - tDie < 30000 && (await sceneKey()) === 'Room') {
    const s = await state();
    if (s && s.enemies.length && !s.p.dead) {
      const e = s.enemies[0];
      const dx = e.x - s.p.x, dy = e.y - s.p.y;
      await setKeys([dx > 20 ? 'd' : dx < -20 ? 'a' : '', dy > 20 ? 's' : dy < -20 ? 'w' : ''].filter(Boolean));
    }
    await sleep(80);
  }
  await setKeys([]);
  await waitScene('GameOver');
  await sleep(300);
  await shot('09-gameover');
  check(true, '主角死亡 → GAME OVER');
  await clickGame(480, 430);
  await waitScene('Title');
  check(true, '返回标题');

  // 6. Boss 房 → 通关画面
  await page.goto(base + '?room=9&god=1');
  await waitScene('Room');
  await sleep(1200);
  await shot('10-boss-room');
  await evalDev(() => window.__dev.killAll());
  await waitScene('Victory');
  await sleep(3200);
  await shot('11-victory');
  check(true, 'Boss 房清场 → VICTORY');
} catch (e) {
  ok = false;
  log('FAIL', e.message);
  await shot('99-failure').catch(() => {});
}

check(errors.length === 0, `控制台没有报错${errors.length ? '：\n  ' + errors.join('\n  ') : ''}`);
await browser.close();
server.httpServer.close();
log(ok ? '全部通过' : '有失败项', '截图：' + SHOTS);
process.exit(ok ? 0 : 1);
