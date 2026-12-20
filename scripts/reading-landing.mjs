// node scripts/reading-landing.mjs [--detail] FILE.jsonl[.gz] ...
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';

const round = n => Math.round(n * 10) / 10;
function analyze(run) {
  if (!run.landing || !run.events.some(([,e]) => e === 'slot-queue')) {
    throw Error('Rebuild and collect a scroll trace with landing and scheduler events');
  }
  const pages = new Set(run.landing);
  const jobs = new Map(), active = new Map(), paints = new Map();
  for (const [time, event, page, id] of run.events) {
    const t = time - run.moved;
    if (event === 'slot-queue') jobs.set(id, { id, page, queued:t, end:Infinity });
    if (event === 'slot-yield') jobs.get(id).promoted = true;
    if (event === 'slot-start') {
      const job = jobs.get(id);
      job.start = t;
      active.set(page, job);
    }
    if (event === 'slot-end' || event === 'slot-cancel') {
      const job = jobs.get(id);
      job.end = t;
      job.cancelled = event === 'slot-cancel';
      if (active.get(page) === job) active.delete(page);
    }
    if (pages.has(page) && (event === 'finish' || event === 'blit')) {
      paints.set(page, { page, t, job:event === 'finish' ? active.get(page) : undefined });
    }
  }
  const running = [...jobs.values()].filter(j => j.start !== undefined);
  const slots = running.filter(j => j.start <= 0 && j.end > 0)
    .map(j => ({page:j.page, remaining:Number.isFinite(j.end) ? round(j.end) : null}));
  const promotions = running.filter(j => j.promoted).map(j => ({
    page:j.page, start:round(j.start), landing:pages.has(j.page),
    outcome:j.cancelled ? 'cancelled' : Number.isFinite(j.end) ? 'ended' : 'pending',
  }));
  const row = {run:run.run, landing:run.landing, slots, promotions, recovery:run.recovery == null ? null : round(run.recovery)};
  if (!run.settled || run.recovery == null) return {...row, status:'unsettled'};
  // The last full paint determines when the whole landing can become ready.
  // A blit or a page painted before the last movement incurs no raster wait.
  const last = [...paints.values()].sort((a,b) => b.t - a.t)[0];
  if (paints.size !== pages.size || !last || last.t > run.recovery) return {...row, status:'unattributed'};
  const finish = Math.max(0, last.t);
  const start = Math.max(0, last.job?.start ?? finish);
  const queued = Math.max(0, last.job?.queued ?? start);
  const outside = running.filter(j => !pages.has(j.page));
  // Union of intervals with BOTH slots occupied and at least one non-landing
  // job. Count simultaneous blockers once. Negative pages are warmup jobs.
  function blocked(from, task) {
    if (task?.start == null || task.start <= from) return 0;
    let total = 0;
    for (const job of outside) {
      if (job.end <= from || job.start >= task.start) continue;
      for (const other of running) {
        if (other === job || (!pages.has(other.page) && other.id < job.id)) continue;
        total += Math.max(0, Math.min(task.start, job.end, other.end) -
          Math.max(task.queued, from, job.start, other.start));
      }
    }
    return total;
  }
  // Optimistic replay for a two-slot scheduler. Remove blocked time after
  // the rapid window for each visible job, keeping its measured cost and
  // the final observation delay. No switch cost or PDF.js yield delay.
  function replay(from) {
    const idealFinish = Math.max(0, ...[...paints.values()].map(p=>p.t-blocked(from, p.job)));
    return round(run.recovery - (finish - idealFinish));
  }
  return {...row, status:'ok', last:last.page, admission:round(queued), wait:round(start-queued),
    raster:round(finish-start), observation:round(run.recovery-finish),
    blocked:round(blocked(0, last.job)), after55:round(blocked(55, last.job)),
    idealRecovery:replay(55), immediateRecovery:replay(0),
    overtakes:outside.filter(j => j.start > queued && j.start < start)
      .map(j => ({page:j.page, start:round(j.start)}))};
}

function summarize(rows) {
  const ok = rows.filter(r=>r.status==='ok');
  const stats = {};
  for (const key of ['recovery','admission','wait','raster','observation','blocked','after55','idealRecovery','immediateRecovery']) {
    const a = ok.map(r=>r[key]).sort((a,b)=>a-b);
    if (a.length) stats[key] = {mean:round(a.reduce((x,y)=>x+y,0)/a.length),p95:a[Math.ceil(a.length*.95)-1]};
  }
  const promotions = rows.flatMap(r=>r.promotions);
  return {runs:rows.length, promotions:promotions.length,
    promotedLanding:promotions.filter(p=>p.landing).length,
    promotedAfterStop:promotions.filter(p=>p.start>=0 && p.landing).length,
    promotedCancelled:promotions.filter(p=>p.outcome==='cancelled').length,
    attributed:ok.length, unsettled:rows.filter(r=>r.status==='unsettled').length,
    bothOutside:ok.filter(r=>r.slots.length===2 && r.slots.every(s=>!r.landing.includes(s.page))).length,
    overtaken:ok.filter(r=>r.overtakes.length).length, over200:ok.filter(r=>r.recovery>200).length,
    idealOver200:ok.filter(r=>r.idealRecovery>200).length,
    immediateOver200:ok.filter(r=>r.immediateRecovery>200).length, ...stats};
}

const args = process.argv.slice(2);
for (const path of args.filter(s=>s!=='--detail')) {
  const bytes = readFileSync(path);
  const lines = (path.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString().trim().split('\n');
  for (const [group, runs] of Map.groupBy(lines.map(line=>JSON.parse(line)),
    r=>[basename(r.build),r.hash,r.mode,r.steps,r.dpr].join('/'))) {
    const rows = runs.map(analyze);
    console.log(JSON.stringify({file:basename(path),group,...summarize(rows),
      ...(args.includes('--detail') ? {rows} : {})}));
  }
}
