/*
 * Phase 34: plate fences inside answer, sheet and notebook text. Text in, text out. Nothing here reads the JSON,
 * so src/core/sheet/cites.ts can use the same patterns without importing the plate code (its import test stays as it is).
 */
/** One plate fence. Groups: opening line, body, closing line (empty while the fence is open). */
export const PLATE_FENCE = /^( {0,3}(`{3,})[ \t]*plate[ \t]*\n)([^]*?)(?:^( {0,3}\2`*[ \t]*)$|(?![^]))/gm;
const CITES = /("cites"\s*:\s*)\[([^\]]*)\]/g;

export const platesIn = (text: string) => [...text.matchAll(PLATE_FENCE)].map(m => ({ index: m.index, source: m[3].replace(/\n$/, ''), closed: m[4] !== undefined }));

/** Replaces the body of the nth plate fence. */
export function replacePlate(text: string, n: number, source: string) {
  let i = 0;
  return text.replace(PLATE_FENCE, (whole, open, _ticks, _body, close) => i++ === n && close !== undefined ? open + source.trim() + '\n' + close : whole);
}

/** Rewrites every id in every "cites" array of a plate. `move` returns the new id, or nothing to drop it. JSON escapes a quote inside a string, so a title can't match. */
export const mapCites = (body: string, move: (id: string) => string | undefined) => body.replace(CITES, (_, key, list) =>
  key + '[' + [...new Set([...list.matchAll(/"((?:[^"\\]|\\.)*)"/g)].flatMap(m => move(m[1]) ?? []))].map(id => JSON.stringify(id)).join(',') + ']');

/** The latest `keep` plates of a conversation in full, older ones as one line. `texts` oldest first; `line(source)` gives the line. */
export function recentPlates(texts: readonly string[], line: (source: string) => string, keep = 3) {
  let left = keep;
  return texts.toReversed().map(text => {
    const found = platesIn(text);
    const full = Math.min(left, found.length);
    left -= full;
    let i = 0;
    return text.replace(PLATE_FENCE, (whole, _open, _ticks, body) => i++ < found.length - full ? line(body.trim()) : whole);
  }).reverse();
}
