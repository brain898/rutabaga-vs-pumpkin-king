// Compare cold startup with the same 8 Mbps / 80 ms simulated connection.
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

const [target = 'local', output = 'tools/test/load-check.json'] = process.argv.slice(2);
const server = target === 'local' ? await preview({ preview: { port: 4175 } }) : null;
const url = server ? server.resolvedUrls.local[0] : target;
const browser = await chromium.launch({ headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  ...(server || !process.env.HTTPS_PROXY ? {} : { proxy: { server: process.env.HTTPS_PROXY } }),
});
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
try {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 80,
    downloadThroughput: 1_000_000, uploadThroughput: 1_000_000 });
  await page.addInitScript(() => {
    const watch = () => {
      if (window.__dev?.scene() === 'Title') window.__titleReadyMs = performance.now();
      else requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__titleReadyMs > 0, null, { timeout: 120000 });
  const result = await page.evaluate(() => {
    const end = window.__titleReadyMs;
    const resources = performance.getEntriesByType('resource').filter((r) => r.responseEnd <= end);
    return { titleReadyMs: Math.round(end), requestsBeforeTitle: resources.length,
      bytesBeforeTitle: resources.reduce((n, r) => n + r.encodedBodySize, 0),
      imagesBeforeTitle: resources.filter((r) => /\.(png|jpe?g|webp)(\?|$)/.test(r.name)).length };
  });
  await page.waitForFunction(() => !window.__dev.game.scene.keys.AssetWarmup ||
    window.__dev.game.registry.get('gameAssetsReady'), null, { timeout: 120000 });
  result.gameAssetsReadyMs = await page.evaluate(() => Math.round(performance.now()));
  result.url = url;
  result.connection = '8 Mbps, 80 ms latency, fresh browser';
  result.errors = errors;
  await fs.mkdir('tools/test', { recursive: true });
  await fs.writeFile(output, JSON.stringify(result, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(result, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
  await new Promise((resolve) => server ? server.httpServer.close(resolve) : resolve());
}
