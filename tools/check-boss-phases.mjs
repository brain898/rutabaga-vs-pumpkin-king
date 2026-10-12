// npm run build && node tools/check-boss-phases.mjs
// 验证实际构建的两管血、无敌吼叫、远程压迫；路线验证包含奖励房最短战斗路径。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { preview } from 'vite';
import { chromium } from 'playwright';
import { CONFIG, cells, TUNER_STATUS } from '../src/config/index.js';
import { firstNode, nextOptions, totalRooms } from '../src/core/route.js';

const routeCheck = process.argv.includes('--route');
if (routeCheck) {
  assert.deepEqual(CONFIG.levels.map((lv) => lv.length), [5, 5, 5]);
  assert.equal(totalRooms(), 15);
  assert.equal(CONFIG.route.maxPerLevel.treasure, 1);
  assert.equal(CONFIG.route.maxPerLevel.slots, 1);
  // 穷举每关所有可能的房间类型路线，而不依赖一次随机抽门。
  for (let level = 1; level <= CONFIG.levels.length; level++) {
    const lv = CONFIG.levels[level - 1];
    const paths = (depth, used, fights) => {
      if (depth === lv.length - 1) { assert.ok(fights + 1 >= 3); return; }
      for (const type of ['combat', 'elite', 'treasure', 'slots']) {
        const cap = CONFIG.route.maxPerLevel[type];
        if (cap != null && (used[type] || 0) >= cap) continue;
        paths(depth + 1, { ...used, [type]: (used[type] || 0) + 1 }, fights + Number(type === 'combat' || type === 'elite'));
      }
    };
    paths(1, {}, 1);
    for (let trial = 0; trial < 100; trial++) {
      let node = firstNode(level), used = {}, seen = 1, fights = 1;
      while (node.depth < lv.length - 1) {
        const options = nextOptions(node, used);
        if (level === 1 && node.depth === 0) assert.ok(options.some((n) => n.type === 'treasure'));
        const next = options.find((n) => n.type === 'treasure' || n.type === 'slots') || options[0];
        assert.equal(next.depth, node.depth + 1);
        if (next.type === 'treasure' || next.type === 'slots') used[next.type] = (used[next.type] || 0) + 1;
        fights += Number(next.fight); seen++; node = next;
      }
      assert.equal(seen, 5); assert.ok(fights >= 3);
      assert.equal(node.type, lv.last.type);
      const after = nextOptions(node, used);
      if (level === 3) assert.deepEqual(after, []);
      else assert.equal(after[0].level, level + 1);
    }
  }
  console.log('PASS: 15 rooms, exhaustive minimum 3 fights/field, reward caps, tutorial treasure, guards and final boss');
}
assert.equal(TUNER_STATUS.error, null);
assert.deepEqual(TUNER_STATUS.skipped, []);

