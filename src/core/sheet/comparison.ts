/** Normalize a surplus citation field before anchor IDs change. Never consume a data column.
 * Only operates on a private JSON parse, never the caller's stored source. */
export function normalizeRowCites(raw: Record<string, unknown>, supplied: number) {
  if (raw.type !== 'compare' || !Array.isArray(raw.columns) || !Array.isArray(raw.rows)) return false;
  let changed = false;
  for (const row of raw.rows) {
    if (!Array.isArray(row?.cells) || row.cells.length !== raw.columns.length + 1) continue;
    const last = row.cells.at(-1);
    if (typeof last !== 'string' || !/^(?:\[s\d{1,4}\]\s*)+$/.test(last)) continue;
    const ids = last.match(/s\d+/g)!;
    if (!ids.every(id => +id.slice(1) > 0 && +id.slice(1) <= supplied)) continue;
    row.cites = [...new Set([...(Array.isArray(row.cites) ? row.cites : []), ...ids])];
    row.cells.pop();
    changed = true;
  }
  return changed;
}
