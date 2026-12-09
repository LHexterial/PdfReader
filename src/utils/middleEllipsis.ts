/**
 * Shortens a file name in the middle (details §2.6): names usually differ at the end (`…-v2.pdf` vs `…-v3-final.pdf`),
 * so keep about 60% of the room for the head and 40% for the tail, and always keep the extension.
 * `max` counts characters, with CJK characters as two. The ellipsis appears exactly once, or not at all when the name fits.
 */
export function middleEllipsis(name: string, max: number): string {
  const width = (text: string) => [...text].reduce((sum, char) => sum + (/[⺀-鿿豈-﫿＀-￯]/.test(char) ? 2 : 1), 0);
  if (width(name) <= max) return name;
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : '';
  const stem = [...(extension ? name.slice(0, dot) : name)];
  const room = Math.max(2, max - width(extension) - 1);
  const headRoom = Math.ceil(room * 0.6);
  const tailRoom = room - headRoom;
  const head: string[] = [];
  const tail: string[] = [];
  let used = 0;
  for (const char of stem) {
    const size = width(char);
    if (used + size > headRoom) break;
    head.push(char);
    used += size;
  }
  used = 0;
  for (let index = stem.length - 1; index >= head.length; index--) {
    const size = width(stem[index]);
    if (used + size > tailRoom) break;
    tail.unshift(stem[index]);
    used += size;
  }
  return `${head.join('').trimEnd()}…${tail.join('').trimStart()}${extension}`;
}

/**
 * Splits a name into a head that CSS may truncate and a tail that always stays visible: the extension plus the last
 * `tailWidth` characters of the stem (CJK counted as two). Rendered side by side, the browser places the ellipsis in
 * the middle at whatever width the container has, instead of cutting off the distinguishing end of the name.
 */
export function splitNameTail(name: string, tailWidth = 8): [head: string, tail: string] {
  const dot = name.lastIndexOf('.');
  const extension = dot > 0 && name.length - dot <= 6 ? name.slice(dot) : '';
  const stem = [...(extension ? name.slice(0, dot) : name)];
  let used = 0;
  let start = stem.length;
  while (start > 0) {
    const size = /[⺀-鿿豈-﫿＀-￯]/.test(stem[start - 1]) ? 2 : 1;
    if (used + size > tailWidth) break;
    used += size;
    start--;
  }
  // Prefer starting the tail at a word boundary a few characters back ("…Intelligence", not "…lligence").
  for (let back = 0; back <= 6 && start - back > 0; back++) {
    if (/[\s\-_.·]/.test(stem[start - back - 1])) {
      start -= back;
      break;
    }
  }
  // Leave at least a few characters for the head so a short name never collapses to just its tail.
  if (start < 4) return [name, ''];
  return [stem.slice(0, start).join(''), stem.slice(start).join('') + extension];
}
