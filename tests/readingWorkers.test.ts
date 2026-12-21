import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, it } from 'vitest';

it('instruments only the in-memory worker sources and rejects unsupported chunk sizes', () => {
  const program = `
    const probes = require('./scripts/reading-worker-probes.cjs');
    const assert = require('node:assert/strict');
    for (const n of [500, 1000, 2000]) {
      const {worker, renderer} = probes(n);
      assert(worker.includes('static CHUNK_SIZE = '+n+';'));
      assert(worker.includes('task.readingStart'));
      assert(renderer.includes('probe.draw +='));
      assert(renderer.includes('probe.work +='));
    }
    assert.throws(()=>probes(0), /chunk size/);
  `;
  expect(() => execFileSync(process.execPath, ['-e', program])).not.toThrow();
});

it('matches worker records by page and time, excluding warmup and ambiguous completions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reading-workers-'));
  try {
    const path = join(dir, 'workers.jsonl.gz');
    const task = {
      type:'render', proxy:9, id:1, start:30, ready:32, first:42, frame:78,
      end:85, work:26, draw:24, text:5, texts:10, chunks:2, slices:3, ops:40,
    };
    const run = {
      build:'profile', run:0, mode:'fling', steps:24, dpr:2, hash:'fixture', begin:10,
      workers:[
        task, {...task,id:2,proxy:7},
        {type:'parse', page:3, proxy:9, start:22, ready:25, end:58},
        {type:'parse', page:4, proxy:7, start:24, ready:26, end:60},
      ],
      events:[
        [11,'slot-start',-4,1], [15,'slot-start',3,2], [20,'full',3],
        [90,'raster-done',3], [91,'slot-end',3,2],
        [95,'slot-start',3,3], [96,'draft',3], [100,'slot-cancel',3,3],
      ],
    };
    const ambiguous = {...run,run:1,workers:[...run.workers,{...task,id:3}]};
    writeFileSync(path,gzipSync([run,ambiguous].map(r=>JSON.stringify(r)).join('\n')));
    const result = JSON.parse(execFileSync(process.execPath, ['scripts/reading-workers.mjs','--detail',path]).toString());
    expect(result).toMatchObject({runs:2, unmatched:1, phases:{full:{count:1, freshParses:1}}});
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      page:3, parse:36, parseSetup:3, parseTail:32, toRenderer:10, initialize:2,
      firstDispatch:10, between:10, inside:2, draw:24, text:5, publish:7, delivery:5, total:70,
    });
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});
