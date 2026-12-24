// Panel runs of glide-bench.cjs: ms from the key press to the first frame with the page in its right size (today) or at the start of its glide.
import { readFileSync } from 'node:fs';
const med = (v) => { const s = v.toSorted((a, b) => a - b); return s.length ? Math.round(s[Math.floor(s.length / 2)]) : null; };
for (const file of process.argv.slice(2)) {
  const by = {};
  for (const l of readFileSync(file, 'utf8').split('\n')) {
    if (!l.startsWith('{')) continue;
    const run = JSON.parse(l);
    const o = by[run.variant] ??= { responds: [], correct: [], settled: [], long: [] };
    for (const s of run.steps) {
      const end = s.frames.at(-1), desk0 = Math.round(s.from.scale) + 48; if (Math.abs(end.desk - desk0) < 5) continue;
      const paint = (t) => s.paints.find((p) => p >= t) ?? NaN;
      const first = s.frames.find((f) => Math.abs(f.desk - end.desk) < 1);
      const right = run.variant === 'today' ? s.frames.find((f) => Math.abs(f.desk - end.desk) < 1 && Math.abs(f.width - end.width) < 1) : first;
      if (!first || !right) continue;
      o.responds.push(paint(first.t)); o.correct.push(paint(right.t));
      o.settled.push(s.frames.find((f) => Math.abs(f.width - end.width) < 1).t);
      o.long.push(s.long.reduce((n, [, d]) => n + d, 0));
    }
  }
  console.log(file.split('/').pop(), Object.entries(by).map(([k, o]) => `${k}: responds ${med(o.responds)} correct ${med(o.correct)} settled ${med(o.settled)} (n=${o.responds.length})`).join(' | '));
}
