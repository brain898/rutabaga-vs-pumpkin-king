// 稻草人提示生命周期回归：真实 Phaser 场景和 Breakable 受击/破坏钩子。
// 在 game 目录运行：node tools/1011-decoy-test.mjs
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ root, server: { host: '127.0.0.1', port: 5178, strictPort: false } });
await server.listen();
let browser;
const errors = [];
try {
  browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0] + '?god=1');
  await page.waitForFunction(() => window.__dev?.scene() === 'Title');
  const start = await page.evaluate(() => {
    const c = document.querySelector('canvas').getBoundingClientRect();
    return { x: c.left + c.width / 2, y: c.top + c.height * 520 / 640 };
  });
  await page.mouse.click(start.x, start.y);
  await page.waitForFunction(() => window.__dev?.scene() === 'Room');
  const results = await page.evaluate(async () => {
    const { Breakable } = await import('/src/room/breakables.js');
    const ctx = window.__dev.ctx(), scene = ctx.scene;
    scene.scene.pause();
    const hooks = ctx.breakables[0].hooks;
    const make = (x) => new Breakable(scene, { key: 'obs_scarecrow', x, y: 360 }, hooks);
    const hit = (br) => { br.guard = scene.time.now / 1000 - 1; br.takeHit(1, {}); };
    const marks = () => scene.children.list.filter(o => o.type === 'Text' && o.text === '!').length;
    const removed = d => !d.mark.active && !d.ring.active && scene.tweens.getTweensOf(d.mark).length === 0;
    const out = [];
    const check = (name, ok) => out.push({ name, ok: !!ok });

    const a = make(350), b = make(610);
    hit(a);
    const first = ctx.decoy;
    check('hit activates one marker and taunt', first?.active && marks() === 1);
    const until = first.until;
    first.until -= 1;
    hit(a);
    check('repeated hit refreshes the same marker', ctx.decoy === first && first.until === until && marks() === 1);
    hit(b);
    const second = ctx.decoy;
    check('switching scarecrows removes old marker, ring and tween', removed(first) && second?.br === b && marks() === 1);
    a.shatter();
    check('breaking an inactive scarecrow keeps the current taunt', ctx.decoy === second && marks() === 1);
    while (b.hittable) hit(b);
    check('fatal hit removes taunt, marker, ring and tween immediately', ctx.decoy === null && removed(second) && marks() === 0);

    const c = make(480);
    hit(c);
    const expired = ctx.decoy;
    expired.until = scene.time.now / 1000 - 1;
    ctx.room.update(0);
    check('expired taunt removes all visuals and tween', ctx.decoy === null && removed(expired) && marks() === 0);
    hit(c);
    const shutdown = ctx.decoy;
    window.__decoyShutdown = { ctx, shutdown };
    scene.scene.stop();
    return out;
  });
  await page.waitForFunction(() => !window.__dev.game.scene.isActive('Room') && !window.__dev.game.scene.isPaused('Room'));
  const shutdownOk = await page.evaluate(() => {
    const { ctx, shutdown } = window.__decoyShutdown;
    return ctx.decoy === null && !shutdown.mark.active && !shutdown.ring.active;
  });
  results.push({ name: 'room shutdown clears the taunt and visuals', ok: shutdownOk });
  for (const r of results) {
    console.log(`[decoy] ${r.ok ? 'OK' : 'FAIL'} ${r.name}`);
    assert.equal(r.ok, true, r.name);
  }
  assert.deepEqual(errors, [], 'browser console errors');
  console.log('[decoy] all checks passed');
} finally {
  await browser?.close();
  await server.close();
}
