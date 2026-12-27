// Exercise the production bundle in isolation. No user saves are read or changed.
import { preview } from 'vite';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const out = 'tools/test/night';
fs.mkdirSync(out, { recursive: true });
const server = await preview({ preview: { port: 4191, strictPort: false } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const errors = [];
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  page.on('pageerror', e => { errors.push(String(e)); console.error(e); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  await page.addInitScript(() => localStorage.setItem('rutabaga.lang', 'zh'));
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 });
  const shot = name => page.screenshot({ path: out + '/' + name + '.png' });
  const base = server.resolvedUrls.local[0];
  await page.goto(base + '?level=1&god=1');
  await wait(() => window.__dev?.scene() === 'Chapter' || window.__dev?.ctx()?.enemies.length);
  await page.waitForTimeout(1050);
  await page.keyboard.press('Space');
  await wait(() => __dev.scene() === 'Map');
  assert.ok(await page.evaluate(() => __dev.ctx().enemies.length === 0 && __dev.game.textures.exists('route_night')));
  await shot('arrival');
  await page.mouse.click(825, 586);
  await wait(() => __dev.scene() === 'Room' && __dev.ctx().enemies.length > 0);
  await wait(() => __dev.music.state().ambience === 'field');
  await page.evaluate(() => {
    for (const e of __dev.ctx().enemies) { e.think = () => e.stop(); e.stop(); }
  });
  await page.waitForTimeout(420);
  await shot('field');
  await page.mouse.click(710, 32);
  await wait(() => __dev.scene() === 'Map');
  await page.keyboard.press('Escape');
  await wait(() => __dev.scene() === 'Room');
  await page.evaluate(() => {
    const { player:p, enemies:es } = __dev.ctx();
    p.body.body.reset(480, 400);
    es[0].body.body.reset(458, 434); es[1].body.body.reset(502, 434);
  });
  await wait(() => __dev.ctx().enemies.every(e => e.view.sprite.alpha < 0.65 && e.spawnT <= 0));
  await shot('crowd');
  await page.evaluate(() => {
    const es = __dev.ctx().enemies;
    es[0].body.body.reset(340, 190); es[1].body.body.reset(620, 190);
  });
  await wait(() => __dev.ctx().enemies.every(e => e.view.sprite.alpha > 0.99));
  await page.keyboard.press('Tab');
  await wait(() => __dev.scene() === 'Map');
  await page.waitForTimeout(320);
  await shot('map');
  assert.equal(await page.evaluate(() => __dev.music.state().focus), 0.38);
  await page.keyboard.press('Tab');
  await wait(() => __dev.scene() === 'Room');
  // Use a real key event, then put a fixed incoming attack inside its invulnerability frames.
  await page.evaluate(() => {
    const p = __dev.ctx().player;
    __dev.run.lantern = 0;
    p.dodgeCd = 0.095;
    p.weapon.scd = 3;
    const roll = p.startDodge.bind(p);
    p.startDodge = (...a) => {
      roll(...a);
      p.hurt(10);
      p.hurt(10);
    };
  });
  const roll = async n => {
    await wait(() => __dev.ctx().player.dodgeCd < 0.1);
    await page.keyboard.press('Space');
    await wait(n => __dev.ctx().player.perfectChain === n, n);
  };
  await roll(1);
  assert.ok(await page.evaluate(() => __dev.ctx().player.weapon.scd > 0 && __dev.run.lantern === 20));
  await roll(2);
  assert.ok(await page.evaluate(() => __dev.ctx().player.weapon.scd === 0 && __dev.run.lantern === 40));
  await roll(3);
  assert.equal(await page.evaluate(() => __dev.run.lantern), 72);
  await page.waitForTimeout(245);
  await shot('chain');
  const result = await page.evaluate(() => {
    const p = __dev.ctx().player, run = __dev.run;
    const tests = {};
    for (const id of ['hammer','staff','bow','sword','axe']) {
      run.replaceWeapon(0, id);
      const w = p.weapon;
      if (id === 'axe') { w.throwAxe(0); w.release(0); }
      else w.scd = 3;
      p.startDodge(1,0);
      tests[id] = id === 'axe' ? w.state === 'hand' && !w.shot && !w.hidden : w.scd === 0;
    }
    delete p.startDodge;
    p.startDodge(1,0);
    for (let i=0;i<8;i++) p.update(0.05);
    tests.miss = p.perfectChain === 0;
    p.lunge(0,20,0.18);
    p.hurt(5);
    tests.lunge = p.perfectChain === 0;
    p.perfectChain = 2;
    p.dodgeInv = 0; p.inv = 0; run.god = false;
    p.hurt(5);
    tests.hit = p.perfectChain === 0;
    p.dodgeCd = 0.1; p.dodgeQueued = true; p.update(0.02);
    tests.buffer = p.dodgeBufT > 0 && !p.rolling;
    p.clearBuffer();
    tests.cancel = p.dodgeBufT === 0 && p.skillBufT === 0;
    return tests;
  });
  console.log('chain', result);
  assert.ok(Object.values(result).every(Boolean));
  for (const [type, level, track, ambience] of [['combat',3,'battle','fireplace'],['combat',4,'battle','vault'],['rest',4,'battle','fireplace']]) {
    await page.evaluate(([type,level]) => __dev.goto(type,level), [type,level]);
    await wait(([track,ambience]) => __dev.music.state().track === track && __dev.music.state().ambience === ambience, [track,ambience]);
  }
  const counters = await page.evaluate(() => {
    const p = __dev.ctx().player, run = __dev.run;
    run.god = false;
    run.replaceWeapon(0, 'sword');
    const hp = run.hp, freshRoom = p.perfectChain === 0;
    __dev.spawn('vamp');
    const e = __dev.ctx().enemies.at(-1);
    const bite = (age, exit) => {
      p.body.setPosition(420, 400); e.body.setPosition(460, 400);
      e.cd = 0; e.think(0.02);
      if (e.state !== 'bite') throw new Error('No bite wind-up');
      e.think(e.t - age);
      p.startDodge(-1, 0);
      p.rollWindow -= age;
      if (exit) p.body.setPosition(320, 400);
      e.think(age + 0.001);
      return p.perfectChain;
    };
    const early = bite(0.21, true);
    const escape = bite(0.10, true);
    p.weapon.scd = 3;
    const through = bite(0.07, false);
    p.secondaryQueued = true;
    for (let i = 0; i < 13; i++) p.update(0.02);
    return { freshRoom, early, escape, through, safe: run.hp === hp, counter: p.lungeT > 0 && p.weapon.scd > 0 };
  });
  console.log('bite and buffered counter', counters);
  assert.deepEqual(counters, {freshRoom:true, early:0, escape:1, through:2, safe:true, counter:true});
  await page.goto(base + '?boss=1');
  await wait(() => ['Room', 'Dialogue'].includes(window.__dev?.scene()));
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(300);
    if (await page.evaluate(() => __dev.ctx()?.enemies.some(e => e.type === 'king'))) break;
    if (await page.evaluate(() => __dev.scene() === 'Dialogue')) await page.keyboard.press('Space');
  }
  const boss = await page.evaluate(() => {
    const p = __dev.ctx().player, king = __dev.ctx().enemies.find(e => e.type === 'king');
    const run = __dev.run, hp = run.hp;
    run.god = false; run.lantern = 0;
    p.body.setPosition(king.x, king.y + 50);
    p.weapon.scd = 2;
    p.startDodge(1,0); king.stompImpact(); king.stompImpact();
    const capped = run.lantern === 20 && p.weapon.scd === 2;
    p.startDodge(1,0); king.stompImpact();
    const ready = run.lantern === 40 && p.weapon.scd === 0 && hp === run.hp;
    p.dodgeInv = p.rollWindow = p.inv = 0; king.stompImpact();
    return { capped, ready, punished: run.hp < hp && p.perfectChain === 0 };
  });
  console.log('boss stomp', boss);
  assert.deepEqual(boss, { capped: true, ready: true, punished: true });
  assert.deepEqual(errors, []);
  console.log('PASS: map, focus, chain, all five weapons, cancellation, music and ambience');
} finally {
  await browser.close();
  await server.close();
}
