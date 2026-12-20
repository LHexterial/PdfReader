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

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  const raw = file.endsWith('.gz') ? gunzipSync(bytes) : bytes;
  const records = raw.toString().trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));
  if (records[0]?.mode === 'soak') {
    const points = records.slice(1);
    const rss = points.map(p=>p.memory?.workingSetSize/1024);
    console.log(JSON.stringify({file:basename(file), samples:points.length, seconds:points.at(-1)?.ms/1000,
      unpainted:points.filter(p=>!p.painted).length, maxMiB:percentile(rss,1),
      earlyMiB:percentile(rss.slice(10,40),.5), lateMiB:percentile(rss.slice(-30),.5)}));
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
