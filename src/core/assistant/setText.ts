type ListBlock = {
  key: number;
  kind: 'list';
  start?: number;
  items: { text: string; children: ListBlock[] }[];
};

export type TextBlock =
  | { key: string | number; kind: 'p' | 'blockquote' | 'h1' | 'h2' | 'h3' | 'code' | 'math'; text: string }
  | { key: number; kind: 'plate' | 'mermaid'; text: string; closed: boolean }
  | ListBlock
  | { key: number; kind: 'table'; header: string[]; rows: string[][]; numeric: boolean[] };

const heading = /^ {0,3}(#{1,6})[ \t]+(.+)$/;
const listItem = /^([ \t]*)(?:[-*+]|(\d+)\.)[ \t]+(.*)$/;
const quote = /^ {0,3}>[ \t]?(.*)$/;
// Match sheet/stream without loading the sheet parser in standalone answers.
const fence = /^ {0,3}(`{3,})([^`]*)$/;
const plateInfo = /^plate(?:[ \t]+json)?$/i;
const blockPatterns = [fence, heading, listItem, quote];

function readList(lines: string[], key: number, first: RegExpExecArray, depth = 0) {
  const indent = first[1].length;
  const list: ListBlock = { key, kind: 'list', start: first[2] ? Number(first[2]) : undefined, items: [] };
  let next = key;
  while (next < lines.length) {
    const item = listItem.exec(lines[next]);
    if (!item || item[1].length < indent) break;
    if (item[1].length > indent && depth < 16) {
      const nested = readList(lines, next, item, depth + 1);
      list.items.at(-1)!.children.push(nested.list);
      next = nested.next;
    } else {
      if (!!item[2] !== !!first[2]) break;
      list.items.push({ text: item[3], children: [] });
      next++;
    }
  }
  return { list, next };
}

// Only unescaped pipes outside inline code delimit cells. Preserve the markup for inline rendering.
function cells(line: string) {
  const text = line.trim();
  const parts: string[] = [];
  let start = 0;
  for (const token of text.matchAll(/\\.|`[^`]*`|\|/g)) {
    if (token[0] !== '|') continue;
    if (token.index > 0) parts.push(text.slice(start, token.index).trim());
    start = token.index + 1;
  }
  if (!start) return;
  if (start < text.length) parts.push(text.slice(start).trim());
  return parts;
}

function tableHeader(lines: string[], index: number) {
  if (!lines[index].includes('|') || !lines[index + 1]?.includes('-')) return;
  const divider = cells(lines[index + 1]);
  if (!divider?.length || !divider.every(cell => /^:?-+:?$/.test(cell))) return;
  const header = cells(lines[index]);
  if (header?.length === divider.length) return header;
}

const numberCell = /^[+−-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?%?$/i;

function readTable(lines: string[], key: number, header: string[]) {
  const rows: string[][] = [];
  let next = key + 2;
  while (next < lines.length && lines[next].includes('|') && !blockPatterns.some(pattern => pattern.test(lines[next]))) {
    const row = cells(lines[next]);
    if (!row || row.length !== header.length) break;
    rows.push(row);
    next++;
  }
  const numeric = header.map((_, i) => rows.length > 0 && rows.every(row => numberCell.test(row[i])));
  return { table: { key, kind: 'table' as const, header, rows, numeric }, next };
}

function displayOpening(line: string) {
  for (const match of line.matchAll(/`[^`\n]*`|\\[\\$]|\$\$/g)) {
    if (match[0] === '$$') return match.index;
  }
  return -1;
}

function readDisplay(lines: string[], index: number, start: number) {
  const source: string[] = [];
  for (let lineNumber = index; lineNumber < lines.length; lineNumber++) {
    const line = lineNumber === index ? lines[index].slice(start + 2) : lines[lineNumber];
    if (lineNumber > index && fence.test(line)) return { blockedAt: lineNumber };
    const close = line.indexOf('$$');
    if (close >= 0) {
      source.push(line.slice(0, close));
      return { latex: source.join('\n').trim(), tail: line.slice(close + 2).trim(), next: lineNumber + 1 };
    }
    source.push(line);
  }
}

