// node scripts/reading-workers.mjs [--detail] FILE.jsonl[.gz] ...
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';

const round = t=>Math.round(t*10)/10;
function analyze(run) {
  const parses = run.workers.filter(x=>x.type==='parse');
  const renders = run.workers.filter(x=>x.type==='render');
  const pages = new Map(parses.map(x=>[x.proxy,x.page]));
  const active = new Map(), used = new Set(), rows = [];
  let unmatched = 0;
  for (const [time,event,page,id] of run.events) {
    if (!(page>0)) continue; // skip cache warmup
    if (event==='slot-start') active.set(page,{id,start:time});
    const job = active.get(page);
    if (!job) continue;
    if (event==='slot-cancel' || event==='slot-end') {
      if (job.id===id) active.delete(page);
      continue;
    }
    if (event==='full' || event==='draft' || event==='upgrade') {
      job.kind = event;
      job.request = time;
    }
    if (event!=='raster-done' || job.start<run.begin) continue;
    // The worker and document use different time origins. After conversion,
    // allow sub-millisecond clock rounding. Do not guess on ambiguous matches.
    const matches = renders.filter(x=>pages.get(x.proxy)===page && !used.has(x.id)
      && x.start >= job.request-0.5 && x.end <= time+0.5);
    if (matches.length!==1) {
      unmatched++;
      continue;
    }
    const r = matches[0];
    used.add(r.id);
    const parse = parses.filter(p=>p.proxy===r.proxy && p.start>=job.request-0.5 && p.end<=time+0.5);
    const p = parse.length===1 ? parse[0] : null;
    rows.push({run:run.run, page, kind:job.kind, id:r.id, ops:r.ops, chunks:r.chunks,
      slices:r.slices, texts:r.texts,
      // Parser wall time overlaps renderer work and must not be added to it.
      parse:p ? p.end-p.start : null, parseSetup:p ? p.ready-p.start : null,
      parseTail:p ? time-p.end : null,
      toRenderer:r.start-job.request, initialize:r.ready-r.start, firstDispatch:r.first-r.ready,
      between:r.frame-r.first-r.work, inside:r.work-r.draw, draw:r.draw, text:r.text,
      publish:r.end-r.frame, delivery:time-r.end, total:time-job.request});
  }
  return {rows,unmatched};
}

function summarize(rows) {
  const stats = {count:rows.length, freshParses:rows.filter(r=>r.parse!=null).length};
  for (const key of ['ops','chunks','slices','texts','parse','parseSetup','parseTail','toRenderer',
    'initialize','firstDispatch','between','inside','draw','text','publish','delivery','total']) {
    const values = rows.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    if (values.length) stats[key] = {
      mean:round(values.reduce((s,n)=>s+n,0)/values.length),p95:round(values[Math.ceil(.95*values.length)-1]),
    };
  }
  return stats;
}

const args = process.argv.slice(2);
for (const path of args.filter(s=>s!=='--detail')) {
  const bytes = readFileSync(path);
  const raw = path.endsWith('.gz') ? gunzipSync(bytes) : bytes;
  const records = raw.toString().trim().split('\n').map(line=>JSON.parse(line)).filter(r=>r.workers);
  if (!records.length) throw Error('No worker profiles found. Set PROFILE_BUILD to the profiled build argument.');
  for (const [group,runs] of Map.groupBy(records,r=>[basename(r.build),r.hash,r.mode,r.steps,r.dpr,r.chunkSize??1000].join('/'))) {
    const analyzed = runs.map(analyze);
    const rows = analyzed.flatMap(r=>r.rows);
    const phases = Object.fromEntries([...Map.groupBy(rows,r=>r.kind)].map(([kind,list])=>[kind,summarize(list)]));
    console.log(JSON.stringify({file:basename(path),group,runs:runs.length,
      unmatched:analyzed.reduce((n,r)=>n+r.unmatched,0),phases,
      ...(args.includes('--detail') ? {rows} : {})}));
  }
}
