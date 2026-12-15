import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.FRONTEND ?? 'http://127.0.0.1:4173';
const browser = await chromium.launch();

async function screen(orders, count) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const requests = [];
  const writes = [];
  const rows = page.locator(orders ? 'tbody tr' : '.MuiCard-root');
  const limit = orders ? 50 : 10;
  const data = Array.from({ length: count }, (_, i) => ({
    id: String(i),
    ...(orders ? {
      status: 'DRAFT', customer: { name: `Pessoa ${i}`, email: `${i}@example.org` },
      totalValue: 10, totalQuantity: 1, totalProductColors: 1,
      averageValuePerUnit: 10, averageValuePerProductColor: 10,
    } : {
      product: { name: `Produto ${i}`, imageUrl: '' }, color: { name: 'Azul' },
      price: i < 3 ? [null, 0, 12.34][i] : 10,
    }),
  }));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    if (url.origin !== 'http://localhost:3000') return route.abort();
    if (request.method() === 'PATCH') {
      writes.push({ path: url.pathname, ...request.postDataJSON() });
      return route.fulfill({ json: {} });
    }
    const skip = Number(url.searchParams.get('skip'));
    requests.push(skip);
    const term = url.searchParams.get('customerNameOrEmail');
    const filtered = term ? data.filter(item => item.customer.name === term) : data;
    await route.fulfill({ json: { data: filtered.slice(skip, skip + limit), count: filtered.length } });
  });
  await page.goto(origin + (orders ? '/orders' : '/'));
  await page.locator(orders ? 'table' : '.MuiSkeleton-root').first()
    .waitFor({ state: orders ? 'visible' : 'detached' });
  if (count) await rows.first().waitFor();
  return { page, requests, rows, writes };
}

async function scrollToName(page, name) {
  const target = page.getByText(name, { exact: true });
  for (let attempt = 0; attempt < 100; attempt++) {
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    if (await target.count()) {
      return;
    }
    await page.waitForTimeout(50);
  }
  await target.first().waitFor({ timeout: 5000 });
}

async function pagination(orders, original) {
  const limit = orders ? 50 : 10;
  for (const count of [0, 1, limit - 1, limit, limit + 1, 2 * limit]) {
    const { page, requests, rows } = await screen(orders, count);
    for (let start = 0; start < count; start += limit) {
      const last = Math.min(start + limit, count) - 1;
      await scrollToName(page, `${orders ? 'Pessoa' : 'Produto'} ${last}`);
    }
    await page.evaluate(async () => {
      for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
    });
    if (orders && (await rows.count()) < count) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByText('Pessoa 0', { exact: true }).waitFor();
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      await page.getByText(`Pessoa ${count - 1}`, { exact: true }).waitFor();
    } else {
      const names = await rows.locator(orders ? 'th' : '.MuiCardContent-root > div').allTextContents();
      assert.deepEqual(names, Array.from({ length: count }, (_, i) => `${orders ? 'Pessoa' : 'Produto'} ${i}`));
    }
    const expected = Math.max(1, Math.ceil(count / limit) + Number(original));
    console.log(orders ? 'orders' : 'product-colors', count, requests);
    assert.deepEqual(requests, Array.from({ length: expected }, (_, i) => i * limit));
    await page.close();
  }
}

async function selection() {
  const { page, writes } = await screen(true, 51);
  const row = i =>
    page.locator('tbody tr').filter({ has: page.getByText(`${i}@example.org`, { exact: true }) });
  const toggle = i => row(i).getByRole('checkbox').click();
  async function send(i) {
    const selected = await row(i).getByRole('checkbox').isChecked();
    await row(i).getByRole('combobox').click();
    const saved = page.waitForResponse(r => r.request().method() === 'PATCH');
    await page.getByRole('option', { name: 'enviado' }).click();
    await saved;
    if (selected) {
      await page.waitForFunction(() => !document.querySelector('input:checked'));
    }
  }
  await toggle(0);
  await toggle(1);
  await send(2);
  assert.deepEqual(writes[0], { path: '/orders/2', status: 'SENT' });
  await toggle(0);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await toggle(50);
  await send(50);
  assert.deepEqual(writes[1], { path: '/orders/', status: 'SENT', orderIds: ['1', '50'] });
  await page.evaluate(() => scrollTo(0, 0));
  await toggle(1);
  const input = page.getByRole('textbox', { name: 'search' });
  await input.fill('Pessoa 3');
  await input.press('Enter');
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1);
  await toggle(3);
  await send(3);
  assert.deepEqual(writes[2], { path: '/orders/', status: 'SENT', orderIds: ['1', '3'] });
  console.log(writes);
}

