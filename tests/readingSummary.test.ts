import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('separates queued cancellations, interrupted renders and return samples in paired traces', () => {
  const raw = 'reports/reading-performance/perf9/raw';
  const output = execFileSync(process.execPath, [
    'scripts/reading-summary.mjs', raw + '/retrace-36.jsonl.gz', raw + '/fling-up-24.jsonl.gz',
  ], { encoding: 'utf8' });
  const [base, candidate, upward] = output.trim().split('\n').map(line => JSON.parse(line));
  expect(base).toMatchObject({
    cancels: 158, queuedCancels: 135, runningCancels: 23, returnMissing: 74, returnValid: 160,
  });
  expect(candidate).toMatchObject({
    cancels: 155, queuedCancels: 135, runningCancels: 20, returnMissing: 78, returnValid: 160,
  });
  expect(upward).toMatchObject({ returnMissing: 0, returnValid: 0 });
});
