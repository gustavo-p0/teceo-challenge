import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const backend = resolve(process.env.BACKEND_DIR ?? 'backend');
const require = createRequire(resolve(backend, 'package.json'));
const commit = process.env.VERSION ?? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: backend, encoding: 'utf8' }).trim();
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');
const { DataSource } = require('typeorm');
const request = require('supertest');
const { AppModule } = require(process.env.APP_DIST ?? './backend/dist/src/app.module');

const path = process.argv[2];
if (!/^\/(orders|product-colors)\?/.test(path)) throw new Error('Informe a rota de leitura e os filtros');
const app = await NestFactory.create(AppModule, { logger: false });
try {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  const db = app.get(DataSource);
  const captured = [];
  const log = db.logger.logQuery;
  db.logger.logQuery = (sql, params) => captured.push({ sql, params });
  const { body } = await request(app.getHttpServer()).get(path).expect(200);
  db.logger.logQuery = log;
  const queries = captured.map(({ sql }) => ({ sql }));
  const plans = [];
  if (process.argv.includes('--plans')) {
    const seen = new Set();
    for (const [index, { sql, params }] of captured.entries()) {
      if (!/^SELECT\b/i.test(sql) || seen.has(sql)) continue;
      seen.add(sql);
      const [row] = await db.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`, params);
      plans.push({ index, plan: row['QUERY PLAN'][0] });
    }
  }
  const result = { commit, rows: body.data.length, count: body.count, queries, plans };
  console.log(JSON.stringify(result, (_, value) =>
    typeof value === 'string' ? value.replace(/'(?:''|[^'])*'/g, "'?'") : value, 2));
} finally {
  await app.close();
}
