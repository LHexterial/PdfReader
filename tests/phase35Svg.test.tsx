// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { boundary, refused, stripped, svg } from '../design/phase35/tools/svg-corpus';
import { readSvg } from '../src/core/plates/svg';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('refuses the complete drawing for each disallowed element, document or limit violation', () => {
  refused.forEach((source, index) => expect(readSvg(source), String(index)).toBeUndefined());
  expect(readSvg(boundary + ' ')).toBeUndefined();
  expect(readSvg(svg('<g>'.repeat(7) + '</g>'.repeat(7)))).toBeDefined();
  expect(render(readSvg(boundary)!).container.querySelectorAll('line')).toHaveLength(399);
});

it('rejects declarations and oversized input before XML parsing and handles parser failures', () => {
  const parse = vi.spyOn(DOMParser.prototype, 'parseFromString').mockImplementation(() => { throw Error('no XML'); });
  for (const source of refused.filter(s => s.startsWith('<!') || s.startsWith('<?') || s.length > 40000))
    expect(readSvg(source)).toBeUndefined();
  expect(parse).not.toHaveBeenCalled();
  expect(readSvg(svg('<rect/>'))).toBeUndefined();
  expect(parse).toHaveBeenCalledOnce();
});

it('drops unsafe attributes without losing the other shapes', () => {
  for (const source of stripped) {
    const element = readSvg(source);
    expect(element).toBeDefined();
    const { container, unmount } = render(element!);
    expect(container.querySelector('svg > *')).toBeTruthy();
    expect(container.innerHTML).not.toMatch(/__svgRan|outside|href|style=|url\(|invalid|javascript:|font-|e999|Infinity|NaN|transform|999999|dasharray|tabindex|dangerously|ref=|points=| d="M0 [01][ LA]/i);
    unmount();
  }
});

it('rebuilds text, geometry, transformations and semantic paints', () => {
  const source = svg(`<title>Setup</title><desc>A &amp; B</desc>
    <g opacity=".6" transform="translate(5, 1) rotate(-20 0 0)">
      <rect x="2" width="20" height="10" rx="2" fill="paper" stroke="line"/>
      <circle r="4" fill="accent"/><ellipse rx="5" ry="2" fill="#fff"/>
      <polyline points="0,0 1,2 2,3" fill="none" stroke-dasharray="2 3"/>
      <polygon points="0,0 1,2 2,3" stroke-width="1.5"/>
      <path d="M0 0L4-2Q5 3 6 4Z" stroke="ink"/>
      <text text-anchor="middle">X<tspan dy="2">&lt;script&gt;</tspan></text>
    </g>`, 'xmlns="http://www.w3.org/2000/svg"');
  const { container } = render(readSvg(source)!);
  const find = (tag: string) => container.querySelector(tag);
  expect(find('desc')).toHaveTextContent('A & B');
  expect(find('g')).toHaveAttribute('transform', 'translate(5, 1) rotate(-20 0 0)');
  expect(find('rect')).toHaveAttribute('fill', 'var(--paper)');
  expect(find('rect')).toHaveAttribute('stroke', 'var(--line)');
  expect(find('circle')).toHaveAttribute('fill', 'var(--accent)');
  expect(find('ellipse')).toHaveAttribute('fill', 'var(--muted)');
  expect(find('polyline')).toHaveAttribute('stroke-dasharray', '2 3');
  expect(find('polygon')).toHaveAttribute('stroke-width', '1.5');
  expect(find('path')).toHaveAttribute('stroke', 'var(--ink)');
  expect(find('path')).toHaveAttribute('d', 'M0 0L4-2Q5 3 6 4Z');
  expect(find('text')).toHaveAttribute('text-anchor', 'middle');
  expect(find('tspan')).toHaveTextContent('<script>');
  expect(find('script')).toBeNull();
});

it('resolves forward marker references only inside the current mounted drawing', () => {
  const drawing = readSvg(svg('<line marker-end="url(#head)"/><defs><marker id="head" viewBox="0 0 6 6" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z"/></marker></defs>'));
  const { container } = render(<>{drawing}{drawing}</>);
  const ids = Array.from(container.querySelectorAll('marker'), node => node.id);
  expect(new Set(ids).size).toBe(2);
  expect(ids).not.toContain('head');
  container.querySelectorAll('line').forEach((node, i) => expect(node.getAttribute('marker-end')).toBe('url(#' + ids[i] + ')'));
});
