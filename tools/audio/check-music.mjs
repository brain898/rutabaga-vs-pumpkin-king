// 音乐自检：起 vite dev 服务器，用 Playwright 真跑一遍游戏，验证
//   1) 两首曲子都能解码成「无缝循环」的 AudioBuffer：两端没有静音，接缝没有跳变
//   2) 循环一圈的接缝处渲染出来没有任何空隙（离线渲染跨过循环点，逐 ms 看有没有掉到静音）
//   3) 普通战斗房放 battle、Boss 房放 boss，离开房间会淡出
//   4) 动态音乐：小怪贴到脸上时 playbackRate 升上去，怪没了会慢慢落回来
// 用法：node tools/audio/check-music.mjs          （需要 npx playwright install chromium）
//      加 --headed 看真实窗口。
// 如果 Chromium 装在别处，用环境变量 PLAYWRIGHT_BROWSERS_PATH 指过去。
import { createServer } from 'vite';
import { chromium } from 'playwright';

const headed = process.argv.includes('--headed');
const log = (...a) => console.log('[music]', ...a);
let ok = true;
const check = (cond, msg) => { log((cond ? 'OK  ' : 'FAIL') + ' ' + msg); if (!cond) ok = false; };

/** 依次试几种启动方式：默认（headless shell）→ 完整 Chromium */
async function launch() {
  // headless 下 Phaser 走 WebGL，要用软件光栅（和 tools/smoke-test.mjs 一样）
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const tries = [{ headless: !headed, channel: 'chromium', args }, { headless: !headed, args }];
  for (const opt of tries) {
    try { return await chromium.launch(opt); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
let lastErr = null;

const server = await createServer({ server: { port: 5199, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
log('dev 服务器：' + base);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text() + (m.location()?.url ? ' @ ' + m.location().url : '')); });
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', (r) => { if (r.status() >= 400) log('HTTP ' + r.status() + ' ' + r.url()); });

const sleep = (ms) => page.waitForTimeout(ms);
const state = () => page.evaluate(() => window.__dev.music.state());
const sceneKey = () => page.evaluate(() => window.__dev.scene());
/** 游戏内已经跑了多少秒（RoomScene.update 里累加的 dt）。headless 掉帧时游戏内时间比墙上时间走得慢，所以按它来等。 */
const gameTime = () => page.evaluate(() => window.__dev.run.stats.time);

/** 等游戏内时间前进 sec 秒（危险度平滑用的就是游戏内时间） */
async function advance(sec, timeout = 40000) {
  const t0 = await gameTime();
  await waitFor(async () => (await gameTime()) - t0 >= sec, timeout, `游戏内时间前进 ${sec} 秒`);
}

async function waitFor(fn, timeout = 15000, what = '条件') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = await fn();
    if (v) return v;
    await sleep(120);
  }
  throw new Error('等 ' + what + ' 超时');
}

/** 点标题画面的开始按钮（也顺便触发音频解锁） */
async function startGame(url) {
  await page.goto(url);
  await waitFor(async () => (await sceneKey()) === 'Title', 15000, '标题场景');
  const p = await page.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + (480 / 960) * c.width, y: c.top + (520 / 640) * c.height };
  });
  await page.mouse.click(p.x, p.y);
  await waitFor(async () => (await sceneKey()) === 'Room', 15000, '房间场景');
}

