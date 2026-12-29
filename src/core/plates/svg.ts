import { createElement, useId, type ReactNode } from 'react';

// No XML nodes, markup strings or author-defined attribute names reach React.
const tags = new Set('svg g path line polyline polygon rect circle ellipse text tspan title desc defs marker'.split(' '));
const paints = new Set(['ink', 'muted', 'line', 'paper', 'accent']);
const textTags = new Set(['text', 'tspan', 'title', 'desc']);
const markerHosts = new Set(['path', 'line', 'polyline', 'polygon']);
const markerName = /^[a-zA-Z_][\w-]{0,63}$/;
const positions = new Set('x y x1 y1 x2 y2 cx cy dx dy refX refY'.split(' '));
const sizes = new Set('r rx ry width height markerWidth markerHeight stroke-width'.split(' '));
const scalar = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const bounded = (v: number) => Math.abs(v) <= 1e6 && (!v || Math.abs(v) >= 1e-6);

function numbers(value: string) {
  const parts = value.split(/\s*,\s*|\s+/);
  if (parts.every(part => scalar.test(part) && bounded(+part))) return parts.map(Number);
}

function viewBox(value: string) {
  const box = numbers(value);
  return box?.length === 4 && box[2] > 0 && box[3] > 0;
}

const transformSizes = new Map([
  ['translate', [1, 2]], ['scale', [1, 2]], ['rotate', [1, 3]],
  ['matrix', [6]], ['skewX', [1]], ['skewY', [1]],
]);

function transform(value: string) {
  const part = /(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^()]*)\)\s*,?\s*/y;
  let count = 0;
  while (part.lastIndex < value.length) {
    const m = part.exec(value);
    if (!m || ++count > 16) return false;
    const args = numbers(m[2].trim());
    if (!args || !transformSizes.get(m[1])?.includes(args.length)) return false;
  }
  return count > 0 && !value.endsWith(',');
}

// Path coordinates can touch commands and signed numbers without separators.
const arity = new Map(Object.entries({ M: 2, Z: 0, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }));

function path(value: string) {
  if (!/^[Mm]/.test(value)) return false;
  const token = /[MmZzLlHhVvCcSsQqTtAa]|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[\s,]+/y;
  let command = '', size = 0, count = 0;
  const complete = () => !size || (count > 0 && count % size === 0);
  while (token.lastIndex < value.length) {
    const part = token.exec(value)?.[0];
    if (!part) return false;
    if (/^[\s,]/.test(part)) continue;
    if (/^[a-z]/i.test(part)) {
      if (!complete()) return false;
      command = part.toUpperCase();
      size = arity.get(command)!;
      count = 0;
    } else {
      if (!size || !bounded(+part)) return false;
      if (command === 'A' && (count % 7 === 3 || count % 7 === 4) && part !== '0' && part !== '1') return false;
      count++;
    }
  }
  return complete();
}

type Props = Record<string, string>;
type Shape = { tag: string; props: Props; children: (Shape | string)[]; marker?: number; end?: string };

