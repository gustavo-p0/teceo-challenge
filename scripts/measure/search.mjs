import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { collect } from './collect.mjs';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { Client } = require('pg');
const db = new Client({
  host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USERNAME,
  database: process.env.DB_DATABASE, password: process.env.DB_PASSWORD,
});
const samples = [];
await db.connect();
try {
  for (const catalog of [true, false]) {
    const route = catalog ? 'product-colors' : 'orders';
    const query = catalog
      ? `SELECT p.code FROM products p JOIN product_colors pc ON pc.product_id = p.id
         ORDER BY p.name, pc.id LIMIT 1`
      : `SELECT c.email FROM customers c JOIN orders o ON o.customer_id = c.id ORDER BY o.id LIMIT 1`;
    const [first] = (await db.query(query)).rows;
    const terms = catalog ? { short: '0', specific: first.code } : { short: '@', name: 'ana', specific: first.email };
    for (const [scenario, term] of Object.entries({ ...terms, empty: 'zz-no-match-89fea4' })) {
      const url = new URL(route, process.env.API ?? 'http://127.0.0.1:3000');
      url.searchParams.set('limit', catalog ? 10 : 50);
      url.searchParams.set('skip', 0);
      url.searchParams.set(catalog ? 'productCodeOrName' : 'customerNameOrEmail', term);
      const sample = await collect(url.href, 90_000);
      const filter = catalog
        ? 'SELECT id FROM products WHERE name ILIKE $1 OR code ILIKE $1'
        : 'SELECT id FROM customers WHERE name ILIKE $1 OR email ILIKE $1';
      const target = catalog ? 'product_colors WHERE product_id' : 'orders WHERE customer_id';
      const [counts] = (await db.query(`WITH matches AS (${filter})
        SELECT (SELECT count(*)::int FROM matches) AS sources,
               (SELECT count(*)::int FROM ${target} IN (SELECT id FROM matches)) AS results`, [`%${term}%`])).rows;
      assert.equal(counts.results === 0, scenario === 'empty');
      samples.push({ route, scenario, ...counts, ...sample });
    }
  }
  console.log(JSON.stringify(samples, null, 2));
} finally {
  await db.end();
}
