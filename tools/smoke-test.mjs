// 冒烟测试：起一个 vite preview（用 dist/），用 Playwright 真实操作一遍主流程并截图。
// 用法：npm run build && npm run smoke [-- --headed]
// 截图存到 tools/test/shots/（不进 git）。任何一步失败或控制台有报错，退出码为 1。
//
// 流程：标题 → 开始 → 移动 → 挥剑打怪直到清场 → 弹出选卡 → 门打开 → 走进一扇门 → 下一个房间 → 翻滚 → 宝箱房 → 老虎机房 → 午夜
//       → 死亡（把血设成 1 让怪打）→ GAME OVER → 回标题；最后用 ?boss=1 跳到 Boss 房验证通关画面。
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

// Trace only decoded footstep files. Other effects are now also short WAV samples.
await page.addInitScript(() => {
  window.__steps = 0;
  const raw = new WeakSet(), decoded = new WeakSet();
  const read = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () {
    const data = await read.call(this);
    if (/\/step_(dirt|stone)_\d+\.wav(?:\?|$)/.test(this.url)) raw.add(data);
    return data;
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = function (data, ...args) {
    const done = decode.call(this, data, ...args);
    if (raw.has(data)) done.then(buf => decoded.add(buf), () => {});
    return done;
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const result = start.apply(this, args);
    if (decoded.has(this.buffer)) window.__steps++;
    return result;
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
// 大改造第一期：每关第一间先放章节字卡、首领房先放登场对白，都是叠在房间上面的场景。按空格关掉，回到房间
async function dismissStory() {
  await sleep(300);
  for (let i = 0; i < 30; i++) {
    const k = await sceneKey();
    if (!['Chapter', 'Dialogue', 'Map'].includes(k)) break;
    await sleep(k === 'Chapter' ? 800 : 200);
    await page.keyboard.press('Space');
    await sleep(250);
  }
  await waitScene('Room');
}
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
  let last = null, stuckT = 0, detour = 0, side = 'a';
  while (Date.now() - t0 < maxSec * 1000) {
    if (until && (await until())) break;
    const s = await state();
    if (!s) break;
    const dx = x - s.p.x, dy = y - s.p.y;
    if (Math.hypot(dx, dy) < 10) break;
    // 卡在障碍物上 0.4 秒没动：横着绕 0.5 秒（主要方向是竖的就左右绕，横的就上下绕）
    if (last && Math.hypot(s.p.x - last.x, s.p.y - last.y) < 2) stuckT += 50; else stuckT = 0;
    last = s.p;
    if (stuckT > 400 && detour <= 0) { detour = 500; side = Math.abs(dy) > Math.abs(dx) ? (Math.random() < 0.5 ? 'a' : 'd') : (Math.random() < 0.5 ? 'w' : 's'); }
    const keys = [];
    if (detour > 0) { keys.push(side); detour -= 50; }
    else {
      if (dx > 6) keys.push('d'); if (dx < -6) keys.push('a');
      if (dy > 6) keys.push('s'); if (dy < -6) keys.push('w');
    }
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
  // 第一次开始先放开场故事：看一页，按 ESC 跳过（左键一直按着，进房间后照样不该出手）
  await waitScene('Intro');
  await sleep(2200);
  await shot('01b-intro');
  // 中文字幕一个字顶英文好几个字母，2.2 秒打出来的字数少，门槛按中文算
  check(await evalDev(() => window.__dev.game.scene.getScene('Intro').children.list.some((o) => o.type === 'Text' && o.text.length > 4)), '开场故事有旁白字幕');
  await page.keyboard.press('Escape');
  await waitScene('Room');
  await dismissStory();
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
  await evalDev(() => { window.__steps = 0; });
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
  check(steps > 0, `走路有脚步声（移动期间播放了 ${steps} 声）`);
  await shot('03-moved');

  // 3. 打怪
  log('房间 1 的怪：', s1.enemies.map((e) => e.type).join(', '));
  const cleared = await fightRoom(90, '04-fighting');
  check(cleared, '挥剑清场');
  await sleep(400);
  await shot('05-cleared-gate-open');
  const pk = (await state()).pumpkins;
  log('南瓜数：', pk);

  // 4. 清场后自动弹出卡牌三选一（叠在房间上面），选完开门
  await waitScene('Reward');
  await sleep(500);
  await shot('06-reward');
  // 先选第一张，再改选第三张（选中可以改），点 Continue 后才生效
  await clickGame(300, 265);
  await sleep(200);
  await clickGame(660, 265);
  await sleep(300);
  const before = await evalDev(() => window.__dev.run.cards.length);
  await shot('07-card-picked');
  const picked = await evalDev(() => window.__dev.game.scene.getScene('Reward').rewardUI?.picked);
  check(before === 0 && picked === 2, `选卡可以改选：先点第 1 张再点第 3 张，选中第 3 张（picked = ${picked}），确认前未生效`);
  await clickGame(480, 580);
  await waitScene('Room');
  const cards = await evalDev(() => window.__dev.run.cards.length);
  check(cards === 1, '点 Continue 后加上一张卡');
  await sleep(700);
  await shot('05-cleared-gate-open');
  // 分岔门：读出每扇门在哪面墙、通向什么
  const doors = await evalDev(() => { const r = window.__dev.ctx().room; const out = []; for (let i = 0; r.door(i); i++) out.push({ wall: r.door(i).wall, type: r.door(i).node.type }); return out; });
  log('门：', doors.map((d) => `${d.wall}→${d.type}`).join(', '));
  check(doors.length >= 1, `开了 ${doors.length} 扇门`);
  const target = doors.find((d) => d.wall === 'top') || doors[0];
  const goal = { top: [480, 30], left: [10, 336], right: [950, 336] }[target.wall];
  // 先走到门前一格，再直走进去（侧门要先对齐高度）
  if (target.wall !== 'top') await walkTo(target.wall === 'left' ? 120 : 840, 336, 10);
  // 上方门正前方可能刷一根灯柱，直线会被挡住：先绕到左上再斜着进门
  else await walkTo(390, 110, 12);
  await walkTo(goal[0], goal[1], 15, async () => (await evalDev(() => window.__dev.run.roomIndex)) !== 0);
  await sleep(900);
  const room2 = await evalDev(() => ({ i: window.__dev.run.roomIndex, type: window.__dev.run.node.type, entry: window.__dev.run.node.entry }));
  check(room2.i === 1 && room2.type === target.type, `走进 ${target.wall} 门，进入下一间（roomIndex = ${room2.i}，${room2.type}，从 ${room2.entry} 进）`);
  await shot('08-room2');

  // 闪避翻滚：按空格，0.1 秒内处于无敌、位置往前冲
  const r0 = await state();
  const dirKey = r0.p.x > 480 ? 'a' : 'd';
  await setKeys([dirKey]);
  await page.keyboard.press('Space');
  // 软件渲染只有 10 帧左右，按下后可能还没跑到下一帧，轮询等翻滚开始而不是死等 60ms
  let roll = { started: false, inv: false };
  for (let i = 0; i < 30 && !roll.started; i++) {
    await sleep(20);
    roll = await evalDev(() => { const p = window.__dev.ctx().player; return { started: p.rolling || p.dodgeCd > 0, inv: p.dodgeInv > 0 || p.rolling }; });
  }
  for (let i = 0; i < 40 && (await evalDev(() => window.__dev.ctx().player.rolling)); i++) await sleep(20);
  await setKeys([]);
  const r1 = await state();
  check(roll.started && roll.inv && Math.abs(r1.p.x - r0.p.x) > 60, `空格翻滚：翻滚中无敌，x ${r0.p.x | 0} → ${r1.p.x | 0}`);

  // 宝箱房：两把武器，碰一下拿走一把
  await evalDev(() => window.__dev.goto('treasure'));
  await sleep(900);
  await shot('08b-treasure');
  const stand = await evalDev(() => { const st = window.__dev.ctx().room.special.stands[0]; return { x: st.x, y: st.y, id: st.w.id }; });
  await walkTo(stand.x, stand.y - 8, 8, async () => (await evalDev(() => window.__dev.run.weapons.filter(Boolean).length)) > 1);
  const ws = await evalDev(() => window.__dev.run.weapons.map((w) => w && w.id));
  check(ws.includes(stand.id), `宝箱房拿到 ${stand.id}（武器栏 ${ws.join('/')}）`);

  // 老虎机房：走过去按 E 打开老虎机，Leave 关掉
  await evalDev(() => { window.__dev.run.addPumpkins(6); window.__dev.goto('slots'); });
  await sleep(900);
  await walkTo(480, 400, 8);
  await page.keyboard.press('e');
  await waitScene('Reward');
  await sleep(300);
  await clickGame(370, 588);
  await sleep(2200);
  await shot('08c-slots');
  const spun = await evalDev(() => window.__dev.run.slotCount);
  check(spun === 1, `老虎机能拉（slotCount = ${spun}）`);
  // 抽中第三把武器、两栏都满时会弹「替换哪一把」，点放弃
  if (await evalDev(() => window.__dev.game.scene.getScene('Reward').rewardUI?.pending)) { await clickGame(480, 420); await sleep(300); }
  await clickGame(600, 588);
  await waitScene('Room');
  check(true, '老虎机房：按 E 打开，Leave 回到房间');

  // 午夜（午夜模式才有时钟）：拨到还差 1 秒，进一间战斗房，时钟到点后怪狂暴
  await evalDev(() => { window.__dev.run.mode = 'midnight'; window.__dev.goto('combat'); });
  await sleep(700);
  await evalDev(() => window.__dev.midnight());
  // 时钟按游戏时间走（每帧最多 0.05 秒），软件渲染帧率低时现实时间要更久，所以轮询而不是死等 1.6 秒
  for (let i = 0; i < 40 && !(await evalDev(() => window.__dev.run.clock.midnight)); i++) await sleep(200);
  await sleep(400);
  const mid = await evalDev(() => ({ m: window.__dev.run.clock.midnight, rage: window.__dev.ctx().enemies.filter((e) => e.alive).every((e) => e.enraged) }));
  await shot('08d-midnight');
  check(mid.m && mid.rage, `午夜时钟到点，怪全部狂暴（midnight = ${mid.m}）`);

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
  await sleep(1800); // 11/05 新死亡画面：按钮 1.2 秒后淡入，「回到地窖」在右边
  await shot('09-gameover');
  check(true, '主角死亡 → GAME OVER');
  await clickGame(620, 520);
  await waitScene('Cellar');
  check(true, '返回地窖营地');
  await evalDev(() => { window.__dev.run.mode = 'normal'; });

  // 6. Boss 房 → 通关画面
  await page.goto(base + '?boss=1&god=1');
  for (let i = 0; i < 100 && !['Room', 'Dialogue'].includes(await sceneKey()); i++) await sleep(150);
  await dismissStory();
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