/** 在页面里量一段循环缓冲：两端静音、接缝跳变、最后一圈接缝处有没有空隙 */
const measure = (id) => page.evaluate(async (id) => {
  const buf = window.__dev.music.loopBuffer(id);
  if (!buf) return { error: '没有缓冲' };
  const sr = buf.sampleRate, n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1);
  const winRms = (from, len) => {
    let a = 0;
    for (let i = from; i < from + len; i++) a += (L[i] * L[i] + R[i] * R[i]) / 2;
    return Math.sqrt(a / len);
  };
  // 整首的中位窗口 RMS，用来判断两端 / 接缝有没有塌下去
  const hop = Math.round(sr * 0.005), rms = [];
  for (let s = 0; s + hop <= n; s += hop) rms.push(winRms(s, hop));
  const sorted = [...rms].sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1], p10 = sorted[Math.floor(sorted.length * 0.1)];
  // 相邻样本差的中位 / p99.9，用来判断接缝那个跳变算不算大
  const diffs = [];
  for (let i = 0; i + 1 < n; i += 7) diffs.push(Math.abs(L[i + 1] - L[i]));
  diffs.sort((a, b) => a - b);
  const medDiff = diffs[diffs.length >> 1], p999 = diffs[Math.floor(diffs.length * 0.999)];
  const seamJump = Math.max(Math.abs(L[0] - L[n - 1]), Math.abs(R[0] - R[n - 1]));

  // 离线渲染：从循环点前 0.2 秒开始播 0.4 秒，正好跨过接缝
  const oc = new OfflineAudioContext(2, Math.round(sr * 0.4), sr);
  const src = oc.createBufferSource();
  src.buffer = buf; src.loop = true; src.loopStart = 0; src.loopEnd = buf.duration;
  src.connect(oc.destination);
  src.start(0, buf.duration - 0.2);
  const out = await oc.startRendering();
  const oL = out.getChannelData(0), oR = out.getChannelData(1);
  const step = Math.round(sr * 0.001), seam = Math.round(sr * 0.2);
  let quietRun = 0, maxQuietRun = 0, minWin = 1;
  for (let s = 0; s + step <= out.length; s += step) {
    let a = 0;
    for (let i = s; i < s + step; i++) a += (oL[i] * oL[i] + oR[i] * oR[i]) / 2;
    const r = Math.sqrt(a / step);
    if (r < median * 0.05) { quietRun++; if (quietRun > maxQuietRun) maxQuietRun = quietRun; } else quietRun = 0;
    if (r < minWin) minWin = r;
  }
  const seamRms = (() => {
    let a = 0;
    const from = seam - Math.round(sr * 0.02), to = seam + Math.round(sr * 0.02);
    for (let i = from; i < to; i++) a += (oL[i] * oL[i] + oR[i] * oR[i]) / 2;
    return Math.sqrt(a / (to - from));
  })();
  return {
    sr, n, dur: +buf.duration.toFixed(3), info: buf.info,
    headRms: +winRms(0, hop * 4).toFixed(4), tailRms: +winRms(n - hop * 4, hop * 4).toFixed(4),
    medianRms: +median.toFixed(4), p10Rms: +p10.toFixed(4),
    seamJump: +seamJump.toFixed(5), medDiff: +medDiff.toFixed(5), p999Diff: +p999.toFixed(5),
    seamRms: +seamRms.toFixed(4), minWindowRms: +minWin.toFixed(5),
    maxQuietRunMs: maxQuietRun, renderedMs: Math.round((out.length / sr) * 1000),
  };
}, id);

