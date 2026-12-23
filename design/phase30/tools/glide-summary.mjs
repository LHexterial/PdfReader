#!/usr/bin/env node
// node design/phase30/tools/glide-summary.mjs RUNS.jsonl [...]: one table row per file, mode and version.
import { readFileSync } from 'node:fs';
const q = (values, p) => {
  if (!values.length) return null;
  const sorted = values.toSorted((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] * 10) / 10;
};
const groups = new Map();
for (const path of process.argv.slice(2)) {
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue;
    const run = JSON.parse(line);
    const key = [run.gpu ? 'gpu' : 'cpu', run.file, run.mode, run.variant].join(' ');
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
}
const rows = [];
for (const [key, runs] of [...groups].sort()) {
  const steps = runs.flatMap((run) => run.steps);
  const active = (step) => {
    // The moving part: the glide when there is one, otherwise the first 250ms after the last input.
    const begin = step.glides.find(([, e]) => e === 'begin')?.[0];
    const end = step.glides.findLast(([, e]) => e === 'end')?.[0];
    return begin !== undefined && end !== undefined ? [begin - step.begin, end - step.begin] : [0, step.acted - step.begin + 250];
  };
  const within = (step, t) => { const [a, b] = active(step); return t >= a && t <= b; };
  const gaps = steps.flatMap((s) => s.frames.filter((f) => f.gap && within(s, f.t)).map((f) => f.gap));
  const painted = steps.flatMap((s) => s.paints.map((t, i) => [t, i ? t - s.paints[i - 1] : 0])
    .filter(([t, gap]) => gap && within(s, t)).map(([, gap]) => gap));
  const drift = steps.map((s) => {
    const seen = s.frames.filter((f) => f.drift !== null).map((f) => f.drift);
    // Against where the line was before the key press, so an instant jump counts too.
    return Math.max(...seen.map(Math.abs));
  });
  rows.push({
    case: key, steps: steps.length,
    rafP95: q(gaps, .95), rafMax: q(gaps, 1), outP50: q(painted, .5), outP95: q(painted, .95), outMax: q(painted, 1),
    long: steps.reduce((n, s) => n + s.long.length, 0), longMax: q(steps.flatMap((s) => s.long.map(([, d]) => d)), 1),
    firstFrame: q(steps.map((s) => s.paints.find((t) => t > 0)).filter(Boolean), .5),
    driftMax: q(drift, 1), draws: Math.round(steps.reduce((n, s) => n + s.events.filter(([, e]) => e === 'start').length, 0) / steps.length * 10) / 10,
    drawsInGlide: steps.reduce((n, s) => n + s.events.filter(([t, e]) => e === 'start' && s.glides.length && t < s.glides.findLast(([, g]) => g === 'end')[0] - 1).length, 0),
    bars: steps.filter((s) => { const end = s.frames.at(-1)?.bar; return s.frames.some((f) => f.bar > Math.max(end, s.frames[0].bar)); }).length,
  });
}
console.table(Object.fromEntries(rows.map(({ case: name, ...rest }) => [name, rest])));
