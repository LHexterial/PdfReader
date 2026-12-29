// Browser entry for svg-check.cjs. The window has no Node or filesystem access.
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { readSvg } from '../../../src/core/plates/svg';
import { boundary, refused, stripped, svg } from './svg-corpus';

export async function check() {
  const errors: string[] = [];
  window.addEventListener('error', e => errors.push(e.message));
  window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  const start = performance.now();
  const full = readSvg(boundary);
  const cold = performance.now() - start;
  if (!full) throw Error('Rejected boundary');
  const samples = Array.from({ length: 40 }, () => {
    const before = performance.now();
    if (!readSvg(boundary)) throw Error('Rejected boundary');
    return performance.now() - before;
  }).sort((a, b) => a - b);
  refused.forEach((value, i) => {
    if (readSvg(value)) throw Error('Accepted forbidden drawing ' + i);
  });
  const drawings = stripped.map((value, i) => {
    const drawing = readSvg(value);
    if (!drawing) throw Error('Lost drawing ' + i);
    return createElement('div', { key: i }, drawing);
  });
  const arrow = readSvg(svg('<defs><marker id="tip" orient="auto"><path d="M0 0L3 1L0 2Z"/></marker></defs><line x2="80" y2="80" stroke="ink" marker-end="url(#tip)"/>'));
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  flushSync(() => root.render(createElement('section', null, drawings, full, arrow)));
  if (host.querySelectorAll('line').length !== 401 || !host.querySelector('line[marker-end]')) throw Error('Incomplete render');
  for (const item of host.querySelectorAll('section > div')) {
    if (!item.querySelector('svg > *') || /__svgRan|url\(|javascript:|svg-test|href=|style=|onload=|onclick=/i.test(item.innerHTML))
      throw Error('Unexpected attributes or missing geometry');
  }
  for (const node of host.querySelectorAll('svg,svg *')) {
    for (const type of ['click', 'load', 'mouseover']) node.dispatchEvent(new Event(type));
  }
  await new Promise(resolve => setTimeout(resolve, 300));
  const scripts = Number(Reflect.get(window, '__svgRan') === true);
  root.unmount();
  return { refused: refused.length, stripped: stripped.length, scripts, errors,
    ms: { cold, median: samples[20], p95: samples[37], max: samples.at(-1) } };
}