const server = await preview({ preview: { port: 4187, strictPort: false } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const base = server.resolvedUrls.local[0];
const shots = 'tools/test/boss-phases';
fs.mkdirSync(shots, { recursive: true });
async function open(query) {
  await page.goto(base + query);
  await page.waitForFunction(() => window.__dev?.bossInRoom()?.spawnT <= 0);
}
try {
  await open('?boss=1&god=1');
  const phase = await page.evaluate(() => {
    const d = window.__dev, b = d.bossInRoom();
    if (b.hp !== 1500 || b.phase !== 1) throw new Error('not a full first bar');
    b.takeHit(1350, {});
    if (b.hp !== 150 || b.phase !== 1) throw new Error('enraged before empty');
    d.bossAttack('charge');
    b.slowT = 10; b.slowF = 0;
    b.takeHit(99999, {});
    const hp = b.hp; b.takeHit(99999, {});
    if (b.hp !== hp) throw new Error('roar took damage');
    return { hp: b.hp, max: b.maxHp, phase: b.phase, state: b.state, hittable: b.hittable, alive: b.alive, timer: b.t, slow: b.slowT, warns: b.warns.length };
  });
  assert.deepEqual(phase, { hp: 750, max: 1500, phase: 2, state: 'roar', hittable: false, alive: true, timer: 0.8, slow: 0, warns: 0 });
  await page.screenshot({ path: `${shots}/phase2-roar.png` });
  await page.waitForFunction(() => window.__dev.bossInRoom()?.hittable, null, { timeout: 5000 });
  await page.screenshot({ path: `${shots}/phase2-half-health.png` });
  await page.evaluate(() => window.__dev.bossInRoom().takeHit(750, {}));
  await page.waitForFunction(() => window.__dev.game.scene.isActive('Victory'));
  console.log('PASS: 1500 -> 150 remains phase1 -> lethal overflow refills 750; immediate invulnerable roar (0.8s), slow cleared, phase2 death -> Victory');

  for (const query of ['?boss=15&god=1', '?boss=50&phase=2&god=1']) {
    await open(query);
    assert.equal(await page.evaluate(() => window.__dev.bossInRoom().phase), 2);
    assert.equal(await page.evaluate(() => window.__dev.bossInRoom().hp), query.includes('boss=15') ? 225 : 750);
  }
  await open('?boss=1&god=1');
  const pressure = await page.evaluate(() => {
    const d = window.__dev, b = d.bossInRoom(), p = d.ctx().player;
    d.game.loop.sleep(); d.give('bow');
    b.body.body.reset(700, 250); p.body.body.reset(130, 530);
    b.enterGap(); b.thinkGap();
    const speed = Math.hypot(b.body.body.velocity.x, b.body.body.velocity.y);
    b.nextMove();
    const first = { state: b.state, count: b.bombs.length };
    for (const bomb of b.bombs) bomb.destroy(); b.bombs = [];
    d.bossPhase2(); b.endRoar();
    const cases = [];
    const bounds = d.ctx().room.bounds, m = 0.3 * 64;
    for (const [x, y, vx, vy] of [[450, 400, 200, 0], [450, 400, 0, 0], [bounds.left + m, bounds.top + m, -200, -200], [bounds.right - m, bounds.bottom - m, 200, 200]]) {
      p.body.body.reset(x, y); p.body.body.setVelocity(vx, vy);
      b.startBomb();
      cases.push(b.bombs.map((bomb) => ({ x: bomb.tx, y: bomb.ty })));
      for (const bomb of b.bombs) bomb.destroy(); b.bombs = [];
    }
    d.game.loop.wake();
    return { speed, first, cases, spread: d.CONFIG.boss.bomb.spread, cfg: { walk: d.CONFIG.boss.walkSpd, stop: d.CONFIG.boss.walkStopDist, gap: d.CONFIG.boss.gap, gap2: d.CONFIG.boss.gapEnraged, damage: [d.CONFIG.boss.charge.dmg, d.CONFIG.boss.bomb.dmg, d.CONFIG.boss.stomp.dmg] } };
  });
  assert.equal(pressure.speed, cells(2));
  assert.deepEqual(pressure.first, { state: 'bomb', count: 2 });
  assert.deepEqual(pressure.cfg, { walk: 2, stop: 3, gap: 1.5, gap2: 1, damage: [25, 25, 35] });
  for (const points of pressure.cases) {
    assert.equal(points.length, 3);
    for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) >= cells(pressure.spread) - 0.01);
  }
  console.log('PASS: Bow, 2-cell/s chase, 3-cell stop, far-distance bomb priority; 2/3 bombs separated at rest, moving and corners; existing damage and faster imported cadence retained');
  if (routeCheck) {
    await page.evaluate(() => window.__dev.goto('guard', 1));
    await page.waitForFunction(() => window.__dev.ctx()?.info.type === 'guard');
    assert.equal(await page.evaluate(() => window.__dev.run.node.depth), 4);
    await page.evaluate(() => window.__dev.game.scene.getScene('Room').scene.start('GameOver'));
    await page.waitForFunction(() => window.__dev.game.scene.isActive('GameOver'));
    assert.ok(await page.evaluate(() => window.__dev.game.scene.getScene('GameOver').children.list.some((o) => o.type === 'Text' && o.text.includes('/ 15'))));
    console.log('PASS: guard debug depth 4 and GameOver renders / 15 through totalRooms()');
  }
  assert.deepEqual(errors, []);
  console.log('PASS: no browser console errors');
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
