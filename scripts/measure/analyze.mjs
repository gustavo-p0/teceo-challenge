import { readFileSync } from 'node:fs';

function percentile(values, p) {
  return values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1] ?? null;
}

export function summarize(samples) {
  const times = [];
  let errors = 0, timeouts = 0;
  for (const { outcome, ms } of samples) {
    if (outcome === 'timeout') timeouts++;
    else if (outcome === 'error') errors++;
    else if (outcome === 'ok' && Number.isFinite(ms) && ms >= 0) times.push(ms);
    else throw new Error('Amostra inválida');
  }
  return { attempts: samples.length, errors, timeouts, p95: percentile(times, 0.95) };
}

function reduction(a, b) {
  return 100 * (a - b) / a;
}

export function analyze(pairs, seed = 8954) {
  if (!pairs.length) throw new Error('Nenhum par de sessões');
  const baseline = summarize(pairs.flatMap(pair => pair.baseline));
  const candidate = summarize(pairs.flatMap(pair => pair.candidate));
  const result = { baseline, candidate, seed, reduction: null, interval: null };
  if (!baseline.p95 || candidate.p95 === null) return result;
  result.reduction = reduction(baseline.p95, candidate.p95);
  if (pairs.length < 2 || pairs.some(pair =>
    !summarize(pair.baseline).p95 || summarize(pair.candidate).p95 === null
  )) return result;

  for (const version of ['baseline', 'candidate']) {
    const stats = result[version];
    stats.maxShiftPercent = stats.p95 ? Math.max(...pairs.map((_, i) => {
      const remaining = pairs.filter((_, j) => i !== j);
      const { p95 } = summarize(remaining.flatMap(pair => pair[version]));
      return Math.abs(reduction(stats.p95, p95));
    })) : null;
  }

  const draws = [];
  for (let i = 0; i < 10_000; i++) {
    const sample = pairs.map(() => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return pairs[Math.floor(seed / 2 ** 32 * pairs.length)];
    });
    const a = summarize(sample.flatMap(pair => pair.baseline));
    const b = summarize(sample.flatMap(pair => pair.candidate));
    draws.push(reduction(a.p95, b.p95));
  }
  result.interval = [percentile(draws, 0.025), percentile(draws, 0.975)];
  return result;
}

if (import.meta.main) {
  const pairs = JSON.parse(readFileSync(process.argv[2]));
  console.log(JSON.stringify(analyze(pairs), null, 2));
}
