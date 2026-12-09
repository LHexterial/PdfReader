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
