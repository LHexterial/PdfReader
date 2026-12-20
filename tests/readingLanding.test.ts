import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { PdfRenderScheduler } from '../src/core/pdf/renderScheduler';

it('tracks queued and running cancellations once even when the cancelled task resolves later', async () => {
  const trace = vi.fn();
  vi.stubGlobal('__readingTrace', trace);
  try {
    const scheduler = new PdfRenderScheduler(1);
    const job = { getPriority: () => 0, run: async () => {} };
    const first = scheduler.schedule({ ...job, tracePage: 3 });
    const queued = scheduler.schedule({ ...job, tracePage: -5 });
    const next = scheduler.schedule({ ...job, tracePage: 3 });
    queued.cancel();
    first.cancel();
    first.cancel();
    await Promise.allSettled([first.promise, queued.promise, next.promise]);
    expect(trace.mock.calls).toEqual([
      ['slot-queue', 3, 1], ['slot-start', 3, 1], ['slot-queue', -5, 2], ['slot-queue', 3, 3],
      ['slot-cancel', -5, 2], ['slot-cancel', 3, 1], ['slot-start', 3, 3], ['slot-end', 3, 3],
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('counts overlapping blockers once and lets another visible page limit the replay gain', () => {
  const dir = mkdtempSync(join(tmpdir(), 'landing-'));
  try {
    const path = join(dir, 'pair.jsonl');
    const sample = {
      build: 'dist', landing: [1, 2], moved: 100, settled: true, recovery: 175,
      events: [
        [0,'slot-queue',-4,1], [1,'slot-start',-4,1], [2,'slot-queue',5,2], [3,'slot-start',5,2],
        [4,'slot-queue',1,3], [5,'slot-queue',2,4], [120,'slot-cancel',-4,1],
        [120,'slot-queue',6,5], [120,'slot-start',6,5], [130,'slot-end',5,2],
        [130,'slot-yield',1,3], [130,'slot-start',1,3], [200,'slot-end',6,5], [200,'slot-start',2,4],
        [250,'finish',1], [250,'slot-end',1,3], [260,'finish',2], [260,'slot-end',2,4],
      ],
    };
    writeFileSync(path, [sample, { ...sample, settled: false }, { ...sample, landing: [3] }]
      .map(r=>JSON.stringify(r)).join('\n'));
    const output = execFileSync(process.execPath, ['scripts/reading-landing.mjs', '--detail', path]);
    const result = JSON.parse(output.toString());
    expect(result).toMatchObject({ attributed: 1, unsettled: 1, overtaken: 1, bothOutside: 1 });
    expect(result).toMatchObject({ promotions: 3, promotedLanding: 2, promotedAfterStop: 2, promotedCancelled: 0 });
    expect(result.rows[0]).toMatchObject({
      promotions: [{ page: 1, start: 30, landing: true, outcome: 'ended' }],
      slots: [{ page: -4, remaining: 20 }, { page: 5, remaining: 30 }],
      last: 2, wait: 100, raster: 60, observation: 15, overtakes: [{ page: 6, start: 20 }],
      blocked: 100, after55: 45, idealRecovery: 165, immediateRecovery: 135,
    });
    expect(result.rows[2].status).toBe('unattributed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
