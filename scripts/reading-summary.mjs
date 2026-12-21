// node scripts/reading-summary.mjs FILE.jsonl [FILE.jsonl.gz ...]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { basename } from 'node:path';

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = values.toSorted((a,b) => a-b);
  const index = Math.ceil(values.length * fraction) - 1;
  const value = fraction === .5 && values.length % 2 === 0 ? (sorted[index]+sorted[index+1])/2 : sorted[index];
  return Math.round(value * 10) / 10;
}

function summarize(runs) {
  const waits = [], renders = [], geometry = [], recovery = [], frames = [];
  let slowFrames = 0, scrollFrames = 0, runningCancels = 0;
  let returnMissing = 0, returnValid = 0;
  let missing = 0, valid = 0, longest = 0, long = 0, cancels = 0, previews = 0, errors = 0, starts = 0;
  for (const run of runs) {
    const queued = new Map(), running = new Map();
    for (const [time, event, page, value] of run.events) {
      if (event === 'geometry') geometry.push(value);
      if (event === 'queue') queued.set(page,time);
      if (event === 'start') {
        starts++;
        if (queued.has(page)) waits.push(time - queued.get(page));
        queued.delete(page);
        running.set(page,time);
      }
      if (event === 'finish' || event === 'preview') {
        if (running.has(page)) renders.push(time - running.get(page));
        running.delete(page);
        if (event === 'preview') previews++;
      }
      // Single-pane traces have at most one active raster job per page.
      if (event === 'cancel' || event === 'error') {
        if (event === 'cancel') {
          cancels++;
          if (running.has(page)) runningCancels++;
        } else errors++;
        queued.delete(page);
        running.delete(page);
      }
    }
    let since;
    // Split the actual path at the first upward sample, not the midpoint
    // of the sample array (steps over page gaps are not sampled).
    const reversing = run.mode === 'fling-reverse' || run.mode === 'reverse';
    let previousTop = -Infinity, returning = false;
    for (const [time,top,,painted] of run.samples) {
      if (reversing && top < previousTop) returning = true;
      previousTop = top;
      if (returning) {
        returnValid++;
        if (!painted) returnMissing++;
      }
      if (!painted) since ??= time;
      if (since !== undefined) longest = Math.max(longest, time-since);
      if (painted) since = undefined;
    }
    if (since !== undefined) longest = Math.max(longest, run.end-since);
    missing += run.blank;
    valid += run.valid;
    long += run.long.filter(([t])=>t>=run.begin && t<=run.end).length;
    if (run.scrollFrames) {
      scrollFrames += run.scrollFrames;
      slowFrames += run.frames.slice(0, run.scrollFrames).filter(ms=>ms>20).length;
    }
    if (run.p95) frames.push(run.p95);
    if (run.settled && run.recovery != null) recovery.push(run.recovery);
  }
  return {
    runs:runs.length, missing, valid, returnMissing, returnValid,
    longestSampledBlankMs:Math.round(longest),
    firstMedian:percentile(runs.map(r=>r.first),.5), firstMax:Math.round(Math.max(...runs.map(r=>r.first))),
    geometryMedian:percentile(geometry,.5), frameP95Median:percentile(frames,.5), long,
    over20msPercent:scrollFrames ? Math.round(1000*slowFrames/scrollFrames)/10 : null,
    waitP95:percentile(waits,.95), renderP95:percentile(renders,.95), recoveryP95:percentile(recovery,.95),
    unsettled:runs.filter(r=>!r.settled).length, starts, cancels,
    queuedCancels:cancels-runningCancels, runningCancels, previews, errors,
    canvasPeakMiB:percentile(runs.map(r=>r.peak/2**20),1),
  };
}

