/*
 * Lights a part of a plate from its words, and finds the words from the part. Attributes only: a pointer passing over a word
 * must not draw an answer again. The page itself is the state, so a part that is redrawn or gone holds nothing.
 */
const block = (el: Element) => el.closest('[data-block]');
const all = (el: Element, what: string) => [...(block(el)?.parentElement ?? el.closest('.study-response'))?.querySelectorAll<HTMLElement>(what) ?? []];

function plateOf(word: HTMLElement) {
  const [by, n] = word.dataset.at!.split('.');
  const row = block(word);
  const rows = row && [...row.parentElement!.children];
  const host = rows ? rows[rows.indexOf(row) + Number(by)] : word.closest('.study-response');
  return host?.querySelector<HTMLElement>(`.plate[data-n="${n}"]`) ?? undefined;
}
const wordsOf = (plate: Element, part: string) => all(plate, '[data-word]').filter(word => word.dataset.word === part && plateOf(word) === plate);
const held = (el: Element) => !!all(el, '[data-part][data-on]').length && !!all(el, '[data-word][aria-pressed="true"]').length;

function light(from: Element, plate?: Element, part = '', hold = false) {
  const shapes = plate ? [...plate.querySelectorAll<HTMLElement>('[data-part]')].filter(el => el.dataset.part === part) : [];
  const on = new Set(shapes.length ? [...shapes, ...wordsOf(plate!, part)] : []);
  for (const el of all(from, '[data-part], [data-word]')) {
    el.toggleAttribute('data-on', on.has(el));
    if (el.dataset.word) el.setAttribute('aria-pressed', String(hold && on.has(el)));
  }
}

/** Pointing and focus. What is held stays, whatever is passed on the way, and a pointer that leaves gives the light back to the keyboard. */
export function preview(word: HTMLElement, on: boolean) {
  if (held(word)) return;
  const at = on ? word : all(word, '[data-word]:focus-visible')[0];
  light(word, at && plateOf(at), at?.dataset.word);
}

export function pressWord(word: HTMLElement) {
  if (held(word) && word.getAttribute('aria-pressed') === 'true') return light(word);
  const plate = plateOf(word);
  light(word, plate, word.dataset.word, true);
  plate?.scrollIntoView?.({ block: 'nearest' });
}

/** Whether there was something to let go of. */
export function release(from: Element) {
  const was = held(from);
  if (was) light(from);
  return was;
}

/** A pressed part marks its words. With nothing else to do it also goes to the first, which is where a second press lets go. */
export function pressPart(target: Element) {
  const part = (target.closest('.plate-word') ?? target.closest('svg [data-part]'))?.closest<HTMLElement>('[data-part][data-linked]');
  const plate = part?.closest('.plate[data-n]');
  if (!part || !plate) return;
  const own = part.dataset.linked === 'own';
  // Closing a concept's details lets go of its words too.
  if (own ? part.getAttribute('aria-expanded') === 'true' : held(part) && part.hasAttribute('data-on')) return light(part);
  light(part, plate, part.dataset.part, true);
  if (own) return;
  const word = wordsOf(plate, part.dataset.part!)[0];
  word?.focus({ preventScroll: true });
  word?.scrollIntoView?.({ block: 'nearest' });
}
