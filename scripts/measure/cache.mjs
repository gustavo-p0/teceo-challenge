import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(120_000);
  await page.route('**/*', route => ['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)
    ? route.continue() : route.abort());
  const requests = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname === '/product-colors') requests.push({
      skip: Number(url.searchParams.get('skip')),
      filtered: Boolean(url.searchParams.get('productCodeOrName')),
      status: response.status(),
      bytes: Number(response.headers()['content-length']),
    });
  });
  const cardsReady = () => page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return performance.now();
  });
  const orders = async () => {
    await page.getByRole('button', { name: /olá/ }).click();
    await page.getByRole('menuitem').click();
    await page.locator('tbody tr').first().waitFor();
  };
  await page.goto('http://127.0.0.1:4173/');
  const cards = page.locator('.MuiCard-root');
  await cards.nth(9).waitFor();
  const coldMs = await cardsReady();
  assert.deepEqual(requests.map(r => r.skip), [0]);
  for (const n of [20, 30]) {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await cards.nth(n - 1).waitFor();
  }
  await page.evaluate(() => scrollTo(0, 0));
  await orders();
  const last = page.waitForResponse(r => r.url().includes('/product-colors?') && r.url().includes('skip=20'), { timeout: 360_000 });
  const start = await page.evaluate(() => {
    const start = performance.now();
    document.querySelector('a[href="/"]').click();
    return start;
  });
  await cards.nth(29).waitFor();
  const warmMs = await cardsReady() - start;
  const completedBeforeDisplay = requests.length - 3;
  await (await last).finished();
  const revalidationMs = await page.evaluate(() => performance.now()) - start;
  assert.deepEqual(requests.map(r => r.skip), [0, 10, 20, 0, 10, 20]);
  await orders();
  const search = page.getByRole('textbox', { name: 'search' });
  await search.fill('zz-no-match-89fea4');
  const filtered = page.waitForResponse(r => r.url().includes('/orders?') && r.url().includes('zz-no-match'));
  await search.press('Enter');
  await (await filtered).finished();
  const changed = page.waitForResponse(r => r.url().includes('/product-colors?') && r.url().includes('zz-no-match'));
  await page.locator('a[href="/"]').click();
  assert.equal((await (await changed).json()).count, 0);
  await page.locator('.MuiSkeleton-root').first().waitFor({ state: 'detached' });
  assert.equal(await cards.count(), 0);
  assert.equal(requests[6].filtered, true);
  assert(requests.every(r => r.status === 200));
  console.log(JSON.stringify({ coldMs, warmMs, completedBeforeDisplay, revalidationMs, requests }, null, 2));
} finally {
  await browser.close();
}