try {
  // ---------- 普通战斗房 ----------
  await startGame(base + '?god=1');
  await waitFor(async () => (await state()).tracks.battle.ready, 20000, '战斗曲解码');
  await sleep(400);
  let s = await state();
  check(s.track === 'battle', `普通房间放的是 battle（当前 ${s.track}）`);
  check(s.loop === true, '用 AudioBufferSourceNode 的 loop 循环（采样级无缝）');
  check(Math.abs(s.loopEnd - s.tracks.battle.loopDur) < 0.001, `loopEnd 等于整段长度（${s.loopEnd}s）`);
  check(s.audio.state === 'running', `AudioContext 正在跑（${s.audio.state}，${s.audio.sampleRate}Hz）`);
  const t0 = s.audio.time;
  await sleep(400);
  check((await state()).audio.time > t0, '音频时钟在走（音乐确实在播，不是挂起状态）');
  check((s.tracks.battle.info?.trimmedStartMs ?? 0) < 60 && (s.tracks.battle.info?.trimmedEndMs ?? 0) < 60,
    `两端静音剪掉很少（头 ${s.tracks.battle.info?.trimmedStartMs}ms / 尾 ${s.tracks.battle.info?.trimmedEndMs}ms，说明原曲两头没有补偿静音）`);

  let m = await measure('battle');
  log('battle 量到的数据：' + JSON.stringify(m));
  check(m.tailRms > m.medianRms * 0.3 && m.headRms > m.medianRms * 0.3,
    `循环点两端都有声音（尾 ${m.tailRms} / 头 ${m.headRms} / 整首中位 ${m.medianRms}）`);
  check(m.seamJump <= m.p999Diff, `接缝跳变 ${m.seamJump} 不超过曲子内部相邻样本差 p99.9 = ${m.p999Diff}（听不出咔哒）`);
  check(m.maxQuietRunMs === 0,
    `跨过循环点离线渲染 400ms：没有任何 1ms 掉到静音的窗口（最安静窗口 RMS ${m.minWindowRms}），接缝附近 RMS ${m.seamRms}`);

  // ---------- 动态音乐：小怪靠近 ----------
  await page.evaluate(() => window.__dev.killAll());
  await advance(4.5);                       // 危险度的「退」是指数回落（release 1.6 秒），等它退干净
  const calm = await state();
  check(calm.danger < 0.12, `没有怪时危险度退回 ${calm.danger}`);
  check(Math.abs(calm.rate - 1) < 0.008, `没有怪时 playbackRate 回到原速 ${calm.rate}`);

  await page.evaluate(() => {
    const c = window.__dev.ctx();
    window.__dev.spawn('skel', 1);
    const e = c.enemies[c.enemies.length - 1];
    e.body.x = c.player.x + 90; e.body.y = c.player.y;   // 把小怪挪到几乎贴脸
    e.spawnT = 0; e.state = 'idle';
  });
  await advance(0.9);
  const near = await state();
  check(near.danger > 0.6, `小怪贴脸时危险度升到 ${near.danger}（原本 ${calm.danger}）`);
  check(near.rate > calm.rate + 0.03, `playbackRate 跟着升：${calm.rate} → ${near.rate}（playbackRate 同时改速度和音高）`);
  check(near.rate <= 1.061, `升幅是「一点点」：最高 ${near.rate}（配置上限 1.06）`);

  await page.evaluate(() => window.__dev.killAll());
  await advance(0.35);
  const mid = await state();
  await advance(2.4);
  const far = await state();
  check(mid.danger > 0.5 && far.danger < mid.danger * 0.5,
    `怪没了之后危险度是慢慢退的（0.35s 时还有 ${mid.danger}，2.8s 后 ${far.danger}），不是一下跳回去`);

  // ---------- 结算画面没有战斗音乐 ----------
  await page.evaluate(() => {
    const c = window.__dev.ctx();
    c.player.body.x = 480; c.player.body.y = 80;   // 清场后走到门口 → 进结算
  });
  await waitFor(async () => (await sceneKey()) === 'Reward', 8000, '结算画面');
  await sleep(300);
  s = await state();
  check(s.track === null, `结算画面音乐已淡出（track = ${s.track}）`);
  const clickGame = async (x, y) => {
    const p = await page.evaluate(([x, y]) => {
      const c = document.querySelector('canvas').getBoundingClientRect();
      return { x: c.left + (x / 960) * c.width, y: c.top + (y / 640) * c.height };
    }, [x, y]);
    await page.mouse.click(p.x, p.y);
  };
  await clickGame(115, 265);      // 选第一张卡
  await sleep(200);
  await clickGame(480, 580);      // Continue
  await waitFor(async () => (await sceneKey()) === 'Room', 8000, '下一个房间');
  await waitFor(async () => (await state()).track === 'battle', 5000, '下一间重新放 battle');
  check(true, '进下一间战斗房会重新淡入 battle');

  // ---------- 切场景 ----------
  await page.goto(base + '?room=9&god=1');
  await waitFor(async () => (await sceneKey()) === 'Room', 15000, 'Boss 房');
  await page.mouse.click(700, 500);   // 第一次交互解锁音频
  await waitFor(async () => (await state()).tracks.boss.ready, 20000, 'Boss 曲解码');
  await waitFor(async () => (await state()).track === 'boss', 8000, 'Boss 曲开播');
  s = await state();
  check(s.track === 'boss', `Boss 房放的是 boss（当前 ${s.track}）`);
  const mb = await measure('boss');
  log('boss 量到的数据：' + JSON.stringify(mb));
  check(mb.tailRms > mb.medianRms * 0.3 && mb.headRms > mb.medianRms * 0.3, `Boss 曲循环点两端都有声音（尾 ${mb.tailRms} / 头 ${mb.headRms}）`);
  check(mb.seamJump <= mb.p999Diff, `Boss 曲接缝跳变 ${mb.seamJump} ≤ p99.9 = ${mb.p999Diff}`);
  check(mb.maxQuietRunMs === 0, `Boss 曲跨循环点渲染没有空隙（最安静窗口 RMS ${mb.minWindowRms}）`);

  // 离开房间（清场进通关画面）→ 音乐停下
  await page.evaluate(() => window.__dev.killAll());
  await waitFor(async () => (await sceneKey()) === 'Victory', 12000, '通关画面');
  await sleep(700);
  s = await state();
  check(s.track === null, `离开房间后音乐停了（track = ${s.track}）`);
} catch (e) {
  ok = false;
  log('FAIL ' + e.message);
}

// 浏览器自己会去要 /favicon.ico，仓库里没有这个文件（跟音乐无关），忽略掉
const real = errors.filter((e) => !/favicon\.ico/.test(e));
check(real.length === 0, '控制台没有报错' + (real.length ? '：\n  ' + real.join('\n  ') : ''));
await browser.close();
await server.close();
log(ok ? '全部通过' : '有失败项');
process.exit(ok ? 0 : 1);
