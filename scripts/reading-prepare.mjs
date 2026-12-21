// PERF-14. Group the three variants by round, including unsuccessful landings.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';

function median(values) {
  const sorted = values.toSorted((a,b)=>a-b);
  const i = Math.floor(sorted.length/2);
  return sorted.length ? +((sorted[i]+sorted[sorted.length-1-i])/2).toFixed(1) : null;
}

function summarize(runs) {
  let attempts = 0, paused = 0, errors = 0, later = 0;
  let listOnly = 0, display = 0, both = 0, early = 0, ready = 0;
  for (const {events, workers, peakKiB} of runs) {
    const parses = workers.filter(w=>w.type==='parse');
    if (!peakKiB || !parses.length || parses.some(p=>typeof p.listOnly!=='boolean')) {
      throw Error('Expected SAMPLE_MEMORY and PERF-14 worker probes');
    }
    listOnly += parses.filter(p=>p.listOnly).length;
    display += parses.filter(p=>!p.listOnly).length;
    paused += events.filter(([,event])=>event==='paused').length;
    errors += events.filter(([,event])=>event==='prep-error').length;
    for (const [start,event,page] of events) {
      if (event!=='prepare') continue;
      attempts++;
      const full = events.find(([t,e,n])=>t>start && e==='full' && n===page);
      if (!full) continue;
      later++;
      const same = parses.filter(p=>p.page===page);
      const normal = same.filter(p=>!p.listOnly);
      if (normal.length && same.some(p=>p.listOnly)) both++;
      // An early, unique completed display parse is evidence of overlap.
      // Leave 1 ms for time-origin conversion and timer quantization.
      // Ignore pages already requested before the speculation.
      if (normal.length===1 && normal[0].start>=start && normal[0].start<=full[0]-1
          && !events.some(([t,e,n])=>n===page && ['full','draft','upgrade'].includes(e) && t<=start)) {
        early++;
        if (normal[0].end<=full[0]-1) ready++;
      }
    }
  }
  return {attempts, paused, errors, later, listOnly, display, both, early, ready,
    peakMedianMiB:median(runs.map(r=>r.peakKiB/1024)),
    recoveryMedian:median(runs.filter(r=>r.settled && r.recovery!=null).map(r=>r.recovery))};
}

for (const file of process.argv.slice(2)) {
  const bytes = readFileSync(file);
  const runs = (file.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString().trim().split('\n').map(line=>JSON.parse(line));
  const groups = Map.groupBy(runs,r=>basename(r.build));
  if (groups.size!==3 || !['base','list','pause'].every(b=>groups.has(b))) throw Error('Expected base/list/pause');
  const keys = runs.map(r=>[r.mode,r.hash,r.steps,r.dpr,r.electron,r.chunkSize].join('/'));
  if (new Set(keys).size!==1) throw Error('Mixed scenarios');
  const rounds = Map.groupBy(runs,r=>r.run);
  let equal = 0, different = 0, unchecked = 0;
  for (const round of rounds.values()) {
    if (round.length!==3 || new Set(round.map(r=>basename(r.build))).size!==3) {
      throw Error('Unpaired runs');
    }
    if (round.some(r=>!r.settled || !r.pixels?.length)) unchecked++;
    else if (new Set(round.map(r=>JSON.stringify(r.pixels))).size===1) equal++;
    else different++;
  }
  console.log(JSON.stringify({file:basename(file),equal,different,unchecked,
    ...Object.fromEntries([...groups].map(([name,rows])=>[name,summarize(rows)]))}));
}
