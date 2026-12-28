/*
 * Phase 35 reference: plain Mermaid flowcharts become a flow plate, drawn by LexiPDF. Anything outside this subset
 * returns undefined and the source is shown as code. Port to src/core/plates/mermaid.ts.
 */
const NODE = /^\s*([A-Za-z][\w-]*)\s*(?:(\(\(|\(\[|\[\[|\[|\(|\{)\s*("[^"]*"|[^\])}]*?)\s*(\)\)|\]\)|\]\]|\]|\)|\})(?=\s*(?:$|;|--|==|-\.|&)))?/;
const EDGE = /^\s*(?:(-->|---|==>|-\.->)|--\s*([^-|>][^|>]*?)\s*-->|-\.\s*([^.|>]+?)\s*\.->)\s*(?:\|\s*("[^"]*"|[^|]*?)\s*\|)?/;
const clean = s => s?.replace(/^"|"$/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/[*_`]/g, '').trim();

export function fromMermaid(source, title = 'Flowchart') {
  const lines = source.split(/\n|;(?![^"[{(]*[\]})"])/).map(l => l.replace(/%%.*$/, '').trim()).filter(Boolean);
  const head = /^(?:flowchart|graph)\s*(TD|TB|LR|RL|BT)?$/i.exec(lines.shift() ?? '');
  if (!head) return;
  const nodes = new Map(), names = new Map(), edges = [];
  const add = (key, open, label) => {
    if (!names.has(key)) names.set(key, 'n' + names.size);
    const id = names.get(key), known = nodes.get(id);
    if (!known || label) nodes.set(id, { id, label: clean(label) || known?.label || key, kind: open === '{' ? 'decision' : open === '((' || open === '([' ? 'end' : known?.kind ?? 'step' });
    return id;
  };
  for (const full of lines) {
    // Styling changes nothing a reader needs. Grouping does, so a subgraph is not guessed at.
    if (/^(?:classDef|class|style|linkStyle)\b/.test(full)) continue;
    if (/^(?:subgraph|end|direction|click)\b/.test(full)) return;
    let rest = full, from = [], link;
    for (;;) {
      const group = [];
      for (;;) {
        const node = NODE.exec(rest);
        if (!node) return;
        group.push(add(node[1], node[2], node[3]));
        rest = rest.slice(node[0].length);
        const and = /^\s*&/.exec(rest);
        if (!and) break;
        rest = rest.slice(and[0].length);
      }
      if (link) for (const a of from) for (const b of group) edges.push({ from: a, to: b, ...link });
      if (!rest.trim()) break;
      const edge = EDGE.exec(rest);
      if (!edge) return;
      const label = clean(edge[4] ?? edge[2] ?? edge[3]);
      link = { ...(label ? { label } : {}), ...(edge[1] === '-.->' || edge[3] ? { dashed: true } : {}) };
      rest = rest.slice(edge[0].length);
      from = group;
    }
  }
  return nodes.size ? { v: 1, type: 'flow', title, direction: /LR|RL/i.test(head[1] ?? '') ? 'right' : 'down', nodes: [...nodes.values()], edges } : undefined;
}
