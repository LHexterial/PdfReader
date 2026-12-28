// Review completed replies only. Keep the raw answer and operations intact.
// Suggestions are previews for the reader, never commands or automatic edits.
function repeated(chat, sheet) {
  const compact = s => s.replace(/\s+/g, '');
  const formulas = s => new Set([...s.matchAll(/\$\$([\s\S]+?)\$\$/g)].map(m => compact(m[1])));
  const onSheet = formulas(sheet);
  if ([...formulas(chat)].filter(f => onSheet.has(f)).length >= 2) return true;
  const body = compact(sheet);
  return chat.split(/\n\s*\n/).some(p => {
    const text = compact(p);
    return text.length >= 80 && body.includes(text);
  });
}

export function reviewSheet({ chat, sheet, ops, unknownBlocks }, { open, truncated } = {}) {
  const problems = [];
  if (unknownBlocks?.length) problems.push('unknown sheet block');
  if (ops.some(op => op.op === 'open') && !sheet.trim()) problems.push('empty sheet');
  if (sheet && repeated(chat, sheet)) {
    problems.push('repeated sheet content in chat');
    // Keep a short introductory caveat visible. The rest remains expandable.
    const lead = chat.split(/\n\s*\n/)[0];
    const keep = lead.length <= 200 && !lead.includes('$$') && !sheet.includes(lead);
    return { problems, chat: keep ? lead : '', collapsedChat: keep ? chat.slice(lead.length) : chat };
  }
  if (!open && !truncated && !ops.length && !problems.length) {
    const [, title, body] = /^#[ \t]+([^\n]+)\n([\s\S]*)/.exec(chat.trimStart()) ?? [];
    if (title && /\b(?:study|revision) guide\b|复习指南|学习指南/i.test(title) && /^##\s+\S/m.test(chat)) {
      return { problems, chat, preview: { title, text: body.trim() } };
    }
  }
  return { problems, chat };
}
