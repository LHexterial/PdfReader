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

it('checks each soak endpoint separately and accounts for shared resources only once', () => {
  const dir = mkdtempSync(join(tmpdir(), 'soak-summary-'));
  try {
    const path = join(dir, 'soak.jsonl');
    const view = (y: number, painted = true) => ({ y, painted, front: 2 ** 20, back: 0 });
    const header = { mode: 'soak', path: 'split', limits: [100, 110] };
    const samples = [1000, 300000, 301000].map((ms, i) => ({
      ms, memory: { workingSetSize: (100 + i * 10) * 1024 },
      cache: 8 * 2 ** 20, peakWork: 3 * 2 ** 20, pending: i === 2 ? 128 : 0, scratch: 0,
      checkpoints: [[view(100), view(0, i !== 1)], [view(0), view(i === 2 ? 100 : 110)]],
      painted: i !== 1, errors: 0, blits: 2, draws: 1,
    }));
    writeFileSync(path, [header, ...samples].map(row => JSON.stringify(row)).join('\n'));
    const output = execFileSync(process.execPath, ['scripts/reading-summary.mjs', path]);
    expect(JSON.parse(output.toString())).toMatchObject({
      samples: 3, unpainted: 1, fiveMinuteMiB: [105, 120], maxCacheMiB: 8, maxWorkMiB: 3,
      busyReturns: 1, blits: 6, draws: 3, errors: 0,
      panes: [{ stops: 6, unpainted: 0, offTarget: 0 }, { stops: 6, unpainted: 1, offTarget: 1 }],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('combines proportional resident and swapped memory before taking window medians', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memory-summary-'));
  try {
    const path = join(dir, 'memory.jsonl');
    const rows = [[1000, 500, 100], [2000, 450, 250], [300000, 600, 50], [300001, 400, 250]];
    writeFileSync(path, rows.map(([cycleMs, resident, swap]) =>
      JSON.stringify({ cycleMs, Pss: resident * 1024, SwapPss: swap * 1024 })).join('\n'));
    const output = execFileSync(process.execPath, ['scripts/reading-summary.mjs', path]);
    expect(JSON.parse(output.toString()).windows).toEqual([
      { window: 1, samples: 3, totalMiB: 650, swapMiB: 100 },
      { window: 2, samples: 1, totalMiB: 650, swapMiB: 250 },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
