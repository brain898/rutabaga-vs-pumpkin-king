// 用真实 Chromium 的 WebAudio 离线渲染量电平，再验证实时素材播放、M 键及失败兜底。
// node tools/audio/check-sfx.mjs [--calibrate]；校准只更新 config/audio.js 的 samples 音量。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = await createServer({ root: ROOT, server: { port: 5201, strictPort: false, hmr: false } });
await server.listen();
let browser;
const checks = [], errors = [];
const check = (ok, message) => { checks.push({ ok: !!ok, message }); console.log(`[sfx] ${ok ? 'OK' : 'FAIL'} ${message}`); };
try {
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  let releaseCold;
  const coldGate = new Promise((resolve) => { releaseCold = resolve; });
  await page.route('**/sfx_hurt_player.wav', async (route) => { await coldGate; await route.continue(); });
  await page.addInitScript(() => {
    localStorage.setItem('rutabaga.introSeen', '1');
    window.__sampleStarts = {}; window.__synthStarts = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext && this.buffer?.__sfxKey) {
        const k = this.buffer.__sfxKey;
        window.__sampleStarts[k] = (window.__sampleStarts[k] || 0) + 1;
      }
      return start.apply(this, args);
    };
    const oscStart = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) window.__synthStarts++;
      return oscStart.apply(this, args);
    };
    // 在实际最终输出处采样，静音检查同时覆盖仍在播放的音乐和余音。
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dst, ...args) {
      if (dst instanceof AudioDestinationNode && this.context instanceof AudioContext) {
        const analyser = this.context.createAnalyser(); analyser.fftSize = 2048;
        window.__output = analyser;
        connect.call(analyser, dst);
        return connect.call(this, analyser, ...args);
      }
      return connect.call(this, dst, ...args);
    };
  });
  await page.goto(server.resolvedUrls.local[0] + '?god=1');
  await page.waitForFunction(() => window.__dev?.scene() === 'Title');
  await page.evaluate(async () => {
    window.__kit = await import('/src/core/sfx-kit.js');
    window.__sfx = (await import('/src/core/sfx.js')).sfx;
    window.__weapon = (await import('/src/weapons/common.js')).playWeaponSfx;
    window.__boss = (await import('/src/boss/sfx.js')).bossSfx;
  });
  await page.mouse.click(40, 40);
  const cold = await page.evaluate(() => {
    const n = window.__synthStarts;
    window.__sfx.hurt();
    return { synthesized: window.__synthStarts > n, state: window.__kit.sampleState().sfx_hurt_player };
  });
  check(cold.state === 'loading' && cold.synthesized, '首个解锁后尚未解码的受伤音退回合成');
  releaseCold();
  await page.evaluate(() => window.__kit.warmSamples());
  const loaded = await page.evaluate(() => window.__kit.sampleState());
  check(Object.keys(loaded).length === 42 && Object.values(loaded).every((s) => s === 'ready'), '首次解锁后全部42个素材解码成功');

  const measured = await page.evaluate(async (calibrate) => {
    const cfg = window.__dev.CONFIG.audio.sfx, kit = window.__kit, sfx = window.__sfx;
    const cases = [
      ...['sword', 'axe', 'hammer', 'bow', 'staff'].map((w, i) => ({ name: `出招:${w}`, key: ['swing_sword', 'swing_heavy', 'slam_hammer', 'shot_bow', 'cast_staff'][i], fn: () => window.__weapon(w, 'melee') })),
      ...['sword', 'axe', 'hammer', 'bow', 'staff'].map((w) => ({ name: `命中:${w}`, key: ['axe', 'hammer'].includes(w) ? 'hit_heavy' : 'hit_sword', fn: () => sfx.hit({ weapon: w }) })),
      { name: '击杀:基础', key: 'kill_pumpkin', fn: () => sfx.kill() },
      ...['skel', 'witch', 'vamp', 'zomb'].map((type) => ({ name: `击杀:${type}`, key: 'kill_pumpkin', fn: () => sfx.kill({ type }) })),
      { name: '受伤', key: 'hurt_player', fn: () => sfx.hurt() },
      { name: '捡南瓜', key: 'pickup_pumpkin', fn: () => {
        const now = performance.now;
        performance.now = () => (pickupTime += 1000);
        try { sfx.pumpkin(); } finally { performance.now = now; }
      } },
      { name: '清场', key: 'clear_fanfare', fn: () => sfx.clear() },
      { name: '咆哮', key: 'boss_roar', fn: () => window.__boss.roar() },
      { name: '散架', key: 'bones_collapse', fn: () => sfx.collapse() },
      { name: '女巫施法', key: 'witch_cast', fn: () => sfx.witchCast() },
      { name: '翻滚', key: 'player_roll', fn: () => sfx.roll() },
    ];
    let pickupTime = performance.now();
    const db = (v) => 20 * Math.log10(Math.max(v, 1e-12));
    const measure = async (fn) => {
      // 两版用同样的随机序列，使合成噪声与采样变调的比较可复跑。
      const random = Math.random; let seed = 123456;
      Math.random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
      let buffer;
      try { buffer = await kit.renderOffline(fn, 2); } finally { Math.random = random; }
      const d = buffer.getChannelData(0), n = Math.round(buffer.sampleRate * 0.05);
      let sum = 0, maxSum = 0, peak = 0;
      for (let i = 0; i < d.length; i++) {
        peak = Math.max(peak, Math.abs(d[i])); sum += d[i] * d[i];
        if (i >= n) sum -= d[i - n] * d[i - n];
        if (i >= n - 1) maxSum = Math.max(maxSum, sum);
      }
      return { rms: db(Math.sqrt(maxSum / n)), peak: db(peak) };
    };
    const rows = [];
    for (const c of cases) { cfg.useSamples = false; c.before = await measure(c.fn); }
    cfg.useSamples = true;
    if (calibrate) {
      const tuned = new Set();
      for (const c of cases) {
        if (tuned.has(c.key)) continue;
        tuned.add(c.key);
        // 同一素材多处复用，以首个代表音为准，保留组音量和所有提示层。
        let lo = 0.001, hi = 8;
        for (let i = 0; i < 15; i++) {
          const mid = (lo + hi) / 2; cfg.samples[c.key] = mid;
          const m = await measure(c.fn);
          if (m.rms < c.before.rms) lo = mid; else hi = mid;
        }
        cfg.samples[c.key] = +((lo + hi) / 2).toFixed(4);
      }
      for (const c of cases.filter((c) => c.name.startsWith('命中:'))) {
        const w = c.name.split(':')[1];
        let lo = 0.001, hi = 8;
        for (let i = 0; i < 15; i++) {
          cfg.sampleHits[w] = (lo + hi) / 2;
          if ((await measure(c.fn)).rms < c.before.rms) lo = cfg.sampleHits[w]; else hi = cfg.sampleHits[w];
        }
        cfg.sampleHits[w] = +((lo + hi) / 2).toFixed(4);
      }
    }
    for (const c of cases) rows.push({ name: c.name, key: c.key, before: c.before, after: await measure(c.fn) });
    const stress = await measure(() => { for (let i = 0; i < 8; i++) { window.__weapon('hammer'); sfx.hit({ weapon: 'hammer', crit: true }); sfx.kill({ type: 'skel' }); } });
    return { rows, stress, gains: { ...cfg.samples }, hitGains: { ...cfg.sampleHits } };
  }, process.argv.includes('--calibrate'));
  console.table(measured.rows.map((r) => ({ 音效: r.name, 原RMS: r.before.rms.toFixed(2), 新RMS: r.after.rms.toFixed(2), 原峰值: r.before.peak.toFixed(2), 新峰值: r.after.peak.toFixed(2) })));
  check(measured.stress.peak < 0, `8次锤击+重命中+暴击+骷髅击杀同时响峰值 ${measured.stress.peak.toFixed(2)} dBFS`);
  if (process.argv.includes('--calibrate')) {
    const file = path.join(ROOT, 'src/config/audio.js');
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/    samples: \{[\s\S]*?\n    \},/, `    samples: {\n${Object.entries(measured.gains).map(([k, v]) => `      ${k}: ${v},`).join('\n')}\n    },`);
    content = content.replace(/    sampleHits: \{[^}]*\},/, `    sampleHits: { ${Object.entries(measured.hitGains).map(([k, v]) => `${k}: ${v}`).join(', ')} },`);
    fs.writeFileSync(file, content, 'utf8');
  }
  // HMR 可能重载，保证后续依然在同一测试页，音量以测量值为准。
  await page.evaluate((gains) => { Object.assign(window.__dev.CONFIG.audio.sfx.samples, gains); }, measured.gains);
  await page.waitForTimeout(1100);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => ['Room', 'Chapter'].includes(window.__dev.scene()));
  await page.waitForTimeout(1100);
  if (await page.evaluate(() => window.__dev.scene() === 'Chapter')) await page.keyboard.press('Space');
  await page.waitForFunction(() => window.__dev.scene() === 'Map');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__dev.scene() === 'Room' && window.__dev.ctx()?.enemies.length);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    window.__sampleStarts = {};
    const ctx = window.__dev.ctx();
    // 使用真实怪物受击/死亡流程清房，保留事件、掉落和清场触发。
    for (const e of ctx.enemies.slice()) {
      for (let i = 0; i < 3 && e.alive; i++) e.takeHit(99999, { weapon: 'hammer' });
    }
  });
  await page.waitForFunction(() => window.__dev.ctx()?.enemies.every((e) => !e.alive));
  await page.waitForTimeout(1000);
  const roomCounts = await page.evaluate(() => ({ ...window.__sampleStarts }));
  check((roomCounts.sfx_kill_pumpkin || 0) > 0 && (roomCounts.sfx_clear_fanfare || 0) > 0 && (roomCounts.sfx_hit_heavy || 0) > 0, '实机进房、受击和清场实际启动了 sfx_ AudioBufferSourceNode');
  console.log('[sfx] 房间素材次数', roomCounts);
  // 回到战斗房测试 M 键，Reward 场景不负责注册战斗键位。
  await page.evaluate(() => window.__dev.goto('combat'));
  await page.waitForFunction(() => window.__dev.scene() === 'Room');
  await page.keyboard.press('m');
  await page.waitForTimeout(180);
  const mute = await page.evaluate(async () => {
    const audio = await import('/src/core/audio.js');
    const n = { ...window.__sampleStarts }, osc = window.__synthStarts;
    window.__sfx.hurt(); window.__weapon('hammer');
    let peak = 0;
    const d = new Float32Array(window.__output.fftSize);
    for (let i = 0; i < 10; i++) { window.__output.getFloatTimeDomainData(d); for (const v of d) peak = Math.max(peak, Math.abs(v)); await new Promise((r) => setTimeout(r, 20)); }
    return { muted: window.__kit.audioState.muted, sfxGain: audio.bus('sfx').gain.value, musicGain: audio.bus('music').gain.value, peak, unchanged: JSON.stringify(n) === JSON.stringify(window.__sampleStarts) && osc === window.__synthStarts };
  });
  check(mute.muted && mute.sfxGain === 0 && mute.musicGain === 0 && mute.peak < 1e-7 && mute.unchanged, 'M 静音：最终输出为零，音效和音乐总线归零，触发不启动新声音');
  await page.keyboard.press('m');
  const synth = await page.evaluate(() => {
    window.__dev.game.scene.pause('Room');
    window.__dev.CONFIG.audio.sfx.useSamples = false;
    const before = JSON.stringify(window.__sampleStarts), osc = window.__synthStarts;
    window.__sfx.hurt(); window.__weapon('sword');
    return JSON.stringify(window.__sampleStarts) === before && window.__synthStarts > osc;
  });
  check(synth, 'useSamples=false 不播放素材，受伤和出招恢复合成');
  await page.evaluate(() => { window.__dev.CONFIG.audio.sfx.useSamples = true; window.__sampleStarts = {}; window.__dev.sfxTest('', 0.18); });
  await page.waitForTimeout(13500);
  const audition = await page.evaluate(() => ({ ...window.__sampleStarts }));
  check(Object.keys(loaded).every(k => audition[k]), '__dev.sfxTest 覆盖全部已解码采样 ' + Object.keys(loaded).filter(k => !audition[k]));
  // Phaser 软件渲染较吃内存，关闭第一个页面再做失败测试，避免两个游戏同时驻留。
  await page.close();
  // 新页面模拟音频解码失败，用坏 WAV 响应避免把预期网络错误混进控制台验收。
  const failPage = await browser.newPage();
  await failPage.route('**/sfx_hurt_player.wav', (route) => route.fulfill({ status: 200, body: 'broken wav', contentType: 'audio/wav' }));
  failPage.on('pageerror', (e) => errors.push(String(e)));
  failPage.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await failPage.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded', timeout: 60000 });
  await failPage.waitForFunction(() => window.__dev?.scene() === 'Title');
  await failPage.mouse.click(40, 40);
  const fallback = await failPage.evaluate(async () => {
    const kit = await import('/src/core/sfx-kit.js'); await kit.warmSamples();
    let osc = 0; const ctx = (await import('/src/core/audio.js')).getContext(), orig = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => { osc++; return orig(); };
    (await import('/src/core/sfx.js')).sfx.hurt();
    return { failed: kit.sampleState().sfx_hurt_player === 'failed', osc };
  });
  check(fallback.failed && fallback.osc > 0, '坏 WAV 解码失败，受伤仍播放原合成音');
  await failPage.close();
  check(errors.length === 0, '正常游戏页面控制台和 pageerror 均无错误');
  const report = { measured, loaded, roomCounts, mute, audition, cold, fallback, checks, errors };
  fs.mkdirSync(path.join(ROOT, 'tools/test'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'tools/test/sfx-report.json'), JSON.stringify(report, null, 2));
  if (checks.some((c) => !c.ok)) process.exitCode = 1;
} finally {
  await browser?.close(); await server.close();
}
