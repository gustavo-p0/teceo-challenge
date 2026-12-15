import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { collect } from './collect.mjs';

const require = createRequire(new URL('../../backend/package.json', import.meta.url));
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { DataSource } = require('typeorm');
const { AppModule } = require('./backend/dist/src/app.module');
const app = await NestFactory.create(AppModule, { logger: false });
try {
  const db = app.get(DataSource);
  assert.equal(db.options.host, '127.0.0.1');
  assert.equal(Number(db.options.port), 55432);
  assert.equal(db.options.database, 'teceo');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0, '127.0.0.1');
  const url = `${await app.getUrl()}/orders`;
  const read = () => db.query('SELECT id, status, updated_at::text FROM orders ORDER BY id LIMIT 101');
  const before = await read();
  assert.equal(before.length, 101);
  const samples = [];
  for (const size of [0, 1, 10, 50, 100]) {
    const orderIds = before.slice(0, size || 1).map(order => order.id);
    const status = before[0].status === 'SENT' ? 'CANCELED' : 'SENT';
    const send = () => size ? collect(url, 30_000, { orderIds, status })
      : collect(`${url}/${orderIds[0]}`, 30_000, { status });
    const sample = { route: size ? 'batch' : 'single', size: orderIds.length, attempts: [], updates: 0 };
    for (let i = 0; i < 6; i++) {
      const log = db.logger.logQuery;
      try {
        if (i === 5) db.logger.logQuery = sql => { if (/^UPDATE\b/i.test(sql)) sample.updates++; };
        const result = await send();
        db.logger.logQuery = log;
        if (i < 5) sample.attempts.push(result);
        assert.equal(result.outcome, 'ok');
        const after = await read();
        assert(after.slice(0, orderIds.length).every(order => order.status === status));
        assert.deepEqual(after.slice(orderIds.length), before.slice(orderIds.length));
      } finally {
        db.logger.logQuery = log;
        await db.query(`UPDATE orders o SET status = s.status, updated_at = s.updated_at
          FROM json_populate_recordset(NULL::orders, $1::json) s WHERE o.id = s.id`,
          [JSON.stringify(before.slice(0, orderIds.length))]);
        assert.deepEqual(await read(), before);
      }
    }
    samples.push(sample);
  }
  console.log(JSON.stringify(samples, null, 2));
} finally {
  await app.close();
}
