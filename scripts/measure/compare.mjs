import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

function hash(value) {
  const json = JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
  return createHash('sha256').update(json).digest('hex');
}

export function fingerprint(page) {
  return {
    count: page.count, rows: page.data.length,
    ids: hash(page.data.map(item => item.id)), response: hash(page),
  };
}

export async function compare(origin, route) {
    assert(['product-colors', 'orders'].includes(route));
    const golden = JSON.parse(readFileSync(new URL(`./golden/${route}.json`, import.meta.url)));
    const catalog = route === 'product-colors';
    let first;
    for (const { scenario, skip, ...expected } of golden.samples) {
      const url = new URL(route, origin);
      url.searchParams.set('limit', golden.limit);
      url.searchParams.set('skip', skip);
      const key = catalog ? 'productCodeOrName' : 'customerNameOrEmail';
      if (scenario === 'empty') url.searchParams.set(key, 'zz-no-match-89fea4');
      if (scenario === 'short') url.searchParams.set(key, catalog ? '0' : '@');
      if (scenario === 'name') url.searchParams.set(key, 'ana');
      if (scenario === 'specific') url.searchParams.set(key, catalog ? first.product.code : first.customer.email);
      const response = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      assert.equal(response.status, 200);
      const page = await response.json();
      assert.deepEqual(fingerprint(page), expected, `${route}: divergência em ${scenario}`);
      if (scenario === 'first') first = page.data[0];
      console.log(route, scenario, expected.rows, 'OK');
    }
    return first;
}

if (import.meta.main) {
  const routes = process.argv.slice(2);
  for (const route of routes.length ? routes : ['product-colors', 'orders']) {
    await compare(process.env.API ?? 'http://127.0.0.1:3000', route);
  }
}
