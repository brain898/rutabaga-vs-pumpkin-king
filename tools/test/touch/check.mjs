// node tools/test/touch/check.mjs [--headed]
// Actual browser touch events (CDP), not calls to the virtual control methods.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const out = fileURLToPath(new URL('./', import.meta.url));
const shots = path.join(out, 'shots');
fs.mkdirSync(shots, { recursive: true });
const server = await createServer({ root, server: { port: 5226, strictPort: false, hmr: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ headless: !process.argv.includes('--headed'), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const errors = [], checks = [];
const result = {
  startedAtBeijing: new Date(Date.now() + 288e5).toISOString().replace('Z', '+08:00'),
  viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
  touchTransport: 'CDP Input.dispatchTouchEvent',
  fixtureNotes: 'god=1 for automation; dev give/goto/position only for isolated axe, slots and altar checks. Full flow fights room 1 with touch controls and enters a door without killAll.',
  renderer: 'Chromium headless SwiftShader (desktop software rendering, not phone hardware)',
  checks, errors,
};
const collect = (p, label) => {
  p.on('pageerror', (e) => errors.push(`${label}: ${e}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${label}: ${m.text()}`); });
};
collect(page, 'mobile');
const wait = (ms = 200) => page.waitForTimeout(ms);
const evaluate = (fn, arg) => page.evaluate(fn, arg);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const ready = (name) => page.waitForFunction((key) => window.__dev?.game.scene.isActive(key), name, { timeout: 60000 });
const room = () => evaluate(() => {
  const s = __dev.game.scene.getScene('Room'), p = s.ctx.player;
  return { x: p.x, y: p.y, aim: p.aim, rolling: p.rolling, dodgeCd: p.dodgeCd,
    attacks: window.__touchAttacks || [], dodges: window.__touchDodges || [],
    index: __dev.run.roomIndex, cards: __dev.run.cards.length,
    enemies: s.ctx.enemies.filter((e) => e.alive).map((e) => ({ x: e.x, y: e.y, hp: e.hp })),
    input: { mx: s.touchInput?.mx, my: s.touchInput?.my, attacking: s.touchInput?.attacking, moveId: s.touchInput?.moveId, attackId: s.touchInput?.attackId },
  };
});
async function instrument() {
  await evaluate(async () => {
    const { bus, EV } = await import('/src/core/events.js');
    window.__touchAttacks = []; window.__touchDodges = [];
    bus.on(EV.PLAYER_ATTACK, (e) => __touchAttacks.push(e));
    bus.on(EV.PLAYER_DODGE, (e) => __touchDodges.push(e));
  });
}
const held = new Map();
async function dispatch(type, list = [...held]) {
  const points = await evaluate((list) => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return list.map(([id, p]) => ({ id, x: r.left + p.x / 960 * r.width, y: r.top + p.y / 640 * r.height, radiusX: 3, radiusY: 3, force: 1 }));
  }, list);
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
}
async function down(id, x, y) { held.set(id, { x, y }); await dispatch('touchStart'); }
async function move(id, x, y) { held.set(id, { x, y }); await dispatch('touchMove'); }
async function up(id) {
  const ended = [id, held.get(id)];
  held.delete(id);
  // Chromium supports selective TouchEnd with the ended ID. Removing a point
  // from TouchMove does not lift it (verified by probe.mjs's native pointerup log).
  await dispatch('touchEnd', held.size ? [ended] : []);
}
async function release() { if (!held.size) return; held.clear(); await dispatch('touchEnd'); }
async function tap(x, y, id = 9) { await down(id, x, y); await wait(65); await up(id); }
const buttonPoint = async (name) => evaluate((name) => {
  const b = document.querySelector(`#touch-controls [data-control="${name}"]`);
  return { x: parseFloat(getComputedStyle(b).left) + 40, y: parseFloat(getComputedStyle(b).top) + 40 };
}, name);
async function press(name, id = 9) { const p = await buttonPoint(name); await tap(p.x, p.y, id); }
async function record(name, action) {
  const item = { name, passed: false };
  checks.push(item);
  try { item.evidence = await action(); item.passed = true; }
  catch (e) {
    item.error = String(e);
    item.debug = await evaluate(() => ({ scenes: __dev.game.scene.getScenes(true).map((s) => s.scene.key),
      paused: __dev.game.scene.isPaused('Room'), recentPointers: window.__pointerLog?.slice(-20) }));
    await release().catch(() => {});
    await evaluate(() => { if (__dev.game.scene.isActive('Pause')) __dev.game.scene.getScene('Pause').resumeRoom(); });
  }
  item.screenshot = `shots/${String(checks.length).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(out, item.screenshot) });
  console.log(`${item.passed ? 'PASS' : 'FAIL'} ${name}`, item.evidence ?? item.error);
}
async function setSticks(dx, dy, attack = true) {
  const d = Math.hypot(dx, dy) || 1;
  if (!held.has(1)) await down(1, 142, 510);
  const strength = Math.min(1, d / 70);
  held.set(1, { x: 142 + dx / d * 58 * strength, y: 510 + dy / d * 58 * strength });
  if (attack) {
    if (!held.has(2)) await down(2, 768, 530);
    held.set(2, { x: 768 + dx / d * 58, y: 530 + dy / d * 58 });
  }
  await dispatch('touchMove');
}
async function walkTo(x, y, until, maxMs = 25000) {
  const start = Date.now();
  let previous, stuck = 0, detour = 0;
  while (Date.now() - start < maxMs) {
    if (until && await until()) break;
    const s = await room(), dx = x - s.x, dy = y - s.y;
    if (Math.hypot(dx, dy) < 12) break;
    if (previous && Math.hypot(s.x - previous.x, s.y - previous.y) < 2) stuck++; else stuck = 0;
    previous = s;
    if (stuck > 8) { detour = 10; stuck = 0; }
    const side = Math.abs(dy) > Math.abs(dx);
    await setSticks(detour ? (side ? -70 : 0) : dx, detour ? (side ? 0 : -70) : dy, false);
    if (detour) detour--;
    await wait(70);
  }
  await release();
}

try {
  // Isolated controls: boot directly to combat using the game's existing dev flag.
  await page.goto(base + '?level=1&god=1'); await ready('Room'); await wait(400); await instrument();
  await evaluate(() => {
    window.__pointerLog = [];
    for (const type of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(type, (e) => {
      __pointerLog.push({ type, id: e.pointerId, target: e.target.dataset?.control || e.target.id || e.target.className,
        pause: __dev.game.scene.isActive('Pause'), room: __dev.game.scene.isActive('Room') });
    }, true);
  });
  await record('coarse-auto-detection-and-button-sizes', async () => {
    const data = await evaluate(() => ({ coarse: matchMedia('(pointer: coarse)').matches,
      count: document.querySelectorAll('#touch-controls').length,
      pointers: __dev.game.input.pointersTotal,
      sizes: [...document.querySelectorAll('#touch-controls button')].map((b) => [b.dataset.control, parseFloat(getComputedStyle(b).width), parseFloat(getComputedStyle(b).height)]),
      keyboardPath: document.querySelector('#touch-controls') !== null }));
    assert(data.coarse && data.count === 1 && data.sizes.every(([, w, h]) => w >= 64 && h >= 64), 'Touch auto-detection / minimum hit areas');
    return data;
  });
  await record('move-stick-analog', async () => {
    const before = await room();
    await down(1, 142, 510); await move(1, 181, 510); await wait(650);
    const during = await room();
    assert(during.x > before.x + 10 && during.input.mx > 0 && during.input.mx < 1, 'Analog joystick must move right at partial strength');
    await release(); await wait(200);
    assert((await room()).input.mx === 0, 'Release stops movement');
    return { from: before.x, to: during.x, analog: during.input.mx };
  });
  await record('attack-stick-direction-and-release', async () => {
    const before = (await room()).attacks.length;
    await down(2, 768, 530); await move(2, 826, 530);
    await page.waitForFunction((n) => __touchAttacks.length > n, before);
    const during = await room();
    assert(Math.abs(during.aim) < 0.02 && Math.abs(during.attacks.at(-1).angle) < 0.02, 'Attack direction is right');
    await release(); await wait(800);
    const stopped = await room(); await wait(800); const later = await room();
    assert(later.attacks.length === stopped.attacks.length && Math.abs(later.aim) < 0.02, 'Release stops repeats and preserves aim');
    return { angle: during.aim, attacks: during.attacks.length - before, stoppedCount: later.attacks.length };
  });
  await record('two-fingers-move-and-attack', async () => {
    const before = await room();
    await setSticks(-70, 0); await wait(700); const during = await room();
    assert(during.x < before.x - 10 && during.attacks.length > before.attacks.length && during.input.mx < 0 && during.input.attacking, 'Simultaneous movement and attacks');
    await release();
    return { dx: during.x - before.x, attacks: during.attacks.length - before.attacks.length };
  });
  await wait(800);
  await record('roll-button', async () => {
    const before = await room();
    await press('roll');
    await page.waitForFunction((n) => __touchDodges.length > n, before.dodges.length);
    const during = await room();
    assert(during.dodgeCd > 0, 'Roll enters cooldown');
    return { dodge: during.dodges.at(-1), cooldown: during.dodgeCd };
  });
  await wait(800);
  await record('axe-throw-button', async () => {
    await evaluate(() => __dev.give('axe')); await wait(150);
    assert(await page.locator('[data-control="throw"]').isVisible(), 'Throw visible for axe');
    const before = (await room()).attacks.length; await press('throw');
    await page.waitForFunction((n) => __touchAttacks.slice(n).some((a) => a.kind === 'throw'), before);
    return await evaluate(() => ({ attack: __touchAttacks.at(-1), state: __dev.ctx().player.weapon.state, shot: !!__dev.ctx().player.weapon.shot }));
  });
  await wait(1200);
  await record('switch-button-no-accidental-attack', async () => {
    const before = await room(), slot = await evaluate(() => __dev.run.activeSlot);
    await press('switch'); await wait(800);
    const after = await room(), next = await evaluate(() => __dev.run.activeSlot);
    assert(next !== slot && before.attacks.length === after.attacks.length && after.aim === before.aim, 'Switch must change weapon without attack or aim changes');
    assert(!await page.locator('[data-control="throw"]').isVisible(), 'Throw hidden without axe');
    return { fromSlot: slot, toSlot: next, attacks: after.attacks.length - before.attacks.length };
  });
  await record('pause-resume-clears-held-touches', async () => {
    await evaluate(() => __dev.goto('combat')); await ready('Room'); await wait(350);
    await setSticks(60, 0); await wait(200);
    await press('pause', 3); await ready('Pause');
    const paused = await room(); await wait(450);
    assert((await room()).x === paused.x, 'Pause freezes movement');
    assert(await page.locator('[data-control="pause"]').textContent() === 'Resume', 'Pause button becomes Resume');
    await press('pause', 3); await ready('Room'); await wait(700);
    // Old fingers are still physically down. Their movement must not re-arm.
    await move(1, 198, 510); await move(2, 820, 530); await wait(200);
    const clean = await room(); await wait(650); const later = await room();
    assert(clean.input.moveId == null && clean.input.attackId == null && !clean.input.attacking && clean.input.mx === 0 && later.attacks.length === clean.attacks.length, 'Held touches remain cleared after resume');
    await release();
    return { input: clean.input, attacksAfterReset: later.attacks.length - clean.attacks.length };
  });
  await record('roll-does-not-trigger-primary-attack', async () => {
    await wait(600); const before = await room(); await press('roll'); await wait(650); const after = await room();
    assert(after.dodges.length > before.dodges.length && after.attacks.length === before.attacks.length && after.aim === before.aim, 'Roll must dodge without mouse attack or aim');
    return { attacks: after.attacks.length - before.attacks.length, aim: after.aim };
  });
  await record('hammer-aim-lock', async () => {
    await evaluate(() => __dev.give('hammer')); await wait(250);
    await down(2, 768, 530); await move(2, 826, 530);
    await page.waitForFunction(() => __dev.ctx().player.aimLocked);
    await move(2, 768, 472);
    const locked = await evaluate(() => ({ locked: __dev.ctx().player.aimLocked, aim: __dev.ctx().player.aim }));
    assert(locked.locked && Math.abs(locked.aim) < 0.02, 'Hammer windup keeps original aim');
    await release(); return locked;
  });
  await record('slots-use-button-and-overlay-reset', async () => {
    await release(); await evaluate(() => { __dev.goto('slots'); }); await ready('Room'); await wait(350);
    await evaluate(() => __dev.ctx().player.body.setPosition(480, 405)); await wait(150);
    assert(await page.locator('[data-control="use"]').isVisible(), 'Use visible near machine');
    const hint = await evaluate(() => __dev.game.scene.getScene('Room').children.list.filter((o) => o.type === 'Text').map((o) => o.text).find((s) => s.startsWith('Tap Use: spin')));
    assert(hint, 'Touch hint uses Tap Use');
    await press('use'); await ready('Reward'); await wait(150);
    const title = await evaluate(() => __dev.game.scene.getScene('Reward').children.list.some((o) => o.text === 'LUCKY SLOTS'));
    assert(title && !await page.locator('#touch-controls').isVisible(), 'Use opens slots and hides gameplay layer');
    await tap(600, 588); await ready('Room'); await wait(400);
    assert(!(await room()).input.attacking, 'Leave resets touches');
    return { hint, title };
  });
  await record('altar-use-and-pause-state-limit', async () => {
    await evaluate(() => __dev.secret()); await ready('Room'); await wait(400);
    await evaluate(() => __dev.ctx().player.body.setPosition(480, 480)); await wait(200);
    assert(await page.locator('[data-control="use"]').isVisible(), 'Use visible near altar');
    await press('pause'); await wait(150);
    assert(!await evaluate(() => __dev.game.scene.isActive('Pause')), 'Noncombat pause stays forbidden as ESC');
    await press('use'); await ready('Reward');
    return { altarOpened: true, pauseBlocked: true };
  });
  await record('portrait-rotate-prompt-and-return', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await wait(250);
    assert(await page.locator('#touch-rotate').isVisible(), 'Portrait prompt visible');
    assert(await page.locator('#touch-rotate').textContent() === 'Rotate your phone to landscape', 'English rotation prompt');
    await page.screenshot({ path: path.join(shots, 'portrait.png') });
    await page.setViewportSize({ width: 844, height: 390 }); await wait(250);
    assert(!await page.locator('#touch-rotate').isVisible(), 'Prompt disappears in landscape');
    return { portraitScreenshot: 'shots/portrait.png', landscapeRestored: true };
  });

  // Fresh browser storage: real START -> story -> sword combat -> cards -> door.
  await release(); await page.goto(base + '?god=1'); await ready('Title'); await wait(1300);
  await record('title-start-and-intro-touch', async () => {
    await evaluate(() => {
      const scale = __dev.game.scale, start = scale.startFullscreen;
      window.__fullscreenRequests = 0;
      scale.startFullscreen = function (...args) { __fullscreenRequests++; return start.apply(this, args); };
    });
    await tap(572, 522); await ready('Intro'); await wait(1800);
    await page.screenshot({ path: path.join(shots, 'intro.png') });
    const start = Date.now();
    while (Date.now() - start < 120000 && await evaluate(() => __dev.game.scene.isActive('Intro'))) {
      await tap(480, 450); await wait(900);
    }
    await ready('Room'); await wait(350); await instrument();
    const first = await room();
    assert(first.index === 0 && !first.input.attacking && first.attacks.length === 0, 'Title/intro taps cannot become attacks');
    const fullscreen = await evaluate(() => ({ requests: __fullscreenRequests, element: document.fullscreenElement?.id || null,
      controlsInside: document.fullscreenElement ? document.fullscreenElement.contains(document.querySelector('#touch-controls')) : null }));
    assert(fullscreen.requests === 1 && fullscreen.controlsInside !== false, 'START attempts fullscreen once; fullscreen includes controls');
    return { roomIndex: first.index, introScreenshot: 'shots/intro.png', attacks: first.attacks.length, fullscreen };
  });
  await record('touch-fights-and-clears-first-room', async () => {
    const start = Date.now(); let previous, stuck = 0, detour = 0;
    while (Date.now() - start < 150000) {
      const s = await room();
      if (!s.enemies.length) break;
      const enemy = s.enemies.reduce((a, b) => Math.hypot(a.x - s.x, a.y - s.y) < Math.hypot(b.x - s.x, b.y - s.y) ? a : b);
      const dx = enemy.x - s.x, dy = enemy.y - s.y, d = Math.hypot(dx, dy);
      if (previous && d > 95 && Math.hypot(s.x - previous.x, s.y - previous.y) < 2) stuck++; else stuck = 0;
      previous = s;
      if (stuck > 10) { detour = 8; stuck = 0; }
      if (!held.has(1)) await down(1, 142, 510);
      if (!held.has(2)) await down(2, 768, 530);
      const length = d || 1;
      held.set(1, { x: 142 + (detour ? -58 : d > 75 ? dx / length * 58 : 0), y: 510 + (detour ? 0 : d > 75 ? dy / length * 58 : 0) });
      held.set(2, { x: 768 + dx / length * 58, y: 530 + dy / length * 58 });
      await dispatch('touchMove'); if (detour) detour--; await wait(80);
    }
    await release(); const done = await room();
    assert(done.enemies.length === 0 && done.attacks.length > 0, 'Room must clear with actual touch attacks');
    await ready('Reward'); await wait(500);
    return { enemies: done.enemies.length, attacks: done.attacks.length };
  });
  await record('select-card-and-enter-next-room', async () => {
    await ready('Reward'); await tap(300, 265); await wait(150);
    await tap(660, 265); await wait(150);
    const picked = await evaluate(() => __dev.game.scene.getScene('Reward').rewardUI?.picked);
    assert(picked === 2, 'Cards support touch selection and change');
    await tap(480, 580); await ready('Room'); await wait(500);
    assert((await room()).cards === 1 && !(await room()).input.attacking, 'Continue applies card and clears touches');
    const door = await evaluate(() => {
      const r = __dev.ctx().room; const doors = [];
      for (let i = 0; r.door(i); i++) doors.push({ wall: r.door(i).wall, type: r.door(i).node.type });
      return doors.find((d) => d.wall === 'top') || doors[0];
    });
    const changed = async () => (await room()).index !== 0;
    if (door.wall === 'top') await walkTo(390, 110, changed);
    else await walkTo(door.wall === 'left' ? 120 : 840, 336, changed);
    const goal = { top: [480, 30], left: [10, 336], right: [950, 336] }[door.wall];
    await walkTo(...goal, changed); await wait(600);
    const next = await room();
    assert(next.index === 1 && next.input.moveId == null && next.input.attackId == null && !next.input.attacking, 'Touch walking enters next room with cleared input');
    return { picked, cards: next.cards, door, roomIndex: next.index, input: next.input };
  });
  await record('emulated-combat-fps', async () => {
    await evaluate(() => __dev.goto('combat')); await ready('Room'); await wait(400);
    await setSticks(0, -60);
    const fps = await evaluate(() => new Promise((resolve) => {
      const frames = [], start = performance.now(); let previous = start;
      const step = () => {
        const now = performance.now(); frames.push(now - previous); previous = now;
        if (now - start < 6000) return;
        __dev.game.events.off('poststep', step);
        const sorted = [...frames].sort((a, b) => a - b);
        resolve({ frames: frames.length, seconds: (now - start) / 1000, averageFps: frames.length * 1000 / (now - start),
          medianFrameMs: sorted[Math.floor(sorted.length / 2)], p95FrameMs: sorted[Math.floor(sorted.length * 0.95)] });
      };
      __dev.game.events.on('poststep', step);
    }));
    await release(); result.fps = fps;
    result.fpsNote = fps.averageFps < 30 ? 'Below 30 in desktop SwiftShader. Likely software WebGL cost at 1920x1280 plus lights/effects; actual phone GPU unmeasured. No render scaling changed.' : 'Desktop emulation only. Real phone FPS remains unmeasured.';
    return fps;
  });
  await record('mobile-console-clean', async () => {
    assert(errors.length === 0, errors.join('\n')); return { errors: [...errors] };
  });
  await context.close(); // Do not run several software WebGL games during desktop checks.
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 960 }, hasTouch: false, isMobile: false });
  const dp = await desktop.newPage(); collect(dp, 'desktop');
  await dp.goto(base + '?level=1&god=1', { waitUntil: 'domcontentloaded', timeout: 60000 }); await dp.waitForFunction(() => __dev?.game.scene.isActive('Room'), null, { timeout: 60000 });
  const absent = await dp.locator('#touch-controls').count() === 0 && await dp.locator('#touch-rotate').count() === 0;
  const desktopItem = { name: 'desktop-no-touch-ui-without-touch-parameter', passed: absent, screenshot: 'shots/desktop.png' };
  checks.push(desktopItem); await dp.screenshot({ path: path.join(shots, 'desktop.png') }); console.log(absent ? 'PASS desktop-no-touch-ui' : 'FAIL desktop-no-touch-ui');
  await dp.goto(base + '?touch=1&level=1&god=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await dp.waitForSelector('#touch-controls');
  checks.push({ name: 'desktop-touch-parameter-forces-controls', passed: true, screenshot: 'shots/forced-touch.png' });
  await dp.screenshot({ path: path.join(shots, 'forced-touch.png') });
  await dp.close();
  // First real touch on a fine-pointer page must switch before mouse attack handlers.
  const fallback = await desktop.newPage(); collect(fallback, 'late-touch');
  await fallback.goto(base + '?level=1&god=1', { waitUntil: 'domcontentloaded', timeout: 60000 }); await fallback.waitForFunction(() => __dev?.game.scene.isActive('Room'), null, { timeout: 60000 });
  const fd = await desktop.newCDPSession(fallback);
  const pos = await fallback.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.7 }; });
  await fd.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...pos }] });
  await fallback.waitForSelector('#touch-controls');
  const late = await fallback.evaluate(() => __dev.ctx().player.attackBufT <= 0 && !__dev.ctx().player.weapon.chain);
  await fd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  checks.push({ name: 'first-touch-enables-mode-without-mouse-attack', passed: late, screenshot: 'shots/late-touch.png' });
  await fallback.screenshot({ path: path.join(shots, 'late-touch.png') });
} catch (e) {
  result.fatalError = String(e); console.error(e);
  await page.screenshot({ path: path.join(shots, 'fatal.png') }).catch(() => {});
} finally {
  result.passed = !result.fatalError && errors.length === 0 && checks.every((c) => c.passed);
  result.finishedAtBeijing = new Date(Date.now() + 288e5).toISOString().replace('Z', '+08:00');
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(result, null, 2), 'utf8');
  await browser.close(); await server.close();
}
process.exitCode = result.passed ? 0 : 1;
