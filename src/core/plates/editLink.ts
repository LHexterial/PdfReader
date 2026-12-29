import type { Anchor, Block } from '../notebook/model';
import { bindCites, settleCites } from '../sheet/cites';
import { mapPlateFences, platesIn, replacePlate } from '../sheet/fences';
import { PLATE_LIMITS } from './schema';

/** Edit the original fence, not the layout. Parallel links are distinguished by their input index. */
export function editLink(block: Block, n: number, index: number, passage: Anchor | null) {
  const anchors = block.anchors ?? [];
  if (passage && ((block.origin && block.origin !== passage.documentId)
    || anchors.some(a => a.documentId !== passage.documentId))) return 'selectPassage';
  // Only this link may change its evidence, so the others are tied to theirs before the list grows.
  let text = passage ? settleCites(block.text, anchors) : block.text;
  const fences = platesIn(text);
  const source = fences[n].source;
  const raw = JSON.parse(source);
  const edge = raw.edges[index];
  const next = anchors.slice();
  if (passage) {
    let at = anchors.findIndex(a => a.page === passage.page && a.quote === passage.quote &&
      JSON.stringify(a.rect) === JSON.stringify(passage.rect));
    if (at < 0) at = next.push(passage) - 1;
    edge.cites = ['s' + (at + 1)];
    delete edge.dashed;
  } else raw.edges.splice(index, 1);
  let updated = JSON.stringify(raw, null, /\n/.test(source.trim()) ? 2 : undefined);
  if (updated.length > PLATE_LIMITS.source) updated = JSON.stringify(raw);
  if (updated.length > PLATE_LIMITS.source) return 'linkLimit';
  text = replacePlate(text, n, updated);
  // A standalone map owns its anchors. In mixed Markdown other passages may still use the same IDs.
  const result = fences.length === 1 && !mapPlateFences(text, () => '').trim()
    ? bindCites(text, next) : { text, anchors: next };
  return result.anchors.length > 64 ? 'linkLimit' : result;
}
