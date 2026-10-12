// 构建后验证南瓜王招式切帧、阶段切换、死亡和三面栅栏场景。npm run build 后 node tools/check-boss-art.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'tools/test/boss-art');
fs.mkdirSync(shots, { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/assets/manifest.json'), 'utf8'));
for (const phase of [1, 2]) {
  const walk = manifest.anims[`boss_phase${phase}_walk`];
  assert.equal(walk.frames, 8);
  assert.equal(walk.idleFrame, 2);
  assert.equal(walk.liftFrame, 0);
  for (const move of ['charge', 'stomp', 'bomb']) {
    const pose = manifest.anims[`boss_phase${phase}_${move}`];
    assert.equal(pose.kind, 'pose');
    assert.equal(pose.frames, 4);
  }
}
assert.equal(manifest.anims.boss_phase2_special.frames, 4);
assert.equal(manifest.anims.fx_shockwave.frames, 4);
for (const level of [2, 3]) assert.equal(manifest.images[`ground_level${level}`].source, `ground_level${level}-three-sided-gates-v4.png`);

const server = await preview({ root, preview: { port: 4175, strictPort: false } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' || m.text().includes('[assets] 缺少')) errors.push(m.text()); });
const base = server.resolvedUrls.local[0];
const keyFor = (phase, move) => `boss_phase${phase}_${move}`;

async function capture(key, frame, name) {
  try { await page.waitForFunction(([key, frame]) => {
    const s = window.__dev.bossInRoom()?.view.sprite;
    if (s?.texture.key !== key || (frame != null && s.frame.name !== frame)) return false;
    window.__dev.game.loop.sleep();
    return true;
  }, [key, frame], { timeout: 15000, polling: 'raf' }); } catch (e) {
    console.log('capture failed:', key, frame, await page.evaluate(() => {
      const k = window.__dev.bossInRoom();
      return { state: k?.state, phase: k?.phase, timer: k?.t, texture: k?.view.sprite.texture.key, frame: k?.view.sprite.frame.name, charge: k?.chargeCfg, hit: k?.hitDone, errors: window.__art };
    }));
    throw e;
  }
  if (name) await page.screenshot({ path: path.join(shots, name + '.png') });
  await page.evaluate(() => window.__dev.game.loop.wake());
}

async function force(move) {
  await page.evaluate((move) => {
    const d = window.__dev, k = d.bossInRoom();
    for (const bomb of k.bombs) bomb.destroy();
    k.bombs = [];
    k.body.body.reset(480, 350);
    d.ctx().player.body.body.reset(200, 550);
    d.bossAttack(move);
  }, move);
}

try {
  await page.goto(base + '?boss=1&god=1');
  await page.waitForFunction(() => window.__dev?.bossInRoom()?.state === 'gap');
  await page.evaluate(() => {
    const d = window.__dev, sc = d.game.scene.getScene('Room');
    for (const e of d.ctx().enemies.slice()) if (e.type !== 'king') e.die({ drops: false });
    window.__art = { shockwave: false, death: [] };
    sc.events.on('postupdate', () => {
      for (const s of sc.children.list) {
        if (s.texture?.key === 'fx_shockwave') window.__art.shockwave = true;
        if (!d.bossInRoom() && s.texture?.key === 'boss_phase2_special' && !window.__art.death.includes(s.frame.name)) window.__art.death.push(s.frame.name);
      }
    });
    d.CONFIG.boss.gap = d.CONFIG.boss.gapEnraged = 100;
    // 当前导入数值关闭了一阶段发晕，临时打开以验证那两张姿势，不改配置文件。
    d.CONFIG.boss.charge.missStun = 0.6;
  });

  for (const phase of [1, 2]) {
    if (phase === 2) {
      await page.evaluate(() => {
        const k = window.__dev.bossInRoom();
        k.enterGap();
        window.__dev.bossPhase2(15);
      });
      await capture(keyFor(2, 'special'), 0, 'phase2-roar');
      await page.waitForFunction(() => window.__dev.bossInRoom().state === 'gap');
    }
    await page.evaluate(() => {
      const k = window.__dev.bossInRoom();
      k.enterGap(100);
      k.body.body.reset(730, 260);
      window.__dev.ctx().player.body.body.reset(130, 550);
    });
    await capture(keyFor(phase, 'walk'), null, `phase${phase}-walk`);
    await force('bomb');
    for (let frame = 0; frame < 4; frame++) await capture(keyFor(phase, 'bomb'), frame, frame === 1 ? `phase${phase}-bomb` : null);
    assert.equal(await page.evaluate(() => window.__dev.bossInRoom().bombs.length), await page.evaluate(() => {
      const k = window.__dev.bossInRoom();
      return k.enraged ? k.cfg.bomb.countEnraged : k.cfg.bomb.count;
    }));
    await force('charge');
    await capture(keyFor(phase, 'charge'), 0, `phase${phase}-charge-wind`);
    await page.evaluate(() => window.__dev.ctx().player.body.body.reset(780, 480));
    await capture(keyFor(phase, 'charge'), 1, `phase${phase}-charge-go`);
    if (phase === 1) {
      await capture(keyFor(phase, 'charge'), 2, 'phase1-charge-dizzy');
      await capture(keyFor(phase, 'charge'), 3);
    }
    await force('stomp');
    for (let frame = 0; frame < 4; frame++) await capture(keyFor(phase, 'stomp'), frame, frame === 2 ? `phase${phase}-stomp-impact` : null);
    // 践踏追击应切回冲撞蓄力，而不是继续挂着践踏图。
    await capture(keyFor(phase, 'charge'), 0);
    console.log(`phase ${phase}: walk, bomb 0-3, charge, stomp 0-3 and follow-up passed`);
  }
  assert.equal(await page.evaluate(() => window.__art.shockwave), true);

  // 第一管血在出招中归零：立即打断回血吼叫，溢出伤害不带入。
  await page.evaluate(() => {
    const d = window.__dev, k = d.bossInRoom();
    k.phase = 1; k.view.setTexture('boss_phase1'); k.pendingRoar = false;
    k.hittable = true; d.bossAttack('charge'); k.takeHit(99999, {});
    if (k.phase !== 2 || k.hp !== k.maxHp * d.CONFIG.boss.phase2HpRatio || k.hittable) throw new Error('phase transition failed');
  });
  await capture('boss_phase2_special', 0);
  await page.waitForFunction(() => window.__dev.bossInRoom().hittable);

  await page.evaluate(() => window.__dev.bossInRoom().takeHit(99999, {}));
  await page.waitForFunction(() => window.__art.death.includes(3), null, { timeout: 15000 });
  assert.deepEqual(await page.evaluate(() => window.__art.death), [1, 2, 3]);
  await page.waitForFunction(() => window.__dev.scene() === 'Victory', null, { timeout: 15000 });
  await page.screenshot({ path: path.join(shots, 'victory.png') });
  console.log('immediate phase transition, death 1-3, shockwave and Victory passed');

  for (const level of [2, 3]) {
    await page.goto(base + `?level=${level}&god=1`);
    await page.waitForFunction(() => window.__dev?.scene() === 'Room');
    await page.waitForTimeout(2000);
    const ground = await page.evaluate((level) => {
      const sc = window.__dev.game.scene.getScene('Room');
      const g = sc.children.list.find((s) => s.texture?.key === `ground_level${level}`);
      return { key: g?.texture.key, ratio: g?.displayWidth / g?.displayHeight, bottom: g?.y + g?.displayHeight };
    }, level);
    assert.equal(ground.key, `ground_level${level}`);
    assert.ok(Math.abs(ground.ratio - 1.5) < 0.001, 'ground must retain source aspect ratio');
    assert.ok(ground.bottom >= 640 - 0.001, 'open floor must cover bottom edge');
    await page.screenshot({ path: path.join(shots, `level${level}-three-sided.png`) });
    console.log(`level ${level}: new ground, aspect ratio and bottom coverage passed`);
  }
  // 缺二阶段某招式的图时，仍能使用一阶段对应姿势，且状态机照常运行。
  await page.route('**/assets/manifest.json', async (route) => {
    const fallback = structuredClone(manifest);
    delete fallback.anims.boss_phase2_charge;
    await route.fulfill({ json: fallback });
  });
  await page.goto(base + '?boss=15&god=1');
  await page.waitForFunction(() => window.__dev?.bossInRoom()?.state === 'gap');
  await force('charge');
  await capture('boss_phase1_charge', 0);
  assert.equal(await page.evaluate(() => window.__dev.bossInRoom().phase), 2);
  await capture('boss_phase1_charge', 1);
  console.log('missing phase 2 pose correctly falls back to phase 1');
  assert.deepEqual(errors, []);
  console.log('No browser errors or missing assets. Screenshots: tools/test/boss-art/');
} finally {
  await browser.close();
  await server.httpServer.close();
}
