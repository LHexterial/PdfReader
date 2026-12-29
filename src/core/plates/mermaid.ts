import { PLATE_LIMITS, type FlowPlate } from './schema';

// A deliberately small grammar. Every statement must be consumed, including the
// end of a chain. Never skip a failed link and draw the rest of the diagram.
const PAIRS = [['((', '))'], ['([', '])'], ['[[', ']]'], ['[', ']'], ['(', ')'], ['{', '}']] as const;
const ID = /^[a-zA-Z]\w*(?:-\w+)*/;
const HEAD = /^(?:flowchart|graph)(?:\s+(TD|TB|LR|RL|BT))?$/i;
const STYLE = /^(?:classDef|style|linkStyle)\s+[\w,-]+\s+[\w-]+:[\w\s#.,:%!()-]+$|^class\s+[\w,-]+\s+[\w-]+$/;

type Node = Pick<FlowPlate['nodes'][number], 'id' | 'kind' | 'label'>;
type Link = { label?: string; dashed?: true };
type Edge = Link & { from: string; to: string };

function label(text: string) {
  const s = text.trim();
  const quoted = s.startsWith('"') && s.endsWith('"');
  const value = quoted ? s.slice(1, -1) : s;
  if (!quoted && /[[\]{}()|]|--|==|-\.|%%/.test(value)) return;
  const plain = value.replace(/<br\s*\/?>/gi, ' ').trim();
  if (!plain || /["<>`]|#\w+;/.test(plain) || plain.length > PLATE_LIMITS.text) return;
  return plain;
}

export function fromMermaid(source: string, title = 'Flowchart') {
  if (source.length > PLATE_LIMITS.source) return;
  const nodes = new Map<string, Node>(), edges: Edge[] = [];
  let head: RegExpExecArray | null = null;
  for (const line of source.split(/\r\n?|\n/)) {
    let rest = line.trim();
    if (rest.startsWith('%%') && !rest.startsWith('%%{')) continue;
    while (rest) {
      if (!head) {
        head = HEAD.exec(rest.split(';', 1)[0].trim());
        if (!head) return;
        rest = rest.slice(head[0].length).trimStart();
      } else if (/^(classDef|class|style|linkStyle)\s/.test(rest)) {
        const style = rest.split(';', 1)[0];
        if (!STYLE.test(style) || style.includes('--')) return;
        rest = rest.slice(style.length);
      } else {
        if (/^(subgraph|end|direction|click|style|classDef|class|linkStyle)\b/.test(rest)) return;
        let from: string[] = [], link: Link | undefined;
        for (;;) {
          const group: string[] = [];
          for (;;) {
            const key = ID.exec(rest)?.[0];
            if (!key || key === 'end') return;
            rest = rest.slice(key.length).trimStart();
            const known = nodes.get(key), id = known?.id ?? 'n' + nodes.size;
            const pair = PAIRS.find(([s]) => rest.startsWith(s));
            if (pair) {
              const [open, close] = pair;
              rest = rest.slice(open.length).trimStart();
              const quote = rest.startsWith('"') ? rest.indexOf('"', 1) : 0;
              const end = rest.indexOf(close, quote);
              if (end < 0 || quote < 0) return;
              const text = label(rest.slice(0, end));
              if (!text || (open === '[' && /^[/\\]/.test(rest))) return;
              const kind = open === '{' ? 'decision' : open === '((' || open === '([' ? 'end' : 'step';
              nodes.set(key, { id, kind, label: text });
              rest = rest.slice(end + close.length).trimStart();
            } else if (!known) nodes.set(key, { id, label: key, kind: 'step' });
            const css = /^:::[a-zA-Z_]\w*/.exec(rest);
            if (css) rest = rest.slice(css[0].length).trimStart();
            if (nodes.size > 40 || group.length >= 40 || key.length > PLATE_LIMITS.text) return;
            group.push(id);
            if (!rest.startsWith('&')) break;
            rest = rest.slice(1).trimStart();
          }
          if (link) {
            if (edges.length + from.length * group.length > 60) return;
            for (const a of from) for (const b of group) edges.push({ from: a, to: b, ...link });
          }
          if (!rest || rest.startsWith(';')) break;
          // An undirected or decorated edge must not become the label of the next arrow.
          if (/^(?:--[-ox]|-\.-(?!>))/.test(rest)) return;
          const arrow = /^(-->|==>|-\.->)|^(--|==|-\.)([^;|<>=-]+)(-->|==>|\.->)/.exec(rest);
          if (!arrow || (arrow[2] && arrow[4] !== (arrow[2] === '-.' ? '.->' : arrow[2] + '>'))) return;
          rest = rest.slice(arrow[0].length).trimStart();
          let raw = arrow[3];
          if (rest.startsWith('|')) {
            const end = rest.indexOf('|', 1);
            if (raw || end < 0) return;
            raw = rest.slice(1, end);
            rest = rest.slice(end + 1).trimStart();
          }
          const text = raw === undefined ? undefined : label(raw);
          if (raw !== undefined && !text) return;
          link = { ...(text && { label: text }), ...(arrow[1] === '-.->' || arrow[2] === '-.' ? { dashed: true } : {}) };
          from = group;
        }
      }
      if (rest && !rest.startsWith(';')) return;
      rest = rest.slice(1).trimStart();
    }
  }
  if (!head || !nodes.size) return;
  const dir = head[1]?.toUpperCase();
  const direction = dir === 'LR' ? 'right' : dir === 'RL' ? 'left' : dir === 'BT' ? 'up' : 'down';
  return { v: 1, type: 'flow', title, direction, nodes: [...nodes.values()], edges };
}
