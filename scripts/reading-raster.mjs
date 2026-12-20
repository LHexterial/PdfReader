// node scripts/reading-raster.mjs FILE.jsonl[.gz] ...
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';

const round = n => Math.round(n * 10) / 10;
function durations(values) {
  if (!values.length) return null;
  values.sort((a,b)=>a-b);
  return { mean:round(values.reduce((a,b)=>a+b,0)/values.length), p95:round(values[Math.ceil(values.length*.95)-1]) };
}

// Foreground jobs only. A page number identifies one mounted page in this
// single-pane benchmark. Slot ids distinguish cancellation and re-entry.
function analyze(run) {
  if (run.panes || !run.events.some(([,event])=>event==='page-ready')) {
    throw Error('Expected a single-pane trace with PDF.js timing events');
  }
  const active = new Map(), jobs = [], drafts = new Map();
  for (const [t,event,page,value] of run.events) {
    if (!(page > 0)) continue;
    if (event==='slot-start') {
      const job = {page, id:value, start:t, slices:0};
      active.set(page,job);
      if (t>=run.begin) jobs.push(job);
      continue;
    }
    if (event==='blit') drafts.delete(page);
    const job = active.get(page);
    if (!job) continue;
    if (event==='slot-end' || event==='slot-cancel') {
      if (value!==job.id) continue;
      job.end = t;
      job.cancelled = event==='slot-cancel';
      active.delete(page);
    }
    if (event==='page-ready') job.ready = t;
    if (['full','draft','upgrade'].includes(event)) {
      job.kind = event;
      job.dpr = value;
      job.request = t;
    }
    if (event==='continue') {
      job.first ??= t;
      job.slices++;
      job.worker = value;
    }
    if (event==='raster-done') job.done = t;
    if (event==='preview') drafts.set(page,t);
    if (event==='finish') {
      if (job.kind==='upgrade' && drafts.has(page)) job.previewTime = t-drafts.get(page);
      drafts.delete(page);
    }
    if (event==='finish' || event==='preview') job.shown = t;
  }
  return jobs;
}

function summarize(runs) {
  const jobs = runs.flatMap(analyze);
  const completed = jobs.filter(j=>j.shown!=null && j.done!=null && j.ready!=null && j.request!=null);
  const phases = {};
  for (const [name,group] of Map.groupBy(completed,j=>j.kind+'@'+j.dpr)) {
    const sliced = group.filter(j=>j.first!=null);
    phases[name] = {
      count:group.length, continued:sliced.length, worker:sliced.filter(j=>j.worker===1).length,
      getPage:durations(group.map(j=>j.ready-j.start)),
      setup:durations(group.map(j=>j.request-j.ready)),
      toFirstContinue:durations(sliced.map(j=>j.first-j.request)),
      afterFirstContinue:durations(sliced.map(j=>j.done-j.first)),
      pdfjs:durations(group.map(j=>j.done-j.request)),
      show:durations(group.map(j=>j.shown-j.done)),
      total:durations(group.map(j=>j.shown-j.start)),
      previewLifetime:durations(group.filter(j=>j.previewTime!=null).map(j=>j.previewTime)),
    };
  }
  return {
    runs:runs.length, starts:jobs.length, completed:completed.length,
    cancelled:jobs.filter(j=>j.cancelled).length, pending:jobs.filter(j=>j.end==null).length,
    // Sum settled slot lifetimes, including cancellations. Pending jobs are
    // reported separately. The two slots can overlap in wall-clock time.
    slotMsPerRun:round(jobs.reduce((sum,j)=>sum+(j.end==null?0:j.end-j.start),0)/runs.length),
    phases,
  };
}

// Compare the same page and round only when both first attempts completed.
// Matching reduces page-mix bias, but does not control for scheduling order.
function matchedCosts(runs) {
  const matches = new Map();
  for (const pair of Map.groupBy(runs,r=>r.run).values()) {
    if (pair.length!==2 || pair[0].build===pair[1].build) continue;
    const [left,right] = pair.map(r=>Map.groupBy(analyze(r),j=>j.page));
    for (const [page,[a]] of left) {
      const b = right.get(page)?.[0];
      if (a.shown==null || b?.shown==null) continue;
      const draft = a.kind==='draft' ? a : b;
      const full = draft===a ? b : a;
      if (draft.kind!=='draft' || full.kind!=='full') continue;
      const draftIndex = draft===a ? 0 : 1;
      const key = basename(pair[draftIndex].build)+'@'+draft.dpr+' vs '+basename(pair[1-draftIndex].build)+'@'+full.dpr;
      if (!matches.has(key)) matches.set(key, {draft:[], full:[]});
      const group = matches.get(key);
      group.draft.push(draft.shown-draft.start);
      group.full.push(full.shown-full.start);
    }
  }
  return Object.fromEntries([...matches].map(([key,{draft,full}])=>[key,{
    count:draft.length, draft:durations(draft), full:durations(full),
  }]));
}

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  const lines = (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString().trim().split('\n');
  const records = lines.map(line=>JSON.parse(line));
  for (const [group, runs] of Map.groupBy(records,r=>[r.hash,r.mode,r.steps,r.dpr].join('/'))) {
    const builds = Object.fromEntries([...Map.groupBy(runs,r=>basename(r.build))]
      .map(([build,samples])=>[build,summarize(samples)]));
    let equal = 0, different = 0, unchecked = 0;
    for (const pair of Map.groupBy(runs,r=>r.run).values()) {
      if (pair.length!==2 || pair[0].build===pair[1].build || pair.some(r=>!r.settled || !r.pixels?.length)) {
        unchecked++;
      } else if (JSON.stringify(pair[0].pixels)===JSON.stringify(pair[1].pixels)) equal++;
      else different++;
    }
    console.log(JSON.stringify({file:basename(file),group,builds,matched:matchedCosts(runs),pixelPairs:{equal,different,unchecked}}));
  }
}