function attribute(props: Props, tag: string, name: string, value: string) {
  // Some generated illustrations spell the two marker dimensions like CSS.
  if (tag === 'marker' && name === 'marker-width') name = 'markerWidth';
  if (tag === 'marker' && name === 'marker-height') name = 'markerHeight';
  if (name === 'stroke' || name === 'fill') {
    if (!/url\s*\(/i.test(value)) props[name] = value === 'none' ? value : 'var(--' + (paints.has(value) ? value : 'muted') + ')';
  } else if (positions.has(name) || sizes.has(name) || name === 'opacity') {
    if (!scalar.test(value) || !bounded(+value)) return;
    if (sizes.has(name) && +value < 0 || name === 'opacity' && (+value < 0 || +value > 1)) return;
    props[name === 'stroke-width' ? 'strokeWidth' : name] = value;
  } else if (name === 'transform' && transform(value)) props.transform = value;
  else if (name === 'd' && tag === 'path' && path(value)) props.d = value;
  else if (name === 'points' && (tag === 'polygon' || tag === 'polyline')) {
    const list = numbers(value);
    if (list && list.length % 2 === 0) props.points = value;
  } else if (name === 'stroke-dasharray' && numbers(value)?.every(n => n >= 0)) props.strokeDasharray = value;
  else if (name === 'text-anchor' && /^(start|middle|end)$/.test(value)) props.textAnchor = value;
  else if (tag === 'marker' && name === 'orient' && (value === 'auto' || scalar.test(value) && bounded(+value))) props.orient = value;
  else if (tag === 'marker' && name === 'viewBox' && viewBox(value)) props.viewBox = value;
}

function Drawing({ root, markers }: { root: Shape; markers: Map<string, number> }) {
  // References are local even when the same parsed drawing is mounted twice.
  const prefix = 'plate-' + useId().replace(/[^a-zA-Z0-9_-]/g, '') + '-';
  function build(node: Shape | string, key: number): ReactNode {
    if (typeof node === 'string') return node;
    const { tag, props, children, end } = node;
    const scoped: Props = { ...props, key: String(key) };
    if (node.marker !== undefined) scoped.id = prefix + node.marker;
    if (end && markers.has(end)) scoped.markerEnd = 'url(#' + prefix + markers.get(end) + ')';
    return createElement(tag, scoped, ...children.map(build));
  }
  return build(root, 0);
}

/** Check first, then hand React a new tree. Undefined means keep the whole source as text. */
export function parseSvg(source: string) {
  if (typeof source !== 'string' || source.length > 40_000 || /<\?|<!\s*(?:DOCTYPE|ENTITY)/i.test(source)) return;
  try {
    const root = new DOMParser().parseFromString(source, 'application/xml').documentElement;
    const ns = root.namespaceURI;
    const box = root.getAttribute('viewBox')?.trim();
    if (root.tagName !== 'svg' || (ns && ns !== 'http://www.w3.org/2000/svg') || !box || !viewBox(box)) return;
    const markers = new Map<string, number>();
    let count = 0;
    function visit(el: Element, depth: number, inMarker: boolean): Shape | undefined {
      const tag = el.tagName;
      if (++count > 400 || depth > 8 || el.namespaceURI !== ns || !tags.has(tag) || (depth > 1 && tag === 'svg')) return;
      const shape: Shape = { tag, props: {}, children: [] };
      if (tag === 'marker') {
        const id = el.getAttribute('id');
        if (inMarker) return;
        if (id && markerName.test(id)) {
          if (markers.has(id)) return;
          shape.marker = markers.size;
          markers.set(id, shape.marker);
        }
        inMarker = true;
      }
      for (const attr of el.attributes) {
        if (attr.namespaceURI) continue;
        const value = attr.value.trim();
        if (attr.name === 'marker-end' && !inMarker && markerHosts.has(tag))
          shape.end = /^url\(#([a-zA-Z_][\w-]{0,63})\)$/.exec(value)?.[1];
        else attribute(shape.props, tag, attr.name, value);
      }
      // Give labels a paper edge where generated lines cross them, including in PNGs.
      if (tag === 'text' && !shape.props.stroke)
        Object.assign(shape.props, { paintOrder: 'stroke', stroke: 'var(--paper)', strokeWidth: '2', strokeLinejoin: 'round' });
      for (let child = el.firstChild; child; child = child.nextSibling) {
        if (child.nodeType === 1) {
          const span = (tag === 'text' || tag === 'tspan') && child.nodeName === 'tspan';
          if (textTags.has(tag) && !span) return;
          if (markerHosts.has(tag) && child.nodeName !== 'title' && child.nodeName !== 'desc') return;
          const next = visit(child as Element, depth + 1, inMarker);
          if (!next) return;
          shape.children.push(next);
        } else if (textTags.has(tag) && (child.nodeType === 3 || child.nodeType === 4)) {
          shape.children.push(child.nodeValue ?? '');
        }
      }
      return shape;
    }
    const tree = visit(root, 1, false);
    if (!tree) return;
    tree.props.viewBox = box;
    tree.props.fill ??= 'var(--ink)';
    const [, , width, height] = numbers(box)!;
    return { width, height, drawing: createElement(Drawing, { root: tree, markers }) };
  } catch {
    return;
  }
}

export const readSvg = (source: string) => parseSvg(source)?.drawing;
