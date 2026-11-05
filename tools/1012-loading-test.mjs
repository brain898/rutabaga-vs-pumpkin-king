// Exercise early skip and a failed background download against the built game.
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4176 } });
const base = server.resolvedUrls.local[0];
const manifest = JSON.parse(await fs.readFile('dist/assets/manifest.json', 'utf8'));
const startup = new Set(['title_bg', 'title_logo', 'intro_1', 'intro_2', 'intro_3', 'intro_4']
  .map((key) => new URL(manifest.images[key].url, base).href));
const browser = await chromium.launch({ headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const waitScene = (page, key) => page.waitForFunction((key) => window.__dev?.scene() === key, key, { timeout: 30000 });
const check = (value, message) => { if (!value) throw new Error(message); results.push(message); };
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const musicRequests = [];
  page.on('request', (request) => { if (request.url().includes('/music/')) musicRequests.push(request.url()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/assets/**', async (route) => {
    const url = route.request().url();
    if (/\.(png|jpg|webp)$/.test(url) && !startup.has(url)) await gate;
    await route.continue();
  });
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await waitScene(page, 'Title');
  check(!await page.evaluate(() => window.__dev.game.registry.get('gameAssetsReady')), 'Title appears while gameplay downloads are blocked');
  await page.keyboard.press('Enter');
  await waitScene(page, 'Intro');
  check(await page.evaluate(() => window.__dev.game.textures.exists('intro_1')), 'Intro has its artwork before gameplay is ready');
  await page.keyboard.press('Escape');
  await waitScene(page, 'LoadRun');
  check(!await page.evaluate(() => !!window.__dev.ctx()), 'Early skip waits without creating an incomplete room');
  check(musicRequests.length === 0, 'Music does not compete with the initial gameplay image downloads');
  release();
  await waitScene(page, 'Room');
  check(await page.evaluate((keys) => keys.every((key) => window.__dev.game.textures.exists(key)),
    [...Object.keys(manifest.images), ...Object.keys(manifest.anims)]), 'All 135 image and sprite textures exist before Room starts');
  check(errors.length === 0, 'Early skip produces no JavaScript errors');
  check(musicRequests.some((url) => url.includes('battle-')) && !musicRequests.some((url) => url.includes('boss-')),
    'Battle music starts preloading after images; Boss music remains deferred');
  await context.close();

  const failureContext = await browser.newContext();
  const failurePage = await failureContext.newPage();
  const failureErrors = [];
  failurePage.on('pageerror', (e) => failureErrors.push(String(e)));
  const heroUrl = new URL(manifest.anims.hero_walk.url, base).href;
  await failurePage.route(heroUrl, (route) => route.fulfill({ status: 503, body: 'Temporary test outage' }));
  await failurePage.goto(base, { waitUntil: 'domcontentloaded' });
  await waitScene(failurePage, 'Title');
  await failurePage.keyboard.press('Enter');
  await waitScene(failurePage, 'Intro');
  await failurePage.keyboard.press('Escape');
  await waitScene(failurePage, 'LoadRun');
  await failurePage.waitForFunction(() => window.__dev.game.registry.get('gameAssetsComplete'));
  check(await failurePage.evaluate(() => window.__dev.game.registry.get('gameAssetsFailed') > 0), 'A failed download leaves the game waiting for retry');
  await failurePage.unroute(heroUrl);
  await failurePage.keyboard.press('Enter');
  await waitScene(failurePage, 'Room');
  check(await failurePage.evaluate(() => window.__dev.game.textures.exists('hero_walk')), 'Retry downloads the missing spritesheet and enters Room');
  check(failureErrors.length === 0, 'Failed download and retry produce no JavaScript errors');
  await failureContext.close();
  await fs.writeFile('tools/test/loading-results.json', JSON.stringify({ passed: true, results }, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ passed: true, results }, null, 2));
} finally {
  await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
