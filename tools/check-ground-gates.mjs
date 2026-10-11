// 验证门洞背景、侧门触发位置及侧向进房的出生点。npm run build 后运行。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = process.env.GROUND_TEST_DIST || 'dist';
const shots = path.join(root, 'tools/test/ground-gates');
fs.mkdirSync(shots, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(root, distDir, 'assets/manifest.json'), 'utf8'));
const server = await preview({ root, build: { outDir: distDir }, preview: { port: 4176, strictPort: false } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
try {
  for (const level of [1, 2, 3]) {
    assert.equal(manifest.images[`ground_level${level}`].source, `ground_level${level}-three-sided-gates-v4.png`);
    await page.goto(server.resolvedUrls.local[0] + (level === 1 ? '?god=1' : `?level=${level}&god=1`));
    if (level === 1) {
      await page.waitForFunction(() => window.__dev?.scene() === 'Title');
      const start = await page.evaluate(() => {
        const c = document.querySelector('canvas').getBoundingClientRect();
        return { x: c.left + c.width / 2, y: c.top + c.height * 520 / 640 };
      });
      await page.mouse.click(start.x, start.y);
    }
    await page.waitForFunction(() => window.__dev?.scene() === 'Room');
    await page.waitForTimeout(1800);
    const geometry = await page.evaluate((level) => {
      const d = window.__dev, sc = d.game.scene.getScene('Room'), room = d.ctx().room;
      const bg = sc.children.list.find((s) => s.texture?.key === `ground_level${level}`);
      const y = bg.y + d.CONFIG.room.groundSideGates[`ground_level${level}`].y * bg.displayHeight;
      room.openGate();
      const gates = [];
      for (let i = 0; room.door(i); i++) {
        const door = room.door(i);
        if (door.wall === 'top') continue;
        const x = room.bounds[door.wall];
        gates.push({ wall: door.wall, y: door.img.y, expected: y,
          inside: room.isAtExit({ x, y, radius: 10 }), index: i,
          outside: room.isAtExit({ x, y: y + 130, radius: 10 }) });
      }
      return { ratio: bg.displayWidth / bg.displayHeight, bottom: bg.y + bg.displayHeight, gates };
    }, level);
    assert.equal(geometry.ratio, 1.5);
    assert.ok(geometry.bottom >= 640);
    assert.equal(geometry.gates.length, 2);
    for (const g of geometry.gates) {
      assert.ok(Math.abs(g.y - g.expected) < 0.1);
      assert.equal(g.inside, g.index);
      assert.equal(g.outside, -1);
    }
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.__dev.game.scene.getScene('Room').children.list.filter(s => s.type === 'Graphics' && s.depth === -998).length), 0, 'no flat-color fence patch');
    await page.screenshot({ path: path.join(shots, `level${level}-open.png`) });
    for (const entry of ['left', 'right']) {
      await page.evaluate((entry) => {
        const d = window.__dev;
        d.run.enterNode(d.run.node, entry);
        d.game.scene.getScene('Room').scene.restart();
      }, entry);
      await page.waitForTimeout(400);
      const spawn = await page.evaluate((level) => {
        const d = window.__dev, room = d.ctx().room;
        const bg = d.game.scene.getScene('Room').children.list.find(s => s.texture?.key === `ground_level${level}`);
        return { y: room.playerStart.y, expected: bg.y + d.CONFIG.room.groundSideGates[`ground_level${level}`].y * bg.displayHeight };
      }, level);
      assert.ok(Math.abs(spawn.y - spawn.expected) < 0.1);
    }
    console.log(`level ${level}: source, side exits, entry alignment and no ground patch passed`);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.httpServer.close();
}