// A parser step can emit several blocks (lead, formula, tail) and look past its last line.
// Keep the whole step only while every line it depended on is unchanged.
type Checkpoint = { next: number; through: number; count: number };
type ParsedText = { content: string; lines: string[]; blocks: TextBlock[]; steps: Checkpoint[] };

export function readBlocks(content: string, previous?: ParsedText): ParsedText {
  if (previous?.content === content) return previous;
  const lines = content.split(/\r\n?|\n/);
  let keep = 0;
  if (previous) {
    let changed = 0;
    while (changed < lines.length && previous.lines[changed] === lines[changed]) changed++;
    while (keep < previous.steps.length && previous.steps[keep].through < changed) keep++;
  }
  const steps = previous?.steps.slice(0, keep) ?? [];
  const resume = steps.at(-1);
  const blocks = previous?.blocks.slice(0, resume?.count ?? 0) ?? [];
  let index = resume?.next ?? 0;
  const takeQuote = () => {
    const items: string[] = [];
    while (index < lines.length) {
      const match = quote.exec(lines[index]);
      if (!match) break;
      items.push(match[1]);
      index++;
    }
    return items;
  };

  while (index < lines.length) {
    const key = index;
    let through = index;
    const line = lines[index];
    const openingFence = fence.exec(line);
    const title = heading.exec(line);
    const item = listItem.exec(line);
    const header = tableHeader(lines, index);
    if (!line.trim()) { index++; continue; }
    else if (openingFence) {
      const closingFence = new RegExp(`^ {0,3}\u0060{${openingFence[1].length},}[ \\t]*$`);
      const first = ++index;
      while (index < lines.length && !closingFence.test(lines[index])) index++;
      const source = lines.slice(first, index).join('\n');
      const closed = index < lines.length;
      const info = openingFence[2].trim();
      if (plateInfo.test(info)) {
        blocks.push({ key, kind: 'plate', text: source, closed });
      } else if (closed && /^mermaid$/i.test(info)) {
        blocks.push({ key, kind: 'mermaid', text: source, closed });
      } else if (closed && /^(latex|tex)$/i.test(info)) {
        blocks.push({ key, kind: 'math', text: source.trim() });
      } else blocks.push({ key, kind: 'code', text: source });
      if (closed) index++;
      else through = index;
    } else if (title) {
      const kind = (['h1', 'h2', 'h3'] as const)[Math.min(title[1].length, 3) - 1];
      blocks.push({ key, kind, text: title[2] });
      index++;
    } else if (item) {
      const { list, next } = readList(lines, index, item);
      blocks.push(list);
      through = index = next;
    } else if (header) {
      const { table, next } = readTable(lines, index, header);
      blocks.push(table);
      through = index = next;
    } else if (quote.test(line)) {
      blocks.push({ key, kind: 'blockquote', text: takeQuote().join('\n') });
      through = index;
    } else {
      const start = displayOpening(line);
      const formula = start < 0 ? undefined : readDisplay(lines, index, start);
      if (formula && !('blockedAt' in formula)) {
        const lead = line.slice(0, start).trim();
        if (lead) blocks.push({ key: `${key}:lead`, kind: 'p', text: lead });
        blocks.push({ key, kind: 'math', text: formula.latex });
        if (formula.tail) blocks.push({ key: `${key}:tail`, kind: 'p', text: formula.tail });
        index = formula.next;
        if (line.includes('|')) through = key + 1;
      } else {
        const paragraph = [line];
        index++;
        while (index < lines.length && lines[index].trim() && displayOpening(lines[index]) < 0
          && !tableHeader(lines, index) && !blockPatterns.some((pattern) => pattern.test(lines[index]))) {
          paragraph.push(lines[index++]);
        }
        blocks.push({ key, kind: 'p', text: paragraph.join('\n') });
        // A divider can turn the next line into a table header. An unmatched $$ may
        // close even after blank lines, but never crosses a fenced code block.
        through = lines[index]?.includes('|') ? index + 1 : index;
        if (start >= 0) through = Math.max(through, formula?.blockedAt ?? lines.length);
      }
    }
    steps.push({ next: index, through: Math.max(through, index - 1), count: blocks.length });
  }
  return { content, lines, blocks, steps };
}

export function markdownBlocks(content: string): TextBlock[] {
  return readBlocks(content).blocks;
}