try {
  const mode = process.argv[2];
  if (mode === 'scroll') {
    const samples = [];
    for (const orders of [false, true]) {
      for (const pages of [1, 3, 6]) {
        const count = pages * (orders ? 50 : 10);
        const { page, rows, requests } = await screen(orders, count);
        const stats = await page.evaluate(async ({ orders, count }) => {
          const frame = () => new Promise(requestAnimationFrame);
          const intervals = [];
          const start = await frame();
          let previous = start;
          let bottom = 0;
          while (bottom < 12 && previous - start < 30_000) {
            const now = await frame();
            intervals.push(Math.round((now - previous) * 10) / 10);
            scrollBy(0, 1.8 * (now - previous));
            previous = now;
            const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 1;
            const elements = document.querySelectorAll(orders ? 'tbody tr' : '.MuiCard-root');
            const lastVisible = orders
              ? (document.querySelector('tbody')?.textContent ?? '').includes(`Pessoa ${count - 1}`)
              : elements.length === count;
            bottom = end && lastVisible ? bottom + 1 : 0;
          }
          return {
            intervals, bottom: bottom === 12, distance: scrollY,
            virtualized: orders && document.querySelectorAll('tbody tr').length < count,
            nodes: document.querySelectorAll('*').length,
            heapBytes: performance.memory?.usedJSHeapSize,
          };
        }, { orders, count });
        if (stats.virtualized) {
          assert((await rows.count()) < count);
          await page.getByText(`Pessoa ${count - 1}`, { exact: true }).first().waitFor();
        } else {
          assert.equal(await rows.count(), count);
        }
        assert(stats.intervals.length > 10 && stats.bottom);
        samples.push({ orders, count, requests, ...stats });
        await page.close();
      }
    }
    console.log(JSON.stringify(samples));
  } else if (mode === 'clicks') {
    const samples = [];
    for (const count of [50, 150, 300]) {
      const { page } = await screen(true, count);
      for (let i = 50; i < count; i += 50) {
        await scrollToName(page, `Pessoa ${i + 49}`);
      }
      await page.evaluate(() => scrollTo(0, 0));
      await page.getByText('Pessoa 0', { exact: true }).waitFor();
      const measured = await page.evaluate(async () => {
        const frame = () => new Promise(requestAnimationFrame);
        const row = [...document.querySelectorAll('tbody tr')].find(tr =>
          tr.innerText.includes('Pessoa 0')
        );
        const box = row.querySelector('input');
        const toggle = async () => {
          const before = getComputedStyle(row).backgroundColor;
          const checked = box.checked;
          const start = performance.now();
          box.click();
          do {
            await frame();
            if (performance.now() - start > 5000) throw new Error('Seleção sem resposta');
          } while (checked === box.checked || getComputedStyle(row).backgroundColor === before);
          await frame();
          return performance.now() - start;
        };
        await frame();
        const times = [];
        for (let i = 0; i < 10; i++) times.push(await toggle());
        let formats = 0;
        const original = Intl.NumberFormat;
        Intl.NumberFormat = class extends original {
          constructor(...args) {
            super(...args);
            if (args[1]?.currency === 'BRL') formats++;
          }
        };
        await toggle();
        return { times, formats };
      });
      assert.equal(measured.times.length, 10);
      assert(measured.times.every(ms => ms > 0 && ms < 5000));
      assert.equal(measured.formats, 0);
      samples.push({ count, ...measured });
      await page.close();
    }
    console.log(JSON.stringify(samples));
  } else if (mode === 'selection') {
    await selection();
  } else if (mode === 'prices') {
    const { rows } = await screen(false, 3);
    const prices = (await rows.locator('.MuiBox-root p').allTextContents()).map(s => s.replace(/\s/g, ' '));
    assert.deepEqual(prices, ['R$ 0,00', 'R$ 0,00', 'R$ 12,34']);
    console.log(prices);
  } else {
    assert(['original', 'pagination'].includes(mode));
    for (const orders of [false, true]) await pagination(orders, mode === 'original');
  }
} finally {
  await browser.close();
}
