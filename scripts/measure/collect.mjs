import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { analyze, summarize } from './analyze.mjs';
import { compare } from './compare.mjs';

const exec = promisify(execFile);

export async function sessions({ pairs, warmup, attempts, pilot = false }, measure) {
  if (![pairs, warmup, attempts].every(Number.isSafeInteger) || pairs < 1 || attempts < 1 || warmup < 0) {
    throw new Error('Tamanho da coleta inválido');
  }
  const result = [];
  for (let i = 0; i < pairs; i++) {
    const order = pilot ? ['baseline'] : ['baseline', 'candidate'];
    if (i % 2) order.reverse();
    const pair = { order, warmup: {} };
    result.push(pair);
    for (const version of order) {
      pair.warmup[version] = [];
      pair[version] = [];
      for (let j = 0; j < warmup + attempts; j++) {
        const samples = j < warmup ? pair.warmup[version] : pair[version];
        const sample = await measure(version);
        samples.push(sample);
        if (sample.outcome !== 'ok') {
          pair.invalid = true;
          return result;
        }
      }
    }
  }
  return result;
}

export async function collect(url, timeoutMs, patch) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('Prazo inválido');
  const args = [
    '-q', '--silent', '--globoff', '--max-time', String(timeoutMs / 1000),
    '--output', '/dev/null', '--write-out', '%{http_code} %{time_total} %{size_download}',
  ];
  if (patch) args.push('--request', 'PATCH', '--json', JSON.stringify(patch));
  let result;
  try {
    const transfer = exec('curl', [...args, '--config', '-']);
    transfer.child.stdin.end(`url = ${JSON.stringify(url)}\n`);
    result = await transfer;
  } catch (err) {
    if (!Number.isInteger(err.code) || !err.stdout) throw err;
    result = err;
  }
  const [status, seconds, bytes] = result.stdout.trim().split(' ').map(Number);
  const ok = !result.code && status >= 200 && status < 300;
  return {
    status, ms: Math.round(seconds * 1e6) / 1000, bytes,
    outcome: ok ? 'ok' : result.code === 28 ? 'timeout' : 'error',
  };
}

if (import.meta.main) {
  const dir = process.argv[2];
  const config = JSON.parse(readFileSync(`${dir}/manifest.json`));
  const urls = { baseline: process.env.BASELINE ?? 'http://127.0.0.1:3000', candidate: process.env.CANDIDATE };
  if (!/^\/(orders|product-colors)\?/.test(config.path)) throw new Error('Rota inválida');
  const route = config.path.slice(1).split('?')[0];
  if (!config.pilot) {
    if (!urls.candidate || new URL(urls.baseline).origin === new URL(urls.candidate).origin) {
      throw new Error('Informe origens distintas para BASELINE e CANDIDATE');
    }
    for (const version of ['baseline', 'candidate']) {
      const first = await compare(urls[version], route);
      const url = new URL(config.path, urls[version]);
      if (config.search === 'specific') {
        if (route === 'orders') url.searchParams.set('customerNameOrEmail', first.customer.email);
        else url.searchParams.set('productCodeOrName', first.product.code);
      }
      urls[version] = url.href;
    }
  } else {
    urls.baseline = new URL(config.path, urls.baseline).href;
  }
  const samples = await sessions(config, version => collect(urls[version], config.timeoutMs));
  const save = (name, data) => writeFileSync(`${dir}/${name}.json`, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  save('samples', samples);
  if (samples.at(-1).invalid) throw new Error('Série inválida. Confira a carga no banco antes de repetir.');
  const result = config.pilot ? summarize(samples.flatMap(pair => pair.baseline)) : analyze(samples);
  save('analysis', result);
  console.log(result);
}
