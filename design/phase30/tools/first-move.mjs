// Panel and Focus runs of glide-bench.cjs: ms from the key press to the first delivered frame after the page's drawn width
// has changed. Unlike panel-latency.mjs it cannot mistake a frame left over from before the key for an answer.
import { readFileSync } from 'node:fs';
const at = (values, p) => { const s = values.toSorted((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]); };
for (const file of process.argv.slice(2)) {
  const by = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const run = JSON.parse(line);
    for (const step of run.steps) {
      const moved = step.frames.find((frame) => Math.abs(frame.width - step.from.scale) > 1);
      const paint = moved && step.paints.find((t) => t >= moved.t);
      const gaps = moved ? step.frames.filter((frame) => frame.t > moved.t && frame.t < moved.t + 260).map((frame) => frame.gap) : [];
      if (paint) (by[run.variant] ??= []).push({ paint, gap: Math.max(...gaps, 0) });
    }
  }
  console.log(file.split('/').pop(), Object.entries(by).map(([name, all]) => `${name}: moves ${at(all.map((v) => v.paint), .5)} worst ${at(all.map((v) => v.paint), 1)}, longest gap after ${at(all.map((v) => v.gap), .5)} (n=${all.length})`).join(' | '));
}
