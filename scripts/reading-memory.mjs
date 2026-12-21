// Linux only. Sample a benchmark renderer while its JSONL trace is being
// written. Use the last completed cycle as a time reference, not a barrier.
// node scripts/reading-memory.mjs RENDERER_PID TRACE.jsonl > memory.jsonl
import { readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

const [pid, file] = process.argv.slice(2);
if (!/^\d+$/.test(pid)) throw Error('Expected a renderer PID');
const read = key=>readFileSync('/proc/'+pid+'/'+key,'utf8');
const started = ()=>read('stat').split(') ').at(-1).split(' ')[19]; // /proc stat field 22
const identity = started();
if (!/(?:^|[\s\0])--type=renderer(?:[\s\0]|$)/.test(read('cmdline'))) throw Error('Expected a renderer process');
while (true) {
  try {
    if (started()!==identity) break;
    const data = read('smaps_rollup');
    const values = Object.fromEntries([...data.matchAll(/^(Pss|SwapPss|Rss):\s+(\d+) kB$/gm)]
      .map(([,name,kib])=>[name,Number(kib)]));
    if (started()!==identity) break;
    if (Object.keys(values).length!==3) throw Error('Missing smaps_rollup counters');
    const lines = readFileSync(file,'utf8').split('\n');
    const last = lines.length>1 && JSON.parse(lines.at(-2));
    if (last.ms) console.log(JSON.stringify({cycleMs:last.ms,...values}));
  } catch (error) {
    if (['ENOENT','ESRCH'].includes(error.code) && error.path?.startsWith('/proc/')) break;
    throw error;
  }
  await wait(30000);
}
