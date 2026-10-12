import { createServer } from 'vite';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
const server = await createServer({ root: fileURLToPath(new URL('../../../', import.meta.url)), server: { port: 5227, hmr: false } });
await server.listen();
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const mode of ['touchMove-remaining', 'touchStart-remaining', 'touchEnd-ended']) {
  const p = await browser.newPage({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
  await p.goto(server.resolvedUrls.local[0] + '?level=1&god=1');
  await p.waitForFunction(() => __dev?.game.scene.isActive('Room'));
  await p.evaluate(() => { window.logs = []; for (const type of ['pointerdown', 'pointerup', 'pointercancel']) window.addEventListener(type, (e) => logs.push([type, e.pointerId, e.target.dataset?.control, __dev.game.scene.isActive('Pause')]), true); });
  const c = await p.context().newCDPSession(p);
  const pts = await p.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [[1,142,510],[2,768,530],[3,902,118]].map(([id,x,y]) => ({id, x:r.left+x/960*r.width,y:r.top+y/640*r.height})); });
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts.slice(0, 2) });
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
  await p.waitForFunction(() => __dev.game.scene.isActive('Pause'));
  if (mode === 'touchEnd-ended') await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: pts.slice(2) });
  else await c.send('Input.dispatchTouchEvent', { type: mode.startsWith('touchMove') ? 'touchMove' : 'touchStart', touchPoints: pts.slice(0, 2) });
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts });
  await p.waitForTimeout(350);
  console.log(mode, await p.evaluate(() => ({logs, paused: __dev.game.scene.isActive('Pause')})));
  await p.close();
}
await browser.close(); await server.close();
