/*
 * Phase 34: plate fences inside answer, sheet and notebook text. Text in, text out. Nothing here reads the JSON,
 * so src/core/sheet/cites.ts can use the same patterns without importing the plate code (its import test stays as it is).
 */
import { plateInfo } from './stream';

// Consume every code fence so a quoted plate inside a longer example stays ordinary code.
const FENCE = /^( {0,3}(`{3,})([^`\r\n]*)\r?\n)([^]*?)(?:^( {0,3}\2`*[ \t]*)$|(?![^]))/gm;
const CITES = /("cites"\s*:\s*)\[([^\]]*)\]/g;

export const platesIn = (text: string) => [...text.matchAll(FENCE)].filter(m => plateInfo.test(m[3].trim()))
  .map(m => ({ index: m.index, source: m[4].replace(/\r?\n$/, ''), closed: m[5] !== undefined }));

export function mapPlateFences(text: string, change: (whole: string, open: string, body: string, close?: string) => string) {
  return text.replace(FENCE, (whole, open, _ticks, kind, body, close) =>
    plateInfo.test(kind.trim()) ? change(whole, open, body, close) : whole);
}

/** Replaces the body of the nth plate fence. */
export function replacePlate(text: string, n: number, source: string) {
  let i = 0;
  return mapPlateFences(text, (whole, open, _body, close) => i++ === n && close !== undefined ? open + source.trim() + (open.endsWith('\r\n') ? '\r\n' : '\n') + close : whole);
}

/** Keep the original opening line and closing delimiter when editing a Mermaid source. */
export function replaceMermaid(text: string, n: number, source: string) {
  let i = 0;
  return text.replace(FENCE, (whole, open, _ticks, kind, _body, close) =>
    /^mermaid$/i.test(kind.trim()) && close !== undefined && i++ === n ? open + source + (open.endsWith('\r\n') ? '\r\n' : '\n') + close : whole);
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
    return mapPlateFences(text, (whole, _open, body) => i++ < found.length - full ? line(body.trim()) : whole);
  }).reverse();
}
