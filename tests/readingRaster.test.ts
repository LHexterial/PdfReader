import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';

it('separates draft, upgrade and cancelled slot costs and compares only complete pixel pairs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reading-raster-'));
  try {
    const path = join(dir, 'raster.jsonl');
    const sample = {
      begin: 10, mode: 'fling', steps: 2, dpr: 2, hash: 'fixture', settled: true,
      events: [
        [0,'slot-queue',1,1], [1,'slot-start',1,1], [2,'page-ready',1], [3,'slot-end',1,1],
        [10,'slot-start',2,2], [11,'page-ready',2], [12,'draft',2,1.25],
        [13,'slot-start',-3,3], [14,'continue',2,1], [15,'slot-end',-3,3],
        [17,'continue',2,1], [20,'raster-done',2], [21,'preview',2], [22,'slot-end',2,2],
        [25,'slot-start',2,4], [26,'page-ready',2], [27,'upgrade',2,2], [29,'slot-cancel',2,4],
        [30,'slot-start',2,5], [31,'page-ready',2], [32,'upgrade',2,2],
        [35,'continue',2,1], [42,'raster-done',2], [43,'finish',2], [44,'slot-end',2,5],
      ],
    };
    const records = [0,1,2].flatMap(run=>['base','candidate'].map(build=>({
      ...sample, run, build, settled:run!==2,
      pixels:[{ page:2, width:10, height:10, hash:run===1 ? build : 'same' }],
    })));
    writeFileSync(path, records.map(r=>JSON.stringify(r)).join('\n'));
    const result = JSON.parse(execFileSync(process.execPath, ['scripts/reading-raster.mjs', path]).toString());
    expect(result.pixelPairs).toEqual({ equal:1, different:1, unchecked:1 });
    expect(result.builds.base).toMatchObject({
      runs:3, starts:9, completed:6, cancelled:3, slotMsPerRun:30,
      phases:{
        'draft@1.25': { count:3, worker:3, getPage:{mean:1}, setup:{mean:1}, toFirstContinue:{mean:2},
          afterFirstContinue:{mean:6}, pdfjs:{mean:8}, show:{mean:1}, total:{mean:11} },
        'upgrade@2': { count:3, previewLifetime:{mean:22} },
      },
    });
    const direct = { ...sample, run:0, build:'direct', events:[
      [10,'slot-start',2,1], [11,'page-ready',2], [12,'full',2,2], [15,'continue',2,1],
      [22,'raster-done',2], [23,'finish',2], [24,'slot-end',2,1],
    ] };
    writeFileSync(path, [direct,records[0]].map(r=>JSON.stringify(r)).join('\n'));
    const matched = JSON.parse(execFileSync(process.execPath, ['scripts/reading-raster.mjs', path]).toString());
    expect(matched.matched['base@1.25 vs direct@2']).toMatchObject({
      count:1, draft:{mean:11}, full:{mean:13},
    });
  } finally {
    rmSync(dir, {recursive:true, force:true});
  }
});