// Cache and copy budgets are shared across panes. Canvas estimates belong to
// the individual viewports. Only the return checkpoint has a process sample.
function soakDetails({path, limits}, points) {
  if (!limits) return {}; // Legacy single-pane traces.
  if (!points.length || points.some(p=>!p.memory?.workingSetSize || p.checkpoints?.length!==2
      || p.checkpoints.some(row=>row.length!==limits.length))) throw Error('Incomplete soak samples');
  const mib = bytes=>bytes/2**20;
  const max = values=>percentile(values,1);
  const stops = points.flatMap(p=>p.checkpoints);
  const panes = limits.map((limit,index)=>{
    const views = stops.map(row=>row[index]);
    const positions = views.map((v,i)=>Math.abs(v.y-((i+index)%2===0 ? limit : 0)));
    return {
      stops:views.length, unpainted:views.filter(v=>!v.painted).length,
      offTarget:path==='standard' ? null : positions.filter(delta=>delta>1).length,
      maxFrontMiB:max(views.map(v=>mib(v.front))), maxBackMiB:max(views.map(v=>mib(v.back))),
    };
  });
  // Use elapsed time so slower cycles cannot shift the comparison windows.
  const count = Math.ceil(points.at(-1).ms/300000);
  const windows = Array.from({length:count},(_,index)=>{
    const samples = points.filter(p=>Math.ceil(p.ms/300000)-1===index);
    return percentile(samples.map(p=>p.memory.workingSetSize/1024),.5);
  });
  return {path, panes, fiveMinuteMiB:windows,
    maxCacheMiB:max(points.map(p=>mib(p.cache))), maxWorkMiB:max(points.map(p=>mib(p.peakWork))),
    busyReturns:points.filter(p=>p.pending || p.scratch).length,
    draws:points.reduce((n,p)=>n+p.draws,0), blits:points.reduce((n,p)=>n+p.blits,0),
    errors:points.reduce((n,p)=>n+p.errors,0)};
}

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  const raw = file.endsWith('.gz') ? gunzipSync(bytes) : bytes;
  const records = raw.toString().trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  if (records[0]?.cycleMs!=null) {
    // External Linux samples, taken every 30 seconds. The cycle timestamp
    // labels the latest completed round, not the exact time of capture.
    if (records.some(p=>![p.Pss,p.SwapPss,p.cycleMs].every(Number.isFinite))) {
      throw Error('Incomplete memory samples');
    }
    const groups = Map.groupBy(records,p=>Math.ceil(p.cycleMs/300000));
    const windows = [...groups].map(([window,points])=>({
      window, samples:points.length,
      totalMiB:percentile(points.map(p=>(p.Pss+p.SwapPss)/1024),.5),
      swapMiB:percentile(points.map(p=>p.SwapPss/1024),.5),
    }));
    console.log(JSON.stringify({file:basename(file),windows}));
    continue;
  }
  if (records[0]?.mode === 'soak') {
    const points = records.slice(1);
    const rss = points.map(p=>p.memory?.workingSetSize/1024);
    console.log(JSON.stringify({file:basename(file), samples:points.length, seconds:points.at(-1)?.ms/1000,
      unpainted:points.filter(p=>!p.painted).length, maxMiB:percentile(rss,1),
      earlyMiB:percentile(rss.slice(10,40),.5), lateMiB:percentile(rss.slice(-30),.5),
      ...soakDetails(records[0],points)}));
    continue;
  }
  const groups = Map.groupBy(records,r=>[basename(r.build),r.hash.slice(0,8),r.mode,r.dpr,r.warm?'warm':'cold'].join('/'));
  for (const [group,runs] of groups) {
    if (runs[0].mode === 'split-fling') {
      const panes = runs[0].panes.map((_,i)=>{
        const samples = runs.map(r=>r.panes[i]);
        const waits = samples.map(p=>p.recovery).filter(t=>t!=null);
        return { missing:samples.reduce((n,p)=>n+p.blank,0), valid:samples.reduce((n,p)=>n+p.valid,0),
          recoveryMedian:percentile(waits,.5), recoveryP95:percentile(waits,.95), unsettled:runs.length-waits.length };
      });
      console.log(JSON.stringify({file:basename(file),group,runs:runs.length,panes}));
    } else console.log(JSON.stringify({file:basename(file),group,...summarize(runs)}));
  }
}
