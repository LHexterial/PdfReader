import { useEffect, useSyncExternalStore } from 'react';
import { canChat } from '../../core/assistant/chat';
import { hasSheet, sheetSession } from '../../store/sheetSession';
import { useTranslationState } from '../../store/useTranslationStore';
import { SheetPane } from '../sheet/SheetPane';
import { SheetSlip } from '../sheet/SheetSlip';
import { DockTabs } from './DockTabs';
import NotebookPane from './NotebookPane';

/** The one dock beside the PDF: a notebook page, or the paper's study sheet. Not `open`, it is the slip of a sheet put aside. */
export default function DockPane({ pageId, documentId, open }: { pageId?: string; documentId: string; open: boolean }) {
  const session = sheetSession(documentId);
  const kept = useSyncExternalStore(session.subscribe, () => hasSheet(session));
  const ready = canChat(useTranslationState().settings.ai);
  // Without an AI service there is no way to a new sheet, but one that exists stays in reach.
  useEffect(() => { if (!ready) void session.load(); }, [ready, session]);
  if (!open) return <SheetSlip documentId={documentId} />;
  if (!pageId) return <SheetPane key={documentId} documentId={documentId} />;
  return <NotebookPane key={pageId} id={pageId}
    tabs={(ready || kept) && <DockTabs documentId={documentId} pageId={pageId} />} />;
}
