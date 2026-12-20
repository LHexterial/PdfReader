import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

it('keeps split pane recovery and missed observations independent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'split-summary-'));
  try {
    const path = join(dir, 'split.jsonl');
    const records = [
      [{ blank: 2, valid: 12, recovery: 100 }, { blank: 3, valid: 11, recovery: null }],
      [{ blank: 1, valid: 11, recovery: 200 }, { blank: 5, valid: 12, recovery: 300 }],
    ].map(panes => JSON.stringify({ build: 'dist', hash: 'fixture', mode: 'split-fling', dpr: 2, panes }));
    writeFileSync(path, records.join('\n'));
    const output = execFileSync(process.execPath, ['scripts/reading-summary.mjs', path]);
    expect(JSON.parse(output.toString()).panes).toEqual([
      { missing: 3, valid: 23, recoveryMedian: 150, recoveryP95: 200, unsettled: 0 },
      { missing: 8, valid: 23, recoveryMedian: 300, recoveryP95: 300, unsettled: 1 },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
