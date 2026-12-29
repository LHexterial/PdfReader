import { lazy, memo, Suspense, useDeferredValue, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { GripVertical, Sparkles, Trash2 } from 'lucide-react';
import type { FailedPlate } from '../../core/assistant/correction';
import { withPositions } from '../../core/plates/schema';
import { linkSections, type Linked } from '../../core/plates/words';
import { platesIn, replaceMermaid, replacePlate } from '../../core/sheet/fences';
import { PlateHostContext, type PlateHost } from '../plates/host';
import { markdownBlocks } from '../../core/assistant/setText';
import { textBlock, type Anchor, type Block } from '../../core/notebook/model';
import { useI18n } from '../../i18n';
import { IconButton } from '../layout/controls';
import { PageCiteContext, SourceCiteContext, StudyResponse } from '../translation/StudyResult';
import { words } from './labels';

const Revision = lazy(() => import('../plates/PlateProof').then(m => ({ default: m.Revision })));

/** Model answers and imported text keep their Markdown; show it set, and give back the source while it is edited. */
function isRich({ kind, text }: Block) {
  if (!text || kind === 'heading') return false;
  if (kind === 'answer' || /^ {0,3}`{3,}[ \t]*mermaid\b|\*\*\S|`[^`\n]+`|\[(?:p\. ?|s)\d|^\s*(?:[-*+]|\d+\.|#{1,6})[ \t]+\S|\[[^\[\]\n]+\]\(#[^\s()]+\)|\$\$[^$]+\$\$/im.test(text)) return true;
  return text.includes('|') && text.includes('\n') && markdownBlocks(text).some(block => block.kind === 'table');
}

/** One reference per page, in page order, for the margin. */
function pageRefs(anchors: Anchor[] = []) {
  return [...new Map(anchors.map(a => [a.documentId + ':' + a.page, a])).values()].sort((a, b) => a.page - b.page);
}

/** Where a click on the set text falls in its Markdown: markup only adds characters, so the shown ones are matched in order. */
function sourceOffset(source: string, set: Element, x: number, y: number) {
  const spot = document.caretPositionFromPoint?.(x, y);
  if (!spot || !set.contains(spot.offsetNode)) return source.length;
  const range = document.createRange();
  range.setStart(set, 0);
  range.setEnd(spot.offsetNode, spot.offset);
  let at = 0;
  for (const char of range.toString().replace(/\s/g, '')) {
    const next = source.indexOf(char, at);
    if (next >= 0) at = next + 1;
  }
  return at;
}

/** The block after typing: a shortcut in an empty paragraph sets its kind, and edited AI text is the reader's. */
export function retype(b: Block, text: string): Block {
  const shortcut = b.kind === 'paragraph' && /^(#{1,2}|-|>) $/.test(text) ? textBlock(text).kind : undefined;
  return { ...b, assistantAdded: undefined, kind: shortcut ?? (b.kind === 'answer' ? 'paragraph' : b.kind), text: shortcut ? '' : text };
}

/** What the surface adds to one block. */
export interface BlockExtras {
  color?: string;
  /** Replaces the text field, for a block that shows something else. */
  content?: ReactNode;
  /** Directly under the content. */
  status?: ReactNode;
  /** Last in the block, after its page references. */
  links?: ReactNode;
  /** Before Delete. */
  tools?: ReactNode;
  /** `draft` dims, `new` settles once as it appears. */
  state?: 'draft' | 'new';
  /** Still being written, so not to be typed in yet. */
  busy?: boolean;
  live?: boolean;
  edited?: boolean;
}

interface Surface {
  items: Block[];
  onChange: (items: Block[]) => void;
  passage?: () => Anchor | undefined;
  onPlateFix?: (block: Block, n: number, failed: FailedPlate) => Promise<boolean>;
  onPlate?: (block: Block, text: string, how: 'move' | 'edit') => void;
  onType: (block: Block, text: string) => void;
  onFocus: (id?: string) => void;
  onJump: (anchor: Anchor) => void;
  /** A block to put in place of pasted text the surface recognises. */
  fromPaste?: (text: string) => Block | undefined;
  extras?: (block: Block) => BlockExtras;
  /** The ruled margin with pages and the AI mark. Loose paper has none: its pages are in the text. */
  margin?: boolean;
  /** To be read, not changed. */
  locked?: boolean;
}

type RowProps = Pick<Surface, 'margin' | 'locked'> & {
  b: Block;
  /** Its text, with the words that point to a plate of this section. */
  section: Linked;
  extra: BlockExtras;
  canFix: boolean;
  withTools: boolean;
  /** The surface as it is now: a row that wasn't drawn again must not act on an older list. */
  now: RefObject<Surface>;
  drag: RefObject<string>;
};

/** While a reply is written its block changes many times a second. Only rows with something new are drawn again. */
const Row = memo(function Row({ b, section, extra, canFix, withTools, margin, locked = false, now, drag }: RowProps) {
  const { locale, t } = useI18n();
  const copy = words[locale];
  const { color, content, status, links, tools, state, busy = locked } = extra;
  const onJump = (anchor: Anchor) => now.current.onJump(anchor);
  const onFocus = (id?: string) => now.current.onFocus(id);
  const place = () => now.current.items.findIndex(item => item.id === b.id);
  /** Puts these blocks in place of this one. */
  function swap(...blocks: Block[]) {
    const at = place();
    if (at >= 0) now.current.onChange(now.current.items.toSpliced(at, 1, ...blocks));
  }
  function move(from: number, to: number) {
    const { items, onChange } = now.current;
    if (from < 0 || to < 0 || to >= items.length || from === to) return;
    onChange(items.toSpliced(from, 1).toSpliced(to, 0, items[from]));
    onFocus(items[from].id);
  }

  const refs = pageRefs(b.anchors);
  const folios = refs.map((a, j) => <button className="nb-folio" key={j} type="button" data-tip={a.name}
    aria-label={a.name + ', p. ' + a.page} onClick={() => onJump(a)}>p. {a.page}</button>);
  const plates = !content && /plate/i.test(b.text) ? platesIn(b.text) : [];
  const rich = plates.length > 0 || (!content && isRich(b));
  const single = plates.length === 1 && plates[0].closed && markdownBlocks(b.text).length === 1;
  const set = useRef<HTMLDivElement>(null);
  const writable = !locked && !busy && now.current.onPlate;
  const host: PlateHost = {
    live: extra.live,
    onFix: canFix && !locked && !extra.live ? (n, failed) => now.current.onPlateFix!(b, n, failed) : undefined,
    edited: extra.edited ?? (b.kind !== 'answer' && !b.assistantAdded),
    links: writable && !extra.live ? {
      block: b, passage: () => now.current.passage?.(),
      apply: (text, anchors) => swap({ ...retype(b, text), anchors }),
    } : undefined,
    onSource: writable ? (n, source, mermaid) => now.current.onPlate?.(b, (mermaid ? replaceMermaid : replacePlate)(b.text, n, source), 'edit') : undefined,
    onMove: writable ? (n, at) => {
      const source = withPositions(plates[n].source, at);
      now.current.onPlate?.(b, replacePlate(b.text, n, source), 'move');
    } : undefined,
  };
  const byAi = margin && (b.kind === 'answer' || b.assistantAdded);
  return <li data-block={b.id} data-kind={b.kind} data-color={color} data-state={state}
    onDragOver={e => { if (drag.current) { e.preventDefault(); e.currentTarget.dataset.over = ''; } }}
    onDragLeave={e => { delete e.currentTarget.dataset.over; }}
    onDrop={e => {
      delete e.currentTarget.dataset.over;
      if (!drag.current) return;
      e.preventDefault(); move(now.current.items.findIndex(item => item.id === drag.current), place()); drag.current = '';
    }}
    onKeyDown={e => {
      if (!locked && e.altKey && e.shiftKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault(); e.stopPropagation(); const at = place(); move(at, at + (e.key === 'ArrowUp' ? -1 : 1));
      }
    }}>
    <div className="nb-margin">
      {withTools && <button type="button" className="nb-handle" draggable aria-label={copy.move}
        onDragStart={() => { drag.current = b.id; }} onDragEnd={() => { drag.current = ''; }}><GripVertical /></button>}
      {byAi && <Sparkles className="nb-ai" role="img" aria-label={b.assistantAdded ? t('assistant.added') : copy.answer} />}
      {margin && refs.length <= 4 && folios}
    </div>
    <div className="nb-content">
      {content ?? <div className="nb-text" data-rich={rich || undefined}>
        {!single && <textarea rows={1} value={b.text} dir="auto" readOnly={busy} placeholder={copy.placeholder}
          aria-label={copy[b.kind as Exclude<Block['kind'], 'word'>]} onChange={e => now.current.onType(b, e.target.value)}
          onPaste={e => {
            if (busy) return;
            const text = e.clipboardData.getData('text/plain');
            if (b.text) return;
            const known = now.current.fromPaste?.(text);
            if (known) {
              e.preventDefault();
              swap(known);
              return;
            }
            if (!text.includes('\n') && !/^(#{1,2}|-|>) /.test(text)) return;
            e.preventDefault();
            const blocks = text.split(/\r?\n/).filter(Boolean).map(textBlock);
            swap(...blocks);
          }}
          onKeyDown={e => {
            if (busy || e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const { selectionStart, selectionEnd } = e.currentTarget;
              const rest = b.text.slice(selectionEnd);
              // Its citations count from the same sources.
              const next = /\[s\d/.test(rest) ? { ...textBlock(rest), anchors: b.anchors } : textBlock(rest);
              swap({ ...b, assistantAdded: undefined, text: b.text.slice(0, selectionStart) }, next);
              onFocus(next.id);
            }
            if (e.key === 'Backspace' && !b.text) {
              const before = now.current.items[place() - 1]?.id;
            e.preventDefault(); swap(); onFocus(before);
            }
          }} />}
        {rich && <div ref={set} className="nb-set" onClick={e => {
          if (single || locked || (e.target as HTMLElement).closest('button, a, .plate') || !window.getSelection()?.isCollapsed) return;
          const field = e.currentTarget.parentElement?.querySelector('textarea');
          const at = sourceOffset(b.text, e.currentTarget, e.clientX, e.clientY);
          field?.focus({ preventScroll: true });
          field?.setSelectionRange(at, at);
        }}><SourceCiteContext value={b.anchors ? { sources: b.anchors, open: n => onJump(b.anchors![n]) } : null}>
          <PageCiteContext value={n => { const a = refs.find(ref => ref.page === n); if (a) onJump(a); }}>
            {!margin && single && <Suspense><Revision parent={set} block={b} source={plates[0].source} locale={locale} /></Suspense>}
            <PlateHostContext value={host}><StudyResponse content={b.text} section={section} /></PlateHostContext>
          </PageCiteContext></SourceCiteContext></div>}
      </div>}
      {status}
      {margin && refs.length > 4 && folios}
      {links}
    </div>
    {withTools && <div className="nb-tools">
      {tools}
      <IconButton label={copy.deleteBlock} onClick={() => swap()}><Trash2 /></IconButton>
    </div>}
  </li>;
}, (a, b) => {
  const keys = new Set([...Object.keys(a.extra), ...Object.keys(b.extra)]) as Set<keyof BlockExtras>;
  return a.b === b.b && a.section.text === b.section.text && a.section.linked === b.section.linked && a.canFix === b.canFix && a.withTools === b.withTools && a.margin === b.margin && a.locked === b.locked
    && [...keys].every(key => a.extra[key] === b.extra[key]);
});

/** Blocks the reader can type in, split, move and delete. The surface keeps the blocks, their undo and the focus request. */
export function BlockList(surface: Surface) {
  const { items, extras, margin = true, locked = false } = surface;
  const drag = useRef('');
  const now = useRef(surface);
  useLayoutEffect(() => { now.current = surface; });
  // The tools show on hover or focus only, and are most of the work in a long list. Its text comes first, they follow at once.
  const withTools = useDeferredValue(true, items.length < 60) && !locked;

  const sections = useMemo(() => linkSections(items), [items]);

  return <ol>{items.map((b, i) => <Row key={b.id} b={b} section={sections[i]} extra={extras?.(b) ?? {}} withTools={withTools} margin={margin}
    canFix={!!surface.onPlateFix} locked={locked} now={now} drag={drag} />)}</ol>;
}
