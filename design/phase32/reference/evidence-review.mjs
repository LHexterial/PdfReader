// Triage for manual review. A matching source ID or a matching string does
// not establish entailment. Never change an answer or mark a statement here.
const normalize = value => value.normalize('NFKC').replace(/[‐‑–]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();

export function evidenceWarnings({ text, cites }) {
  const evidence = cites.map(c => normalize(c.excerpt));
  const claim = normalize(text);
  const flags = new Set();
  for (const [, quote] of claim.matchAll(/["“「]([^"”」\n]{18,})["”」]/gu)) {
    if (!evidence.some(source => source.includes(quote))) flags.add('verify quoted wording');
  }
  // A qualified absence (no additional cost) does not establish an
  // unconditional one (cost-free). Preserve the author's qualification.
  for (const source of evidence) {
    for (const [, noun] of source.matchAll(/\bno (?:special|additional|extra|dedicated|external) ([a-z]+)\b/g)) {
      if (claim.includes(noun + '-free') || claim.includes('no ' + noun) || claim.includes('without ' + noun))
        flags.add('verify omitted qualifier');
    }
  }
  if (/\b(?:a single sentence|only one sentence)\b|只有一句/.test(claim) &&
      evidence.some(source => /[.!?。！？]\s*[^\s].+[.!?。！？]/.test(source)))
    flags.add('verify sentence count');
  if (/\b(?:the full text|anywhere in the text|the entire (?:paper|page)|a single .{0,30}on page \d+|only one .{0,25}on page \d+)\b|全文只有|整页只有|通读全文/u.test(claim))
    flags.add('verify coverage against all pages');
  return [...flags];
}

const counts = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export function comparisonWarnings(plate, explanation) {
  if (plate.type !== 'compare') return [];
  const flags = [];
  for (const [, word] of normalize(explanation).matchAll(/\b(\d+|[a-z]+) (?:studied |reading |experimental )?(?:conditions|groups|arms)\b/g)) {
    const count = counts.includes(word) ? counts.indexOf(word) : Number(word);
    if (Number.isInteger(count) && count !== plate.rows.length) flags.push('check group count against comparison rows');
  }
  if (plate.rows.some(row => /\bbaseline\b|基线/i.test(row.label) || row.cells?.some(cell =>
    /(?:described as|designated as|served as|used as|was|is) (?:the |a )?(?:strong )?baseline\b|作为基线/i.test(cell?.text ?? cell)))) flags.push('verify assigned baseline in the source');
  return [...new Set(flags)];
}

// A correction can never start or edit a sheet. Salvage a single new-sheet
// wrapper only when it consists entirely of add-only presentation markers.
export function correctionText(reply) {
  const commands = reply.split(/\r?\n/).filter(line => /^\s*@@/.test(line)).map(line => line.trim());
  if (!commands.length) return reply;
  if (commands.length < 3 || !/^@@sheet\s+[^@]+$/.test(commands[0]) || commands.at(-1) !== '@@end'
    || !commands.slice(1, -1).every(line => line === '@@add') || !reply.trimEnd().endsWith('@@end')) return;
  return reply.split(/\r?\n/).filter(line => !/^\s*@@/.test(line)).join('\n');
}

// Include table evidence in the review queue, alongside citations in prose.
export function comparisonStatements(plate, sources) {
  if (plate?.type !== 'compare') return [];
  return plate.rows.flatMap(row => row.cells.flatMap((cell, i) => {
    const value = typeof cell === 'string' ? cell : cell?.text;
    if (!value) return [];
    const inline = [...value.matchAll(/\[(s[1-9]\d*)\]/g)].map(match => match[1]);
    const ids = [...new Set([...inline, ...(cell.cites ?? []), ...row.cites])];
    const cites = ids.flatMap(id => {
      const source = sources[Number(id.slice(1)) - 1];
      return source ? [{ id, page: source.page, excerpt: source.text }] : [];
    });
    return cites.length ? [{ text: [row.label, plate.columns[i], value].join(' / '), cites }] : [];
  }));
}
