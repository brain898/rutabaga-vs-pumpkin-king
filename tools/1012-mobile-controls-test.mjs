// Real multi-touch gestures, using CDP against local code or the deployed game.
import fs from 'node:fs/promises';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const target = process.argv[2] || 'local';
const server = target === 'local' ? await createServer({ server: { port: 5227, hmr: false } }) : null;
if (server) await server.listen();
const base = server ? server.resolvedUrls.local[0] : target;
const output = `tools/test/mobile-controls-${server ? 'local' : 'live'}`;
await fs.mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  ...(server || !process.env.HTTPS_PROXY ? {} : { proxy: { server: process.env.HTTPS_PROXY } }),
});
const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
const held = new Map(), errors = [], checks = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const wait = (ms = 250) => page.waitForTimeout(ms);
const assert = (value, message) => { if (!value) throw new Error(message); checks.push(message); console.log('PASS', message); };
async function dispatch(type, points = [...held]) {
  await cdp.send('Input.dispatchTouchEvent', { type,
    touchPoints: points.map(([id, p]) => ({ id, ...p, radiusX: 3, radiusY: 3, force: 1 })) });
}
async function down(id, p) { held.set(id, p); await dispatch('touchStart'); }
async function move(id, p) { held.set(id, p); await dispatch('touchMove'); }
async function up(id) {
  const ended = [id, held.get(id)]; held.delete(id);
  await dispatch('touchEnd', held.size ? [ended] : []);
}
async function release() { held.clear(); await dispatch('touchEnd', []); }
async function tap(p, id = 3) { await down(id, p); await wait(80); await up(id); }
const point = (selector) => page.locator(selector).evaluate((element) => {
  const r = element.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
async function tapGame(x, y) {
  const r = await page.locator('canvas').boundingBox();
  await tap({x: r.x + r.width * x / 960, y: r.y + r.height * y / 640});
}
async function enterChapter(tab) {
  await tab.waitForFunction(() => window.__dev?.scene() === 'Chapter', null, {timeout:60000});
  await tab.waitForTimeout(1050);
  if (tab === page) await tapGame(480, 360); else await tab.keyboard.press('Space');
  await tab.waitForFunction(() => __dev.scene() === 'Map');
  if (tab === page) await tapGame(825, 586); else await tab.keyboard.press('Enter');
  await tab.waitForFunction(() => __dev.scene() === 'Room' && __dev.ctx().enemies.length > 0);
}
const player = () => page.evaluate(() => ({ x: __dev.ctx().player.x, aim: __dev.ctx().player.aim,
  moving: __dev.game.scene.getScene('Room').touchInput.mx, throwing: __dev.game.scene.getScene('Room').touchInput.throwId,
  shots: window.__axeThrows.length, preview: __dev.game.scene.getScene('Room').touchInput.aimPreview.commandBuffer.length }));
const axeReady = () => page.waitForFunction(() => __dev.ctx().player.weapon?.id === 'axe' &&
  __dev.ctx().player.weapon.state === 'hand' && __dev.ctx().player.weapon.cd <= 0);
try {
  await page.goto(base + '?level=1&god=1', { waitUntil: 'domcontentloaded' });
  await enterChapter(page);
  // Keep control fixtures out of combat: otherwise test throws can clear the room
  // and open a reward overlay while a returning axe is still being inspected.
  await page.evaluate(() => __dev.goto('treasure'));
  await page.waitForFunction(() => __dev.ctx()?.info?.type === 'treasure'); await wait(400);
  await page.evaluate(() => {
    __dev.give('axe'); window.__axeThrows = [];
    const axe = __dev.ctx().player.weapon, original = axe.throwAxe;
    axe.throwAxe = function (angle) { __axeThrows.push(angle); return original.call(this, angle); };
  });
  await wait(400);
  for (const [width, height] of [[844, 390], [740, 360], [568, 320], [1024, 768]]) {
    await page.setViewportSize({ width, height }); await wait(500);
    const layout = await page.evaluate(() => {
      const rect = (selector) => { const r = document.querySelector(selector).getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      return { canvas: rect('canvas'), move: rect('.touch-move'), attack: rect('.touch-attack'),
        buttons: [...document.querySelectorAll('#touch-controls button')].filter((b) => !b.hidden).map((b) => {
          const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; }) };
    });
    assert(layout.move.right <= layout.canvas.left + 1 && layout.attack.left >= layout.canvas.right - 1,
      `${width}x${height}: both complete joystick circles are outside the game canvas`);
    assert(layout.buttons.every((b) => b.right <= layout.canvas.left + 1 || b.left >= layout.canvas.right - 1),
      `${width}x${height}: all visible action buttons are in the black rails`);
    assert(layout.buttons.every((b) => b.width >= 48) && Math.abs(layout.canvas.width / layout.canvas.height - 1.5) < 0.01,
      `${width}x${height}: buttons remain finger-sized and game aspect ratio stays 3:2`);
  }
  await page.setViewportSize({ width: 844, height: 390 }); await wait(400);
  await page.screenshot({ path: `${output}/black-rails.png` });
  const m = await point('.touch-move');
  const beforeMove = await player();
  await down(1, m); await move(1, { x: m.x + 28, y: m.y }); await wait(450);
  const afterMove = await player();
  assert(afterMove.x > beforeMove.x + 5 && afterMove.moving > 0 && afterMove.moving < 1, 'Left rail joystick supports analog movement');
  await release(); await wait();
  assert((await player()).moving === 0, 'Lifting movement finger stops movement');

  const t = await point('[data-control="throw"]');
  await down(2, t); await wait(250); await up(2); await wait();
  assert((await player()).shots === 0, 'Tapping Throw without a direction cancels safely');
  for (const [name, dx, dy, angle] of [['up', 0, -48, -Math.PI / 2], ['left', -48, 0, Math.PI],
    ['down', 0, 48, Math.PI / 2], ['right', 48, 0, 0]]) {
    await axeReady();
    const count = (await player()).shots;
    await down(2, t); await move(2, { x: t.x + dx, y: t.y + dy }); await wait(300);
    const aiming = await player();
    assert(aiming.shots === count && aiming.preview > 0, `${name}: hold and drag shows preview without throwing`);
    if (name === 'up') await page.screenshot({ path: `${output}/aim-preview.png` });
    await up(2);
    await page.waitForFunction((count) => __axeThrows.length === count + 1, count);
    const actual = await page.evaluate(() => __axeThrows.at(-1));
    assert(Math.abs(Math.atan2(Math.sin(actual - angle), Math.cos(actual - angle))) < 0.02,
      `${name}: release throws in the selected direction exactly once`);
  }
  await axeReady();
  const count = (await player()).shots;
  await down(1, m); await move(1, { x: m.x - 28, y: m.y });
  await down(2, t); await move(2, { x: t.x, y: t.y - 48 });
  const startX = (await player()).x; await wait(400);
  assert((await player()).x < startX - 5, 'One finger moves while the other aims the axe');
  await up(2); await page.waitForFunction((count) => __axeThrows.length === count + 1, count);
  assert((await player()).moving < 0, 'Releasing the axe finger does not release the movement finger');
  await release(); await axeReady();

  const cancelCount = (await player()).shots;
  await down(2, t); await move(2, { x: t.x - 48, y: t.y });
  held.clear(); await dispatch('touchCancel', []); await wait(400);
  assert((await player()).shots === cancelCount && (await player()).throwing == null, 'Cancelled touch never throws the axe');
  // Pause is available in active combat only. Give fixture enemies enough HP
  // that testing a later primary attack cannot open the card reward overlay.
  await page.evaluate(() => __dev.goto('combat'));
  await page.waitForFunction(() => __dev.ctx()?.info?.type === 'combat'); await wait(400);
  await page.evaluate(() => {
    for (const enemy of __dev.ctx().enemies) enemy.hp = 1e6;
    const axe = __dev.ctx().player.weapon, original = axe.throwAxe;
    axe.throwAxe = function (angle) { __axeThrows.push(angle); return original.call(this, angle); };
  });
  await down(2, t); await move(2, { x: t.x - 48, y: t.y });
  await tap(await point('[data-control="pause"]'));
  await page.waitForFunction(() => __dev.game.scene.isActive('Pause'));
  assert((await player()).throwing == null, 'Pause clears held axe aiming');
  await tap(await point('[data-control="pause"]')); await release(); await wait(400);
  assert((await player()).shots === cancelCount, 'Resuming and releasing old fingers cannot throw');

  await down(2, t); await move(2, { x: t.x - 48, y: t.y });
  await page.setViewportSize({ width: 740, height: 360 }); await wait(500); await release();
  assert((await player()).throwing == null && (await player()).shots === cancelCount, 'Resizing cancels aiming without throwing');
  await page.setViewportSize({ width: 390, height: 844 }); await wait(400);
  assert(await page.locator('#touch-rotate').isVisible() && !await page.locator('#touch-controls').isVisible(), 'Portrait shows rotation prompt and hides controls');
  await page.setViewportSize({ width: 844, height: 390 }); await wait(400);
  await page.evaluate(() => __dev.goto('treasure'));
  await page.waitForFunction(() => __dev.ctx()?.info?.type === 'treasure'); await wait(400);
  assert(await page.locator('#touch-controls').count() === 1 && (await player()).throwing == null, 'Changing rooms recreates one clean control layer');
  await page.evaluate(() => __dev.run.setActiveSlot(0)); await wait(400);
  const attack = await point('.touch-attack'), movement = await point('.touch-move');
  await down(1, movement); await move(1, { x: movement.x + 28, y: movement.y });
  await down(2, attack); await move(2, { x: attack.x + 48, y: attack.y });
  await wait(400);
  assert(await page.evaluate(() => __dev.ctx().player.weapon.cd > 0 &&
    __dev.game.scene.getScene('Room').touchInput.attacking && __dev.game.scene.getScene('Room').touchInput.mx > 0),
    'Both black rail joysticks support simultaneous movement and primary attacks');
  await up(1); await wait(150);
  assert(await page.evaluate(() => __dev.game.scene.getScene('Room').touchInput.mx === 0 &&
    __dev.game.scene.getScene('Room').touchInput.attacking), 'Lifting movement finger preserves the attack finger');
  await release(); await wait(800);
  await tap(await point('[data-control="roll"]'));
  assert(await page.evaluate(() => __dev.ctx().player.dodgeCd > 0), 'Roll button in black rail still dodges');
  await tap(await point('[data-control="switch"]')); await wait(400);
  assert(await page.locator('[data-control="throw"]').isVisible(), 'Switch button selects axe and reveals its aiming control');

  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__dev?.scene() === 'Title', null, { timeout: 60000 }); await wait(1300);
  const start = await page.evaluate(() => {
    const r = document.querySelector('canvas').getBoundingClientRect();
    return { x: r.left + 572 / 960 * r.width, y: r.top + 522 / 640 * r.height };
  });
  await tap(start); await page.waitForFunction(() => __dev.scene() === 'Intro');
  assert(await page.evaluate(() => !document.fullscreenElement || (document.fullscreenElement.id === 'game' &&
    document.fullscreenElement.contains(document.querySelector('canvas')))), 'Touch START uses a fullscreen container that includes the canvas and side rails');
  await page.keyboard.press('Escape');
  await enterChapter(page);
  await tapGame(710, 32);
  await page.waitForFunction(() => __dev.scene() === 'Map');
  assert(await page.evaluate(() => __dev.game.textures.exists('route_night') && __dev.game.scene.isPaused('Room')),
    'Normal launch shows the illustrated map and tapping the HUD pauses combat');
  await page.screenshot({ path: output + '/map.png' });
  await tapGame(825, 586);
  await page.waitForFunction(() => __dev.scene() === 'Room' && !__dev.ctx().scene.overlay);
  assert(await page.evaluate(() => !document.fullscreenElement || document.fullscreenElement.contains(document.querySelector('#touch-controls'))),
    'Fullscreen keeps the black rail controls visible and inside its element');

  const desktop = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const desktopPage = await desktop.newPage();
  await desktopPage.goto(base + '?level=1&god=1', { waitUntil: 'domcontentloaded' });
  await enterChapter(desktopPage);
  assert(await desktopPage.locator('#touch-controls').count() === 0 &&
    !await desktopPage.evaluate(() => document.documentElement.classList.contains('touch-mode')), 'Desktop keeps its full canvas and has no touch controls');
  const desktopX = await desktopPage.evaluate(() => __dev.ctx().player.x);
  await desktopPage.keyboard.down('d');
  try {
    await desktopPage.waitForFunction(x => __dev.ctx().player.x > x + 5, desktopX, { timeout: 5000 });
  } finally { await desktopPage.keyboard.up('d'); }
  assert(await desktopPage.evaluate((x) => __dev.ctx().player.x > x, desktopX), 'Desktop keyboard movement remains working');
  await desktop.close();
  assert(errors.length === 0, 'No console or JavaScript errors');
  await fs.writeFile(`${output}/results.json`, JSON.stringify({ passed: true, base, checks, errors }, null, 2) + '\n', 'utf8');
} catch (error) {
  await fs.writeFile(`${output}/results.json`, JSON.stringify({ passed: false, base, checks, errors, failure: String(error) }, null, 2) + '\n', 'utf8');
  await page.screenshot({ path: `${output}/failure.png` });
  console.error(error); process.exitCode = 1;
} finally {
  await browser.close();
  if (server) await server.close();
}
