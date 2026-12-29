/*
 * Phase 36: words that point into a plate, `[true effect](#treated)`. Text in, text out: a word that finds its part gets the
 * plate's place as well, `(#treated@1.0)`, one block further on and the first plate there. Any other word stays plain text.
 */
import { platesIn } from '../sheet/fences';
import { readPlate } from './schema';

// Code comes first, so an example of a linked word, or a label inside a plate, is left alone.
const WORD = /(`{3,}[^]*?(?:`{3,}|$)|`[^`\n]*`)|\[([^\[\]\n]+)\]\(#([^\s()]+)\)/g;
/** More than this many in one section make the text noisy. */
const LIMIT = 6;

/** The names of what is drawn. A plate that can't be drawn has none. */
function partsIn(source: string): string[] {
  const { plate } = readPlate(source);
  if (plate?.type === 'timeline') return plate.events.map((_, i) => 't' + i);
  const parts = plate?.type === 'function' ? plate.curves : plate?.type === 'chart' ? plate.series
    : plate?.type === 'flow' || plate?.type === 'concept' ? plate.nodes : [];
  return parts.map(part => part.id);
}
// A reply is read again with every few words, and its plates don't change once they are closed.
const known = new Map<string, string[]>();
function parts(source: string) {
  let found = known.get(source);
  if (!found) {
    if (known.size > 60) known.clear();
    known.set(source, found = partsIn(source));
  }
  return found;
}

export interface Linked {
  text: string;
  /** The parts of this text's own plates that words point to: ` 0:treated 1:a `. A string, so an equal one draws nothing again. */
  linked: string;
}

/** The texts of one answer or one section, in order. Ids are only unique inside a plate, so a word means one plate:
 * of its own text before the others', the next that has the part, or else the last before it. */
export function linkWords(texts: readonly string[]): Linked[] {
  if (!texts.some(text => text.includes('](#'))) return texts.map(text => ({ text, linked: '' }));
  const plates = texts.flatMap((text, block) => platesIn(text).map((plate, n) =>
    ({ block, n, index: plate.index, parts: plate.closed ? parts(plate.source) : [] })));
  const linked = texts.map(() => ' ');
  let left = LIMIT;
  const shown = texts.map((text, block) => text.replace(WORD, (whole, code: string, label: string, id: string, index: number) => {
    if (code) return whole;
    const found = plates.filter(plate => plate.parts.includes(id));
    const own = found.filter(plate => plate.block === block);
    const near = own.length ? own : found;
    const to = near.find(plate => plate.block > block || (plate.block === block && plate.index > index)) ?? near.at(-1);
    // A place is only ever written here, never taken from the text.
    if (!to || !left) return `[${label}](#${id.replaceAll('@', '-')})`;
    left--;
    linked[to.block] += to.n + ':' + id + ' ';
    return `[${label}](#${id}@${to.block - block}.${to.n})`;
  }));
  return shown.map((text, i) => ({ text, linked: linked[i] }));
}

/** The same for a sheet or notebook page, where a heading starts a section. */
export function linkSections(blocks: readonly { kind: string; text: string }[]): Linked[] {
  const sections: string[][] = [[]];
  for (const { kind, text } of blocks) {
    if (kind === 'heading') sections.push([]);
    sections.at(-1)!.push(text);
  }
  return sections.flatMap(linkWords);
}
