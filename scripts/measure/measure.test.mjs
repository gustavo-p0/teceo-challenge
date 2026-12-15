import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { collect, sessions } from './collect.mjs';
import { fingerprint } from './compare.mjs';
import { analyze, summarize } from './analyze.mjs';

const ok = ms => ({ ms, outcome: 'ok' });

test('interrompe a coleta na falha de aquecimento ou primeira expiração', async () => {
  for (const warmup of [0, 1]) {
    let calls = 0;
    const samples = await sessions({ pairs: 2, warmup, attempts: 3 }, async () => {
      calls++;
      return { outcome: warmup ? 'error' : 'timeout' };
    });
    assert.equal(calls, 1);
    assert.equal(samples[0].invalid, true);
    assert.equal((warmup ? samples[0].warmup : samples[0]).baseline.length, 1);
  }
});

test('detecta p95 sensível a um único par de sessões', () => {
  const pairs = Array.from({ length: 10 }, () => ({
    baseline: [ok(100), ok(100)], candidate: [ok(80), ok(80)],
  }));
  pairs[0].baseline = [ok(200), ok(200)];
  const result = analyze(pairs);
  assert.equal(result.baseline.maxShiftPercent, 50);
  assert.equal(result.candidate.maxShiftPercent, 0);
});

test('alterna versões e separa o aquecimento das medições de cada sessão', async () => {
  const calls = [];
  const result = await sessions({ pairs: 2, warmup: 1, attempts: 2 }, async version => {
    calls.push(version);
    return ok(calls.length);
  });
  assert.deepEqual(calls, [...Array(3).fill('baseline'), ...Array(6).fill('candidate'), ...Array(3).fill('baseline')]);
  assert.deepEqual(result[1].baseline, [ok(11), ok(12)]);
  assert.deepEqual(result[0].warmup.candidate, [ok(4)]);
  assert.equal(analyze(result).baseline.attempts, 4);
});

test('p95 usa a posição arredondada para cima e mantém todas as tentativas no denominador', () => {
  const samples = [...Array.from({ length: 20 }, (_, i) => ok(i + 1)), { outcome: 'timeout' }, { outcome: 'error' }];
  assert.deepEqual(summarize(samples), { attempts: 22, errors: 1, timeouts: 1, p95: 19 });
  assert.equal(summarize(samples.slice(1, 20)).p95, 20);
  assert.equal(summarize([{ outcome: 'timeout' }]).p95, null);
});

test('reamostra pares inteiros, mesmo quando as sessões têm velocidades diferentes', () => {
  const pairs = [100, 500, 200].map(ms => ({
    baseline: [ok(ms), ok(ms / 2)], candidate: [ok(ms * 0.8), ok(ms * 0.4)],
  }));
  const result = analyze(pairs);
  assert.equal(result.reduction, 20);
  assert.deepEqual(result.interval, [20, 20]);
  assert.throws(() => analyze([]));
  pairs[0].candidate = [{ outcome: 'error' }];
  assert.equal(analyze(pairs).interval, null);
});

test('compara as páginas sem confundir a ordem das chaves com a dos pedidos', () => {
  const a = { id: 'a', price: null };
  const b = { id: 'b', price: 0 };
  const page = { data: [a, b], count: 3 };
  const ref = fingerprint(page);
  assert.deepEqual(fingerprint({ count: 3, data: [{ price: null, id: 'a' }, b] }), ref);
  assert.notEqual(fingerprint({ ...page, data: [b, a] }).ids, ref.ids);
  assert.notEqual(fingerprint({ ...page, data: [{ ...a, price: 0 }, b] }).response, ref.response);
  assert.notEqual(fingerprint({ ...page, count: 2 }).response, ref.response);
});

test('distingue sucesso, erro HTTP e tempo excedido sem gravar o corpo', async t => {
  const server = createServer((req, res) => {
    if (req.url === '/slow') return;
    res.writeHead(req.method === 'PATCH' ? 200 : 503).end('dados');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}`;
  const success = await collect(url, 1000, { status: 'SENT' });
  assert.equal(success.outcome, 'ok');
  assert.equal(success.bytes, 5);
  assert.ok(success.ms > 0 && success.ms < 1000);
  assert.equal(JSON.stringify(success).includes('dados'), false);
  const error = await collect(url, 1000);
  assert.equal(error.status, 503);
  assert.equal(error.outcome, 'error');
  assert.equal((await collect(url + '/slow', 50)).outcome, 'timeout');
});
