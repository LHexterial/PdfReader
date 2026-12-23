import type { ReactNode } from 'react';
import { layoutLeaves } from '../../core/layouts/serialize';
import type { LayoutNode } from '../../core/phase29Contracts';
import { useI18n } from '../../i18n';
import { useReaderSelector } from '../../store/useReaderStore';
import type { PdfDocumentMeta } from '../../types';
import { isCitationRecord } from '../../types/citation';
import './layouts.css';

/** What a document is called where there is room for a few words. */
function shortTitle(meta: PdfDocumentMeta | undefined) {
  return (isCitationRecord(meta?.citation) && meta.citation.title.trim()) || meta?.name.replace(/\.pdf$/i, '') || '';
}

/** The documents that layouts name: their titles, and whether each file is on this device. */
export function useLayoutDocuments() {
  const { t } = useI18n();
  const recents = useReaderSelector(store => store.recents);
  const tabs = useReaderSelector(store => store.state.tabs);
  const cached = useReaderSelector(store => store.cachedRecentIds);
  return (id: string) => {
    const tab = tabs.find(item => item.documentId === id);
    return {
      title: shortTitle(tab?.docMeta ?? recents.find(item => item.id === id)) || t('library.filter.notHere'),
      missing: !tab?.runtime && !cached.has(id),
    };
  };
}

/** Phase 29 W4 · the split tree at its true ratios. The active pane has the clay edge, a missing file a dashed sheet. */
export function LayoutDiagram({ tree, activeLeaf, describe, small }: {
  tree: LayoutNode; activeLeaf: number; describe: ReturnType<typeof useLayoutDocuments>; small?: boolean;
}) {
  const { t } = useI18n();
  const leaves = layoutLeaves(tree);
  const titles = leaves.map(({ documentId }, i) => describe(documentId).title + (i === activeLeaf ? ` (${t('layouts.activePane')})` : ''));
  const draw = (node: LayoutNode): ReactNode => {
    if (node.kind === 'split') return <div className="layout-split" data-direction={node.direction}>
      <div style={{ flexGrow: node.ratio }}>{draw(node.first)}</div>
      <div style={{ flexGrow: 1 - node.ratio }}>{draw(node.second)}</div>
    </div>;
    const { title, missing } = describe(node.documentId);
    return <div className="layout-sheet" data-active={leaves.indexOf(node) === activeLeaf || undefined}
      data-missing={missing || undefined}>{!small && <span>{title}</span>}</div>;
  };
  return <div className={small ? 'layout-diagram small' : 'layout-diagram'} role="img"
    aria-label={leaves.length === 1 ? titles[0] : t('layouts.diagramAria', { count: leaves.length, titles: titles.join(', ') })}>{draw(tree)}</div>;
}
